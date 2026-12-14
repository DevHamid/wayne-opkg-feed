#!/usr/bin/env python3
"""Set the runtime Depends (and size) on an arch-independent, data-only .ipk.

The ImmortalWrt 24.10.4 SDK cannot build the luci-base dependency chain today:
three of its GitHub-hosted sources (jow-/ucode, jow-/lucihttp, jow-/csstidy-cpp)
no longer reproduce the hashes the SDK feeds record ("Wrong hash, probably
caused by .gitattributes"), so `make package/luci-app-wayne-modem/compile` dies
while compiling luci-base itself — before it ever reaches this package.

luci-app-wayne-modem is pure data (JS/CSS/SVG/JSON) and has no build-time
dependency, so its Makefile intentionally declares none. The runtime requirement
(luci-base) is written into the ipk control record here instead, keeping the
published control record honest while the build stays independent of the broken
chain. Same control record the SDK would have produced.

Usage: python3 set-ipk-depends.py <ipk> [depends] [--check]

Writes in place by default; --check is the dry run.
"""
import argparse
import io
import shutil
import sys
import tarfile
from pathlib import Path


def rewrite_control(ipk: Path, depends: str) -> bytes:
    with tarfile.open(ipk, 'r:*') as outer:
        members = outer.getmembers()
        control_name = next(m.name for m in members
                            if m.name.lstrip('./').startswith('control.tar'))
        raw = outer.extractfile(control_name).read()
        payloads = {m.name: outer.extractfile(m).read()
                    for m in members if m.name != control_name}
        member_info = {m.name: (m.type, m.mode, m.mtime, m.uid, m.gid, m.uname, m.gname)
                       for m in members if m.name != control_name}

    with tarfile.open(fileobj=io.BytesIO(raw), mode='r:*') as inner:
        control = next(m for m in inner.getmembers()
                       if m.name.lstrip('./') == 'control')
        ctrl = inner.extractfile(control).read().decode()

    lines, out = ctrl.splitlines(), []
    for line in lines:
        if line.startswith('Depends:'):
            line = 'Depends: ' + depends
        out.append(line)
    if not any(l.startswith('Depends:') for l in out):
        out.append('Depends: ' + depends)
    newctrl = ('\n'.join(out) + '\n').encode()

    buf = io.BytesIO()
    with tarfile.open(fileobj=buf, mode='w:gz', format=tarfile.GNU_FORMAT) as inner:
        info = tarfile.TarInfo('./control')
        info.size = len(newctrl)
        info.mode = 0o644
        inner.addfile(info, io.BytesIO(newctrl))
    new_control = buf.getvalue()

    out_buf = io.BytesIO()
    with tarfile.open(fileobj=out_buf, mode='w') as outer:
        deb = b'2.0\n'
        info = tarfile.TarInfo('./debian-binary')
        info.size = len(deb)
        outer.addfile(info, io.BytesIO(deb))
        info = tarfile.TarInfo('./' + Path(control_name).name)
        info.size = len(new_control)
        typ, mode, mtime, uid, gid, uname, gname = member_info.get(
            './' + Path(control_name).name, (tarfile.REGTYPE, 0o644, 0, 0, 0, '', ''))
        info.type, info.mode, info.mtime = typ, mode, mtime
        outer.addfile(info, io.BytesIO(new_control))
        for name, data in payloads.items():
            info = tarfile.TarInfo(name)
            info.size = len(data)
            typ, mode, mtime, uid, gid, uname, gname = member_info.get(
                name, (tarfile.REGTYPE, 0o644, 0, 0, 0, '', ''))
            info.type, info.mode, info.mtime = typ, mode, mtime
            outer.addfile(info, io.BytesIO(data))
    return out_buf.getvalue()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('ipk', type=Path)
    ap.add_argument('depends', nargs='?', default='libc, luci-base')
    ap.add_argument('--check', action='store_true',
                    help='dry run: print the control record that would be written')
    args = ap.parse_args()

    data = rewrite_control(args.ipk, args.depends)

    # Read back to prove the control record changed as intended.
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:*') as outer:
        name = next(m.name for m in outer.getmembers()
                    if m.name.lstrip('./').startswith('control.tar'))
        with tarfile.open(fileobj=io.BytesIO(outer.extractfile(name).read()), mode='r:*') as inner:
            m = next(x for x in inner.getmembers() if x.name.lstrip('./') == 'control')
            ctrl = inner.extractfile(m).read().decode()
    fields = dict(line.split(': ', 1) for line in ctrl.splitlines() if ': ' in line)
    assert fields.get('Depends') == args.depends, f"control Depends not set: {fields!r}"
    assert 'Package' in fields and 'Version' in fields, fields
    print(f"{args.ipk.name}: Depends={fields['Depends']!r} "
          f"Package={fields['Package']!r} Version={fields['Version']!r} "
          f"Arch={fields.get('Architecture', 'all')!r} size={len(data)}B")

    if args.check:
        print(f'{args.ipk.name}: would write Depends={args.depends!r} (size {len(data)}B)')
        return 0
    tmp = args.ipk.with_suffix('.ipk.tmp')
    tmp.write_bytes(data)
    shutil.move(tmp, args.ipk)
    print(f'{args.ipk.name}: written in place, Depends={args.depends!r}')
    return 0


if __name__ == '__main__':
    sys.exit(main())