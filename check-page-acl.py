#!/usr/bin/env python3
"""Offline gate: the merged app is one package, one menu entry, one ACL, and
every RPC/file access its pages make is ACL-granted.

This replaces the per-package gate that only looked at
view/wayne-modem/modem.js. It now reads **every** LuCI view shipped by
`packages/luci-app-wayne-modemmanager` plus the React sources that compile into
the shipped `wayne-dash/app.js`, because the merge put three pages in one
package (dashboard, modem, radio) and a single ACL has to cover all of them.

It pins the merge contract so a rename cannot silently re-split the app:
  * exactly one package in packages/ ships a menu.d or acl.d file
  * exactly one menu file, with one top-level entry and a known set of tabs
  * every menu view path resolves to a file this package installs
  * exactly one ACL object, named after the package, granting every ubus
    method and every /usr/lib/wayne helper the pages touch

Usage: python3 check-page-acl.py [repo_root]
"""
import json
import re
import sys
from pathlib import Path

PKG = 'luci-app-wayne-modemmanager'
PKG_DIR = 'packages/' + PKG
VIEWS = PKG_DIR + '/files/www/luci-static/resources/view'
FRONTEND = PKG_DIR + '/frontend-web/src'
SUPERSEDED = 'packages/luci-app-wayne-modem'

# The single sidebar entry plus its three tabs. The parent is an `alias` to the
# dashboard tab, which is how LuCI renders one menu row with an in-page tab bar.
EXPECTED_MENU = {
    'admin/modem/wayne': 'admin/modem/wayne/dashboard',
    'admin/modem/wayne/dashboard': 'wayne/dashboard',
    # One page by design: band policy, SIM slot and network-mode lock live on
    # Dashboard > Cellular, so the separate 'Modem & bearer' and 'Radio' views
    # (and their dead menu entries) are gone.
}

# Methods that change device state; everything else must be granted read-only.
WRITE_METHODS = {'control', 'set_flash', 'switch_sim', 'restart_modem', 'set_airplane',
                 'set_power_policy', 'set_allowed_bands', 'set_network_mode',
                 'set_radio_policy', 'set_apn', 'power_action'}
# Helpers a page may only execute, never write to.
READ_HELPERS = {'/usr/lib/wayne/wayne-modem-status.sh',
                '/usr/lib/wayne/wayne-radio-status'}
WRITE_HELPERS = {'/usr/lib/wayne/wayne-modem-ctl.sh',
                 '/usr/lib/wayne/wayne-radio-ctl',
                 '/usr/lib/wayne/wayne-adguardhome'}
# Every ubus object/method the merged ACL may grant (typos fail here).
KNOWN_UBUS = {
    'read': {'file': {'read'}, 'service': {'list'},
             'system': {'board', 'info'},
             # devices enumerates wlan0 for the Wi-Fi screen; dump/status give the
             # live IPv4 + uptime that the Wi-Fi and Cellular cards print.
             'iwinfo': {'devices', 'info', 'scan', 'assoclist'},
             'network.interface': {'dump', 'status'},
             'wayne.telemetry': {'get_all', 'get_usage', 'get_bands', 'get_power_policy'},
             'wayne.dashboard': {'status', 'metrics'},
             'wayne.charge': {'status'}},
    'write': {'file': {'exec'},
              'wayne.telemetry': {'set_flash', 'switch_sim', 'restart_modem', 'set_power_policy',
                                  'set_allowed_bands', 'set_airplane',
                                  'set_network_mode', 'set_radio_policy', 'set_apn',
                                  'power_action'},
              'wayne.dashboard': {'control'},
              'wayne.charge': {'control'}},
}
UCI = {'read': {'wayne_dash', 'wayne-modem', 'wayne-radio', 'adguardhome',
                'network', 'wireless', 'system'},
       'write': {'wayne_dash', 'wayne-modem'}}

DECLARE = re.compile(
    r"rpc\.declare\(\{[^}]*object:\s*'([^']+)'[^}]*method:\s*'([^']+)'")
# The React wrapper declares the object once and passes the method in; the call
# sites name the method literally, so attribute those to wayne.telemetry.
CALL = re.compile(r"callWayneRpc\(\s*'([^']+)'")
HELPER = re.compile(r"'(/usr/lib/wayne/[^']+)'")


def shipped_views(root: Path) -> list[Path]:
    return sorted(p for p in (root / VIEWS).rglob('*.js') if p.is_file())


def declared(root: Path, problems: list[str]) -> set[tuple[str, str]]:
    pairs: set[tuple[str, str]] = set()
    for path in shipped_views(root):
        text = path.read_text()
        rel = path.relative_to(root / VIEWS).as_posix()
        for obj, method in DECLARE.findall(text):
            if obj == 'session':
                continue
            pairs.add((obj, method))
        for method in CALL.findall(text):
            pairs.add(('wayne.telemetry', method))
        for helper in HELPER.findall(text):
            if helper not in READ_HELPERS | WRITE_HELPERS:
                problems.append(f'{rel}: executes unlisted helper {helper}')
    # React sources that compile into the shipped bundle.
    for path in sorted((root / FRONTEND).rglob('*')):
        if not path.is_file() or path.suffix not in {'.js', '.jsx'}:
            continue
        text = path.read_text()
        for method in CALL.findall(text):
            pairs.add(('wayne.telemetry', method))
        for obj, method in DECLARE.findall(text):
            pairs.add((obj, method))
    return pairs


def section_of(method: str) -> str:
    return 'write' if method in WRITE_METHODS else 'read'


def check_package_shape(root: Path, problems: list[str]) -> None:
    if (root / SUPERSEDED).exists():
        problems.append(f'{SUPERSEDED}/ still exists; the merge must delete it')
    menus, acls = [], []
    for pkg in sorted((root / 'packages').iterdir()):
        if not pkg.is_dir():
            continue
        for sub, bucket in (('usr/share/luci/menu.d', menus),
                            ('usr/share/rpcd/acl.d', acls)):
            if (pkg / 'files' / sub).is_dir():
                bucket.extend(sorted((pkg / 'files' / sub).glob('*.json')))
    if [p.name for p in menus] != [f'{PKG}.json']:
        problems.append(f'expected exactly one menu file ({PKG}.json), got '
                        f'{[p.name for p in menus]}')
    if [p.name for p in acls] != [f'{PKG}.json']:
        problems.append(f'expected exactly one ACL file ({PKG}.json), got '
                        f'{[p.name for p in acls]}')


def check_menu(root: Path, problems: list[str]) -> None:
    menu = json.loads(
        (root / PKG_DIR / 'files/usr/share/luci/menu.d' / f'{PKG}.json').read_text())
    if set(menu) != set(EXPECTED_MENU):
        problems.append(f'menu nodes must be {sorted(EXPECTED_MENU)}, got {sorted(menu)}')
    top = [node for node in menu if node.rsplit('/', 1)[0] not in menu]
    if len(top) != 1:
        problems.append(f'menu must expose exactly one sidebar entry, got {top}')

    for node, spec in menu.items():
        action = spec.get('action', {})
        expected = EXPECTED_MENU.get(node)
        if expected is None:
            continue
        got = action.get('path')
        if got != expected:
            problems.append(f'{node}: action.path must be {expected}, got {got}')
        if action.get('type') == 'alias':
            if got not in menu:
                problems.append(f'{node}: alias target {got} is not a menu node')
        else:
            view = root / PKG_DIR / 'files/www/luci-static/resources/view' / (str(got) + '.js')
            if not view.is_file():
                problems.append(f'{node}: view {got} is not shipped by the package')
        depends = spec.get('depends', {}).get('acl')
        if depends != [PKG]:
            problems.append(f'{node}: depends.acl must be [{PKG}], got {depends}')


def check_acl(root: Path, problems: list[str], pairs: set[tuple[str, str]]) -> None:
    acl_path = root / PKG_DIR / 'files/usr/share/rpcd/acl.d' / f'{PKG}.json'
    acl_file = json.loads(acl_path.read_text())
    if set(acl_file) != {PKG}:
        problems.append(f'ACL must define exactly the object {PKG}, got {sorted(acl_file)}')
        return
    acl = acl_file[PKG]

    for section, objects in KNOWN_UBUS.items():
        for obj, methods in acl.get(section, {}).get('ubus', {}).items():
            unknown = set(methods) - objects.get(obj, set())
            if unknown:
                problems.append(f'ACL {section}.ubus.{obj} grants unknown {sorted(unknown)}')

    for obj, method in sorted(pairs):
        section = section_of(method)
        granted = acl.get(section, {}).get('ubus', {}).get(obj, [])
        if method not in granted:
            problems.append(f'ubus {obj}.{method} is called by a page but ACL '
                            f'{section}.ubus.{obj} does not grant it (has: {granted or "none"})')

    for helper in READ_HELPERS - set(acl['read'].get('file', {})):
        problems.append(f'ACL read.file is missing {helper}')
    for helper in WRITE_HELPERS - set(acl['write'].get('file', {})):
        problems.append(f'ACL write.file is missing {helper}')
    for section, configs in UCI.items():
        for cfg in configs - set(acl[section].get('uci', [])):
            problems.append(f'ACL {section}.uci is missing {cfg}')


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
    problems: list[str] = []
    check_package_shape(root, problems)
    check_menu(root, problems)
    pairs = declared(root, problems)
    check_acl(root, problems, pairs)

    if problems:
        print('ACL GATE FAILED:')
        for problem in problems:
            print('  -', problem)
        return 1
    print(f'ACL gate OK: 1 package, 1 menu entry (+{len(EXPECTED_MENU) - 1} tabs), '
          f'1 ACL object; {len(pairs)} declared ubus methods, '
          f'{len(READ_HELPERS)} read + {len(WRITE_HELPERS)} write helpers and '
          f'{sum(len(v) for v in UCI.values())} uci configs are granted')
    return 0


if __name__ == '__main__':
    sys.exit(main())
