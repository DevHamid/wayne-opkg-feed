#!/usr/bin/env python3
"""Index the aarch64_generic APK lane (apk/25.12/aarch64_generic/packages.adb).

The lane carries SDK-built packages (currently luci-app-wayne-modemmanager).
The index is always regenerated from the .apk files on disk, so the feed can
never serve a lane index that lists a package it no longer ships, or that
points at a checksum that no longer matches.

The SDK-built lane APKs are unsigned (apk v3 `adbdump` shows only
info/paths/scripts, no signature block), so the lane index is unsigned too and
consumers must pass `--allow-untrusted` to `apk`. The Wayne ROM does not trust
this index anyway: it pins each lane package by URL + sha256 and verifies the
payload before installing it. Pass --sign-key (operator-private, never in the
repo or CI) to publish a signed index instead.

Usage:
  python3 make-apk-lane-index.py --apk /path/to/apk.static
  python3 make-apk-lane-index.py --apk /path/to/apk.static --sign-key /secure/lane.pem
  python3 make-apk-lane-index.py --apk ... --check      # verify only, no write
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent
LANE = ROOT / 'apk/25.12/aarch64_generic'
KEYS = ROOT / 'apk/25.12/keys'


def run(apk, *args, capture=False):
    command = [str(apk), *map(str, args)]
    if capture:
        return subprocess.check_output(command, text=True)
    return subprocess.run(command, check=True)


def lane_packages():
    packages = sorted(LANE.glob('*.apk'))
    if not packages:
        raise SystemExit(f'no .apk files in {LANE}')
    return packages


def describe(apk, path):
    dump = json.loads(run(apk, '--allow-untrusted', 'adbdump', '--format', 'json',
                          path, capture=True))
    info = dump['info']
    if info.get('arch') != 'aarch64_generic':
        raise SystemExit(f'{path.name}: arch {info.get("arch")!r} is not aarch64_generic')
    if not info.get('depends'):
        raise SystemExit(f'{path.name}: no dependencies in metadata')
    return info


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apk', type=Path, required=True, help='apk-tools 3.x host executable')
    parser.add_argument('--sign-key', type=Path, help='Private key; omit to write an unsigned index')
    parser.add_argument('--check', action='store_true',
                        help='Verify the committed index matches the lane APKs; do not write')
    args = parser.parse_args()

    packages = lane_packages()
    expected = {}
    for path in packages:
        info = describe(args.apk, path)
        expected[path.name] = {
            'name': info['name'],
            'version': info['version'],
            'arch': info['arch'],
            'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
            'depends': sorted(info['depends']),
        }

    index = LANE / 'packages.adb'
    if args.check:
        if not index.is_file():
            raise SystemExit(f'missing lane index {index}')
        dump = json.loads(run(args.apk, '--allow-untrusted', 'adbdump', '--format', 'json',
                              index, capture=True))
        listed = {(p['name'], p['version']) for p in dump['packages']}
        wanted = {(p['name'], p['version']) for p in expected.values()}
        if listed != wanted:
            raise SystemExit(f'lane index mismatch: index={sorted(listed)} lane={sorted(wanted)}')
        for package in dump['packages']:
            name, version = package['name'], package['version']
            entry = next(p for p in expected.values()
                         if (p['name'], p['version']) == (name, version))
            if sorted(package.get('depends', [])) != entry['depends']:
                raise SystemExit(f'{name}: index depends {package.get("depends")} != apk {entry["depends"]}')
            if package.get('arch') != entry['arch']:
                raise SystemExit(f'{name}: index arch {package.get("arch")} != apk {entry["arch"]}')
        print(f'Lane index OK: {len(expected)} package(s) in {index.relative_to(ROOT)}')
        for entry in expected.values():
            print(f"  {entry['name']} {entry['version']} {entry['arch']} sha256={entry['sha256']}")
        return

    KEYS.mkdir(parents=True, exist_ok=True)
    command = [str(args.apk), '--keys-dir', str(KEYS), '--allow-untrusted', 'mkndx',
               '--output', str(index)]
    if args.sign_key:
        command += ['--sign-key', str(args.sign_key)]
    subprocess.run(command + [str(p) for p in packages], check=True)

    dump = json.loads(run(args.apk, '--allow-untrusted', 'adbdump', '--format', 'json',
                          index, capture=True))
    listed = {(p['name'], p['version'], p['arch']) for p in dump['packages']}
    wanted = {(p['name'], p['version'], p['arch']) for p in expected.values()}
    if listed != wanted:
        raise SystemExit(f'index does not match lane APKs: {sorted(listed)} != {sorted(wanted)}')
    print(f'Wrote {index.relative_to(ROOT)} ({len(listed)} package(s), '
          f'{"signed" if args.sign_key else "unsigned"}):')
    for name, version, arch in sorted(listed):
        print(f'  {name} {version} {arch}')


if __name__ == '__main__':
    main()
