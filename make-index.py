#!/usr/bin/env python3
"""Generate opkg Packages / Packages.gz indexes for the wayne-opkg-feed.

Scans every *.ipk under each arch directory (aarch64_generic/) and writes a
Packages text index plus a gzip'd Packages.gz beside the .ipks — the format
opkg expects when a feed base URL is added to customfeeds.conf / PKG_REPOS.

The wayne build (assemble-2410.py) fetches  <base>/Packages.gz  and parses the
same "Field: value" blocks with a blank line between packages, so this matches
that reader exactly.

Usage: python3 make-index.py [feed_root]
"""
import gzip
import hashlib
import io
import sys
import tarfile
from pathlib import Path

ARCH_DIRS = ("aarch64_generic",)


def control_fields(ipk: Path) -> dict:
    """Pull the 'Field: value' block from an .ipk.

    An .ipk is a tar-of-tars: the outer archive holds ./control.tar.gz, whose
    'control' member is the plain-text field block opkg indexes on.
    """
    with tarfile.open(ipk, "r:*") as outer:
        inner_name = next(
            (m.name for m in outer.getmembers() if m.name.lstrip("./").startswith("control.tar")),
            None,
        )
        if inner_name is None:
            return {}
        inner = tarfile.open(fileobj=io.BytesIO(outer.extractfile(inner_name).read()), mode="r:*")
        try:
            for m in inner.getmembers():
                if m.name.lstrip("./") == "control":
                    return {
                        k.strip(): v.strip()
                        for k, v in (
                            line.split(":", 1)
                            for line in inner.extractfile(m).read().decode(errors="replace").splitlines()
                            if ":" in line
                        )
                    }
        finally:
            inner.close()
    return {}


def build_index(arch_dir: Path) -> int:
    ipks = sorted(arch_dir.glob("*.ipk"))
    blocks = []
    for ipk in ipks:
        fields = control_fields(ipk)
        if "Package" not in fields:
            print(f"  !! skip (no control/Package): {ipk.name}", file=sys.stderr)
            continue
        data = ipk.read_bytes()
        fields["Filename"] = ipk.name
        fields["Size"] = str(len(data))
        fields["SHA256sum"] = hashlib.sha256(data).hexdigest()
        blocks.append("\n".join(f"{k}: {v}" for k, v in fields.items()))
        print(f"  + {fields['Package']} {fields.get('Version','?')} ({fields['Size']}B)")

    text = ("\n\n".join(blocks) + "\n\n") if blocks else ""
    (arch_dir / "Packages").write_text(text)
    with (arch_dir / "Packages.gz").open("wb") as fh:
        fh.write(gzip.compress(text.encode(), mtime=0))
    return len(blocks)


def main() -> None:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else Path(__file__).parent)
    for arch in ARCH_DIRS:
        d = root / arch
        if not d.is_dir():
            continue
        n = build_index(d)
        print(f"{arch}: {n} package(s) -> Packages, Packages.gz")


if __name__ == "__main__":
    main()
