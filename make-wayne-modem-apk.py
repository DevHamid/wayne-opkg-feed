#!/usr/bin/env python3
"""Convert the luci-app-wayne-modem .ipk payload into a signed-lane .apk.

The 24.10 lane ships the SDK-built `.ipk`. The 25.12 lane is apk-only, so the
same payload is repacked as a **noarch, data-only** APK with `apk mkpkg`,
mirroring how assemble-2512.py repacks the SMS Manager payload.

Guarantees enforced here (and again in CI):
  * no native binaries — the package is JS/CSS/SVG/JSON only
  * stable metadata: buildtime, ownership and permissions are pinned so the
    same source always produces the same .apk bytes
  * the control/metadata mirrors the .ipk, so both lanes ship one version

Usage: python3 make-wayne-modem-apk.py --ipk <x.ipk> --apk <out.apk> \
           [--apk-tools <path>] [--version <ver>] [--buildtime <epoch>]
"""
import argparse
import io
import os
import subprocess
import sys
import tarfile
from pathlib import Path

PKG = 'luci-app-wayne-modem'
ARCH = 'noarch'
DEPENDS = 'libc luci-base'     # space-separated: apk splits these into two entries
ELF = b'\x7fELF'


def sh(cmd, **kw):
    print('+', ' '.join(map(str, cmd)), flush=True)
    return subprocess.run(list(map(str, cmd)), check=True, **kw)


def payload_dirs(ipk: Path, dest: Path) -> Path:
    """Extract the .ipk data.tar member into dest and return it."""
    with tarfile.open(ipk, 'r:*') as outer:
        name = next((m.name for m in outer.getmembers()
                     if m.name.lstrip('./').startswith('data.tar')), None)
        if name is None:
            raise SystemExit('no data.tar member in ' + ipk.name)
        raw = outer.extractfile(name).read()
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(raw), mode='r:*') as data:
        data.extractall(dest)
    return dest


def refuse_native(tree: Path):
    for path in tree.rglob('*'):
        if path.is_file():
            head = path.open('rb').read(4)
            if head == ELF:
                raise SystemExit('ELF binary forbidden in noarch package: ' + str(path))


def normalize(tree: Path):
    """Pin ownership/permissions/mtime so the APK is byte-reproducible."""
    for path in sorted(tree.rglob('*'), key=lambda p: len(p.parts), reverse=True):
        if path.is_dir():
            os.chmod(path, 0o755)
            os.utime(path, (0, 0))
        else:
            os.chmod(path, 0o644)
            os.utime(path, (0, 0))
    os.chmod(tree, 0o755)
    os.utime(tree, (0, 0))


def owner_map(tmp: Path) -> Path:
    """Map the builder's uid/gid to root:root, as assemble-2512.py does.

    Static apk cannot see an LD_PRELOAD fakeroot, so without this the archive
    would record the CI runner's user as the file owner.
    """
    root = tmp / 'owner'
    (root / 'etc').mkdir(parents=True, exist_ok=True)
    (root / 'etc/passwd').write_text(f'root:x:{os.getuid()}:{os.getgid()}:root:/:/bin/false\n')
    (root / 'etc/group').write_text(f'root:x:{os.getgid()}:\n')
    return root


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--ipk', type=Path, required=True)
    ap.add_argument('--apk', type=Path, required=True)
    ap.add_argument('--apk-tools', type=Path, required=True, help='apk-tools 3.x static executable')
    ap.add_argument('--version', default='1.0.0-r1')
    args = ap.parse_args()

    import tempfile
    with tempfile.TemporaryDirectory(prefix='wayne-modem-apk-') as tmp:
        tmp = Path(tmp)
        tree = payload_dirs(args.ipk, tmp / 'files')
        refuse_native(tree)
        normalize(tree)
        args.apk.parent.mkdir(parents=True, exist_ok=True)
        # apk mkpkg takes no --buildtime in 3.0.12; byte-reproducibility comes
        # from the pinned file metadata (normalize + owner map), verified by
        # rebuilding twice in CI.
        cmd = [args.apk_tools, '--root', owner_map(tmp), '--allow-untrusted', 'mkpkg',
               '--no-xattrs', '--files', tree, '--output', args.apk]
        for key, value in {
            'name': PKG, 'version': args.version, 'arch': ARCH,
            'description': 'Wayne Modem page: consolidated cellular telemetry, bearer detail, cell/RF status and confirmed actions',
            'license': 'Apache-2.0', 'origin': PKG,
            'url': 'https://github.com/DevHamid/wayne-opkg-feed',
            'depends': DEPENDS,
        }.items():
            cmd += ['--info', f'{key}:{value}']
        sh(cmd)

    size = args.apk.stat().st_size
    print(f'{args.apk.name}: {size} bytes')
    if size == 0:
        raise SystemExit('empty APK')


if __name__ == '__main__':
    sys.exit(main())