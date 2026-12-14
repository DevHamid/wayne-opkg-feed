#!/usr/bin/env python3
"""Offline gate: every vendored file in the merged app still matches its pin.

`packages/luci-app-wayne-modemmanager/vendor-provenance.json` records where each
file that this repo does not author came from (the radio view is owned by the
debug-wayne-openwrt board; the modem page and its assets came from the deleted
luci-app-wayne-modem package). A sha256 mismatch means someone edited a file
whose behaviour belongs to another board, or the vendored copy silently drifted
from its source — both would ship two different radios in one feed.

Usage: python3 tools/check-vendored.py [repo_root]
"""
import hashlib
import json
import sys
from pathlib import Path

PKG = 'packages/luci-app-wayne-modemmanager'
MANIFEST = PKG + '/vendor-provenance.json'


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
    manifest = json.loads((root / MANIFEST).read_text())
    problems, checked = [], 0

    for entry in manifest['files']:
        path = root / PKG / entry['path']
        if not path.is_file():
            problems.append(f"{entry['path']}: pinned file is missing")
            continue
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        checked += 1
        if digest != entry['sha256']:
            problems.append(
                f"{entry['path']}: sha256 {digest} != pinned {entry['sha256']} "
                f"(owner: {entry.get('owner', entry.get('source'))}; "
                f"re-vendor and update {MANIFEST})")
        for field in ('source', 'source_ref', 'rule'):
            if not entry.get(field):
                problems.append(f"{entry['path']}: provenance is missing '{field}'")
        if entry['rule'] == 'byte-identical' and entry.get('source_sha256'):
            problems.append(f"{entry['path']}: byte-identical entries must not carry source_sha256")

    if problems:
        print('VENDOR GATE FAILED:')
        for problem in problems:
            print('  -', problem)
        return 1

    print(f'Vendor gate OK: {checked} pinned files match vendor-provenance.json')
    return 0


if __name__ == '__main__':
    sys.exit(main())
