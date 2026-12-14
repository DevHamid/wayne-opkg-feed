#!/usr/bin/env python3
"""Index checksum-pinned EAMONXG noarch APKs with the Wayne feed signing key.

This updates package metadata/signatures only; no SDK or package build occurs.
The private key must remain outside the repository.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parent
FEED = ROOT / 'apk/25.12'


def run(apk, *args, capture=False):
    command = [str(apk), *map(str, args)]
    return subprocess.check_output(command, text=True) if capture else subprocess.run(command, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apk', type=Path, required=True, help='apk-tools 3.x host executable')
    parser.add_argument('--sign-key', type=Path, help='Private key, needed only for regeneration')
    args = parser.parse_args()
    manifest_path = FEED / 'upstream.json'
    manifest = json.loads(manifest_path.read_text())
    packages = []
    for package in manifest['packages']:
        path = FEED / 'noarch' / package['file']
        checksum = hashlib.sha256(path.read_bytes()).hexdigest()
        expected = {package['sha256'], package.get('mirrored_sha256', package['sha256'])}
        if checksum not in expected:
            raise ValueError('Package checksum mismatch: ' + path.name)
        info = json.loads(run(args.apk, 'adbdump', '--format', 'json', path, capture=True))['info']
        if (info['name'], info['version'], info['arch']) != (package['pkg'], package['version'], 'noarch'):
            raise ValueError('Unexpected package identity: ' + path.name)
        if set(info['depends']) != {'libc', 'luci-base'}:
            raise ValueError('Unexpected package dependencies: ' + path.name)
        packages.append(path)
    if args.sign_key:
        for path, package in zip(packages, manifest['packages']):
            run(args.apk, '--allow-untrusted', 'adbsign', '--reset-signatures',
                '--sign-key', args.sign_key, path)
            package['mirrored_sha256'] = hashlib.sha256(path.read_bytes()).hexdigest()
        run(args.apk, '--keys-dir', FEED / 'keys', '--allow-untrusted', 'mkndx',
            '--sign-key', args.sign_key,
            '--output', FEED / 'noarch/packages.adb', *packages)
        manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')
    run(args.apk, '--keys-dir', FEED / 'keys', 'verify', *packages, FEED / 'noarch/packages.adb')
    index = json.loads(run(args.apk, 'adbdump', '--format', 'json', FEED / 'noarch/packages.adb', capture=True))
    actual = {(p['name'], p['version'], p['arch']) for p in index['packages']}
    expected = {(p['pkg'], p['version'], p['arch']) for p in manifest['packages']}
    if actual != expected:
        raise ValueError('Index does not exactly match mirrored packages')
    print(f'Verified {len(packages)} noarch APKs and signed packages.adb')


if __name__ == '__main__':
    main()
