#!/usr/bin/env python3
"""Offline gate: every RPC/file access the modem page makes is ACL-granted.

Parses the `rpc.declare({...})` calls out of view/wayne-modem/modem.js and
asserts each object/method pair appears in the package's rpcd ACL JSON, in the
right section. This catches the packaging bug that only shows up as a blank page
on the device: an ACL missing one method.

It also pins the two things that must not drift, because renaming either breaks
existing grants:
  * the menu node `admin/modem/wayne-modem`
  * the ACL object `luci-app-wayne-modem`

Usage: python3 check-page-acl.py [repo_root]
"""
import json
import re
import sys
from pathlib import Path

PAGE = 'packages/luci-app-wayne-modem/files/www/luci-static/resources/view/wayne-modem/modem.js'
ACL = 'packages/luci-app-wayne-modem/files/usr/share/rpcd/acl.d/luci-app-wayne-modem.json'
MENU = 'packages/luci-app-wayne-modem/files/usr/share/luci/menu.d/luci-app-wayne-modem.json'

# Grants the package's ACL must carry. `session.access` is self-describing and
# needs no entry; file.exec is path-scoped (FS_READ / FS_WRITE below).
EXPECTED_UBUS = {
    'read': {'file': ['read'], 'service': ['list'],
             'wayne.dashboard': ['status', 'metrics'],
             'wayne.charge': ['status']},
    'write': {'file': ['exec'],
              'wayne.dashboard': ['control'],
              'wayne.charge': ['control']},
}
FS_READ = {'/usr/lib/wayne/wayne-modem-status.sh', '/usr/lib/wayne/wayne-radio-status'}
FS_WRITE = {'/usr/lib/wayne/wayne-adguardhome'}
UCI = {'read': {'wayne-modem', 'adguardhome'}, 'write': {'wayne-modem'}}


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
    page = (root / PAGE).read_text()
    acl = json.loads((root / ACL).read_text())['luci-app-wayne-modem']
    problems = []

    for obj, method in re.findall(
            r"rpc\.declare\(\{[^}]*object:\s*'([^']+)'[^}]*method:\s*'([^']+)'", page):
        if obj == 'session':
            continue
        section = 'write' if method == 'control' else 'read'
        expected = EXPECTED_UBUS[section].get(obj)
        if expected is None:
            problems.append(f'unexpected ubus target {obj} (not in the known grant list)')
            continue
        if method not in expected:
            problems.append(f'ubus {obj}.{method} not listed in EXPECTED_UBUS[{section}]')
        granted = acl[section].get('ubus', {}).get(obj, [])
        if method not in granted:
            problems.append(f'ACL[{section}].ubus.{obj} does not grant {method} '
                            f'(has: {granted or "none"})')

    read_files = set(acl['read'].get('file', {}))
    write_files = set(acl['write'].get('file', {}))
    for path in FS_READ - read_files:
        problems.append(f'ACL read.file is missing {path}')
    for path in FS_WRITE - write_files:
        problems.append(f'ACL write.file is missing {path}')

    for section, configs in UCI.items():
        for cfg in configs - set(acl[section].get('uci', [])):
            problems.append(f'ACL {section}.uci is missing {cfg}')

    menu = json.loads((root / MENU).read_text())
    if set(menu) != {'admin/modem/wayne-modem'}:
        problems.append(f'menu must define exactly admin/modem/wayne-modem, got {sorted(menu)}')
    depends = menu.get('admin/modem/wayne-modem', {}).get('depends', {}).get('acl')
    if depends != ['luci-app-wayne-modem']:
        problems.append(f'menu ACL object name must be [luci-app-wayne-modem], got {depends}')
    action = menu.get('admin/modem/wayne-modem', {}).get('action', {})
    if action.get('path') != 'wayne-modem/modem':
        problems.append(f'menu view path must be wayne-modem/modem, got {action.get("path")}')

    if problems:
        print('ACL GATE FAILED:')
        for p in problems:
            print('  -', p)
        return 1
    print('ACL gate OK: declared RPCs, file paths and uci configs are granted; '
          'menu node, view path and ACL object name are stable')
    return 0


if __name__ == '__main__':
    sys.exit(main())