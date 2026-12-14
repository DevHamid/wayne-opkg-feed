# Wayne Modem page — stable route and packaging pins

> **Superseded (t_c18e9585, 2026-12-14).** The package described here
> (`luci-app-wayne-modem`) no longer exists: it is folded into
> `luci-app-wayne-modemmanager` as the "Modem & bearer" tab. The menu node is now
> `admin/modem/wayne/modem`, the view `wayne/modem` and the ACL object
> `luci-app-wayne-modemmanager`. Current contract:
> [`t_c18e9585-modem-radio-merge.md`](t_c18e9585-modem-radio-merge.md). The rest of
> this file is kept as the record of the route the `debug-wayne-openwrt` board
> consumed at the time.

Scope: package `luci-app-wayne-modem` in **DevHamid/wayne-opkg-feed**, both lanes
(`.ipk` for ImmortalWrt 24.10 opkg, `.apk` for 25.12 apk). This document is the
contract the `debug-wayne-openwrt` board consumes — especially the landing-page
task t_ad952f12.

## Menu route (stable — do not change without updating the debug board)

| Field | Value |
| --- | --- |
| Menu node | `admin/modem/wayne-modem` |
| Action | `view` |
| View resource | `wayne-modem/modem` |
| ACL object | `luci-app-wayne-modem` (name unchanged; grants extended, never renamed) |
| Page URL | `http(s)://<device>/cgi-bin/luci/admin/modem/wayne-modem` |
| In-page sections (hash) | `#overview` (default), `#connection`, `#cellrf`, `#services` |
| Legacy alias | `admin/modem/dashboard` → same view (`wayne-modem/status` → deprecated) |

Examples:

```
/cgi-bin/luci/admin/modem/wayne-modem            # overview (default landing)
/cgi-bin/luci/admin/modem/wayne-modem#connection # bearer & APN detail
/cgi-bin/luci/admin/modem/wayne-modem#cellrf     # cell / RF read-only status
/cgi-bin/luci/admin/modem/wayne-modem#services   # AdGuard Home launcher
```

The page is **self-contained**: it ships its own stylesheet (`wayne-modem/dashboard.css`)
and illustration, and reads no Status/Overview include file, so deleting those
includes on the other board cannot break it.

## Package contents

```
www/luci-static/resources/view/wayne-modem/modem.js         consolidated page
www/luci-static/resources/view/wayne-modem/dashboard.css    page styles (+ tabs/absent state)
www/luci-static/resources/view/wayne-modem/modem-house.svg  illustration
usr/share/luci/menu.d/luci-app-wayne-modem.json             admin/modem/wayne-modem
usr/share/rpcd/acl.d/luci-app-wayne-modem.json              ACL (object name stable)
```

**The parent node `admin/modem` is NOT shipped in this package.**
It stays in the ROM overlay file `overlay-openwrt/usr/share/luci/menu.d/wayne-modem-section.json`
(which also defines `admin/modem/dashboard`, aliased to this package's view).
Shipping it twice would let two menu files define the same node; the ROM keeps
ownership of the parent and its ordering, and this package only owns the leaf.
If the ROM later drops the section file, the parent must be re-defined there or
in a follow-up feed package — flag it before removing.

## ROM-side leftovers that remain owned by the overlay (debug board)

These still exist in `overlay-openwrt/` and now only *shadow* the package. They
are harmless while installed (identical path, package overwrites with the same
content) but should be deleted once the package is proven in a ROM build:

- `www/luci-static/resources/view/wayne-modem/{status,connection,radio,adguardhome}.js`
- `www/luci-static/resources/view/wayne-modem/dashboard.css`, `modem-house.svg`
- `usr/share/luci/menu.d/luci-app-wayne-modem.json` (**same filename** — the package
  overwrites it on install; delete the overlay copy so the package is the only owner)
- `usr/share/rpcd/acl.d/luci-app-wayne-modem.json` (package grants are a superset)
- `usr/share/luci/menu.d/wayne-modem-section.json` (parent + legacy `dashboard` node)

## RPC surface this page uses (all in its own ACL)

| Object / path | Method | ACL section |
| --- | --- | --- |
| `wayne.dashboard` | `status`, `metrics` | read |
| `wayne.dashboard` | `control` | write |
| `wayne.charge` | `status` | read |
| `wayne.charge` | `control` | write |
| `service` | `list` | read (AdGuard section) |
| `/usr/lib/wayne/wayne-modem-status.sh` | exec | read |
| `/usr/lib/wayne/wayne-radio-status` | exec | read |
| `/usr/lib/wayne/wayne-adguardhome` | exec | write (AdGuard start) |
| `uci wayne-modem` | read/write | read+write |
| `uci adguardhome` | read | read |

Backends (`/usr/lib/wayne/*.uc`, `/usr/libexec/rpcd/wayne.*`) are **not** shipped by
this package — they stay in the ROM overlay. The page degrades to a readable
"modem not available" state when they are absent.

## Deterministic pins for ROM builds

| Lane | Artifact | Version | Feed path |
| --- | --- | --- | --- |
| opkg (24.10) | `luci-app-wayne-modem_1.0.0-r1_all.ipk` | `1.0.0-r1` (SDK emits the "-rN" form from PKG_RELEASE:=1) | `aarch64_generic/` (indexed as `aarch64_generic/Packages.gz`) |
| apk (25.12) | `luci-app-wayne-modem-1.0.0-r1.apk` | `1.0.0-r1` (noarch) | `apk/25.12/noarch/packages.adb` |

Pin the 25.12 lane by **commit**, exactly as the theme feed is pinned in
`scripts/assemble-2512.py`:

```python
THEME_FEED_COMMIT = '<commit that adds this package>'   # was the theme snapshot
THEME_FEED = ('https://raw.githubusercontent.com/DevHamid/wayne-opkg-feed/' +
              THEME_FEED_COMMIT + '/apk/25.12/noarch/packages.adb')
# then request it by exact version:
REQUESTED += ['luci-app-wayne-modem=1.0.0-r1']
```

(both lanes resolve `luci-app-wayne-modem=1.0.0-r1`)
```
```

Because the theme feed and this package share one index file, the pin moves as a
unit: bump `THEME_FEED_COMMIT` to the commit that publishes this note and the
package; do not re-point it at a moving branch.

## Landing-page integration (t_ad952f12)

Required behaviour, in fallback order:

1. `luci-app-wayne-modem` installed → redirect `/` and `/cgi-bin/luci/` to
   `admin/modem/wayne-modem` (the default section is `#overview`).
2. Not installed → fall back to `admin/modem/dashboard`, then `admin/status/overview`.
   The legacy `admin/modem/dashboard` node only exists while the ROM overlay
   ships `wayne-modem-section.json`; if that file is removed before the package
   is installed, the fallback must skip step 2 to avoid a redirect loop.

Detection helper: a menu node exists only if both the menu JSON and the ACL
object `luci-app-wayne-modem` are present, so test the ACL, not just the URL.