# wayne-opkg-feed

Custom opkg feed for the **wayne** (Xiaomi Mi 6X / SDM660) ImmortalWrt pocket-modem build.

Hosts third-party packages that aren't in the official ImmortalWrt feeds so
`assemble-2410.py` can pull them at build time by adding one entry to `PKG_REPOS`.

## Managed ModemManager r24 (required for Wayne IPA-v2)

`aarch64_generic/modemmanager_1.22.0-r24_aarch64_generic.ipk` is the native
managed IPv4/QMAP mux-1 build from wayne-openwrt CI run **47114692461**, source
`4a51eddf4e8ee3c0af39968a8f642f6fd11f386d` (`fix/managed-lte-downlink`,
`.github/workflows/build-managed-mm.yml`). SHA-256:
`892f962882c28f607ba6312fd5432216c33b02bc5454415fd0634fb9842b41d2`.
Do not substitute r23: it lacks the managed embedded/1 + mux1 data-plane
backend. The companion `modemmanager-rpcd` remains r23 because the supplied
CI artifact contains only the main package; its unversioned `modemmanager`
dependency is compatible with r24. It is not falsely relabeled as r24.

Live verification: DPM embedded/1 RX4/TX5, UIM activation, radio online,
procd-managed MM plus an early IPA net event; then
`mmcli -m any --simple-connect=apn=internet,allowed-auth=none,ip-type=ipv4`.
The bearer reports its address/route/DNS; netifd must apply those separately.
`https://www.byu.id/` returned HTTP 200 (5,585 bytes). The plain HTTP probe
`http://byu.id/` timed out; cold-boot validation is still pending.

The old SDK r23 workflow is manual-only to prevent an index update from
rebuilding/reintroducing the obsolete main package. Rebuild r24 from its
recorded managed-source workflow, not by changing the legacy release label.
Package indexes use deterministic gzip so index CI does not create a new
commit solely for a timestamp.

## Lanes

**Prebuilt lane** — static `.ipk`s under `aarch64_generic/`, with a generated
`Packages` / `Packages.gz` index. Drop an `.ipk` in, CI regenerates the index,
the build pulls it. Seeded with:

| Package | Source | Note |
| --- | --- | --- |
| `luci-app-sms-manager` | [4IceG/luci-app-sms-manager](https://github.com/4IceG/luci-app-sms-manager) | SMS/USSD/AT via ModemManager. `_all.ipk` (arch-indep). Requires `modemdata` + `sms-tool`. Dev version — expect rough edges. |
| `luci-theme-aurora` | [EAMONXG feed](https://openwrt.eamonxg.fun/) | LuCI theme (Vite + Tailwind). Deps `libc, luci-base`. Baked into ROM. |
| `luci-app-aurora-config` | [EAMONXG feed](https://openwrt.eamonxg.fun/) | Aurora theme config UI. Deps `libc, luci-base`. Baked into ROM. |
| `luci-theme-shadcn` | [EAMONXG feed](https://openwrt.eamonxg.fun/) | Modern sidebar LuCI theme (shadcn/ui). Deps `libc, luci-base`. Baked into ROM. |
| `luci-mod-dashboard` | [EAMONXG feed](https://openwrt.eamonxg.fun/) | LuCI dashboard page. **Not baked into ROM**: deps `libiwinfo20230701` + `ucode-mod-uloop` are absent from ImmortalWrt 24.10 aarch64 feeds. Present in feed for manual install when deps are added. |

**Source-build lane** (planned) — packages that only ship as source and must be
compiled from an OpenWrt SDK in CI, then published here as `.ipk`s:
`adguardhome` (kenzok8), `luci-app-dockerman` (sirpdboy), `luci-app-poweroffdevice` (sirpdboy).
`docker`/`dockerd` come from the official ImmortalWrt feed, not this repo.

## Self-hosted 25.12 APK themes

The existing 24.10 IPKs and their opkg indexes are unchanged. The APK lane is
`apk/25.12/noarch/`, containing Aurora 1.4.4, Aurora Config 1.2.5 and shadcn
0.6.4, plus a signed `packages.adb`. `apk/25.12/upstream.json` records source
URLs, source commits, original SHA-256 and mirrored SHA-256. These are native
APK v3 packages built with the upstream **25.12.5 SDK**, not converted IPKs.
All declare `noarch` and depend only on `libc` and `luci-base`; their payloads
are LuCI JS/CSS/templates/config data, not architecture-specific binaries.
They are intended for the Wayne 25.12.1 LuCI runtime; no device rendering or
pixel-identical equivalence with the older 24.10 theme version is claimed.

The upstream public key fingerprint matched the published site fingerprint,
but both APK host tools 3.0.5 and 3.0.11 rejected the downloaded signatures.
The source bytes were verified against the HTTPS manifest's SHA-256, then
**only signatures were replaced**, using the Wayne theme feed key. Payloads
and package dependency metadata are unchanged. No upstream-signature
verification is claimed. Both the index and mirrored APKs verify with
`apk/25.12/keys/wayne-themes.pem` (public key only).

For manual installation on a 25.12 APK system:

```sh
wget -O /etc/apk/keys/wayne-themes.pem https://raw.githubusercontent.com/DevHamid/wayne-opkg-feed/master/apk/25.12/keys/wayne-themes.pem
printf '%s\n' 'https://raw.githubusercontent.com/DevHamid/wayne-opkg-feed/master/apk/25.12/noarch/packages.adb' > /etc/apk/repositories.d/wayne-themes.list
apk update
apk add luci-theme-aurora luci-app-aurora-config luci-theme-shadcn
uci set luci.main.mediaurlbase='/luci-static/shadcn'
uci commit luci
```

Review/trust the public key before adding it. The ROM pins this feed to an
immutable Git commit and ships the same public key. It never imports IPKs
into 25.12 or relaxes the managed ModemManager version requirement.

Verify a checkout without a private key:

```sh
python3 make-apk-index.py --apk /path/to/apk.static
```

## `luci-app-wayne-modemmanager` — the one Wayne UI app (modem + radio + dashboard)

`packages/luci-app-wayne-modemmanager/` is the merged app. It ships **one package,
one menu entry, one ACL file**:

| Tab | View | Source |
| --- | --- | --- |
| Dashboard (landing) | `wayne/dashboard` | React 18 + Tailwind v4 bundle `wayne-dash/app.js` |
| Cellular | `wayne/modem` | React 18 + Tailwind v4 bundle `wayne-dash/app.js` |
| Modem & bearer | `wayne/modem` | the former consolidated modem page (moved verbatim) |
| Radio | `wayne/radio` | `wayne-openwrt` radio page, byte-identical (`7f91c42`) |

The Cellular tab includes an APN editor (app 1.3.12-r1). Saving calls the
confirmation-gated `wayne.telemetry.set_apn` RPC, which writes and commits both
`network.wwan.apn` (the live ModemManager/netifd setting) and
`wayne_dash.global.apn` (the UI's displayed value), then reads both back. This
only changes the APN for the next connection; reconnect mobile data to apply it.
APN values are limited to 100 ASCII letters, digits, `.`, `-`, or `_`. The older
`wayne-modem.main.apn` field is not used by the live WAN configuration.

The app CI builds the source payload, then packages both the 24.10 `.ipk` and
25.12 `.apk`. The 25.12 job needs Alpine's static apk tool, and that pin goes
stale every time Alpine rotates the version out of its directory (3.0.12 and
3.0.14 both ended in HTTP 404 on this step). The workflow now pins
`apk-tools-static-3.0.15-r0.apk` with SHA-256
`3c82b5702b799eae126d4d4f5a794fa46e17d98d35512ef19f104593102994ca`.
When it fails again: list
`https://dl-cdn.alpinelinux.org/alpine/v3.23/main/x86_64/` for the current
`apk-tools-static-*` file, download it, check `sha256sum`, confirm it contains
`sbin/apk.static` and that `./sbin/apk.static --version` prints the expected
release, then update the URL and the digest in the SAME commit.
The retry must pass before either package or the ROM can be called release-ready.

Menu route: one sidebar row `admin/modem/wayne` (*Wayne Modem Manager*) that lands
on `admin/modem/wayne/dashboard`; tabs at `admin/modem/wayne/{dashboard,modem,radio}`.
ACL object: `luci-app-wayne-modemmanager`. Version `1.3.12-r1`.

`packages/luci-app-wayne-modem/`, its built noarch `.apk`, its `upstream.json`
entry and `build-wayne-modem.yml` are **deleted**: the merge folds them in, and the
merged package carries an `aarch64` Rust binary (`wayne.telemetry`), so its apk lane
is an aarch64 build, not a noarch repack. The shape, the capability-by-capability
parity table, the deliberate path/ACL renames and the ROM-side handoff are in
[`docs/evidence/t_c18e9585-modem-radio-merge.md`](docs/evidence/t_c18e9585-modem-radio-merge.md).

Radio behaviour is **not** authored here: the view is vendored from the
`debug-wayne-openwrt` board and pinned in
`packages/luci-app-wayne-modemmanager/vendor-provenance.json`; it consumes
`/usr/lib/wayne/wayne-radio-status` + `/usr/lib/wayne/wayne-radio-ctl`, which stay in
the ROM overlay. Re-vendor (and re-pin) when that board lands a new `radio.js`.

The Dashboard tab's data comes from the Rust rpcd plugin `wayne.telemetry`
(`get_all`, `get_usage`, `set_flash`, `switch_sim`, `set_airplane`,
`get/set_power_policy`, `get/set_allowed_bands`). Every sysfs path it reads was
verified on the device on 2026-12-14; the captures are in
[`docs/evidence/t_3e1250d8-backend-device-verification.md`](docs/evidence/t_3e1250d8-backend-device-verification.md).
Two findings worth knowing: `usb/online` reads `0` while charging (presence is
`usb/present`), and `thermal_zone0` is the PMIC, not the CPU — CPU temperature is
the peak of the zones whose `type` starts with `cpu`/`cpuss`. Unreadable nodes
return `null`; refused writes return `{"ok":false,"error":"..."}`.

The React dashboard consumes that contract directly: one 1.4 s `get_all` poll plus
the slower `system.info`, `iwinfo`, `network.interface dump` and `uci get` reads,
with a 60-sample rolling window kept in the browser. No page holds a default
value — `null` renders as `—`, and the demo fixture in
`frontend-web/src/api/dev-fixtures.js` is dropped from the shipped bundle
(`import.meta.env.DEV`). The per-screen source table and the rules are in
[§8 of the package README](packages/luci-app-wayne-modemmanager/README.md).

Build (needs Node + Rust; see the package README for pinned versions):

```sh
cd packages/luci-app-wayne-modemmanager && ./build-all.sh   # app.js + wayne.telemetry
```

Offline gates — run all four before committing:

```sh
python3 check-page-acl.py .        # one package, one menu entry, one ACL, every RPC granted
python3 tools/check-vendored.py .  # vendored radio view + moved assets match their pins
node --check packages/luci-app-wayne-modemmanager/files/www/luci-static/resources/view/wayne/dashboard.js
node --check packages/luci-app-wayne-modemmanager/files/www/luci-static/resources/view/wayne/modem.js
node --check packages/luci-app-wayne-modemmanager/files/www/luci-static/resources/view/wayne/radio.js
node tools/page-sim.js             # modem page renders with full, absent and stale payloads
```

Install from the feed:

```sh
# opkg, 24.10 (aarch64_generic/ = the .ipk lane + generated Packages index)
echo 'src/gz wayne https://raw.githubusercontent.com/DevHamid/wayne-opkg-feed/master/aarch64_generic/' >> /etc/opkg/customfeeds.conf
opkg update && opkg install luci-app-wayne-modemmanager

# apk, 25.12 (apk/25.12/aarch64_generic/ = the .apk lane + lane packages.adb)
wget -O /etc/apk/keys/wayne-themes.pem https://raw.githubusercontent.com/DevHamid/wayne-opkg-feed/master/apk/25.12/keys/wayne-themes.pem
printf '%s\n' 'https://raw.githubusercontent.com/DevHamid/wayne-opkg-feed/master/apk/25.12/aarch64_generic/packages.adb' \
  > /etc/apk/repositories.d/wayne-app.list
apk update && apk add luci-app-wayne-modemmanager
```

`apk/25.12/aarch64_generic/packages.adb` is generated from the lane `.apk`
files by `make-apk-lane-index.py` (never hand-edited, so the index cannot list
a package the lane does not ship) and CI fails when the two drift apart.
The package deliberately declares **no `kmod-*` dependency**: it targets
images that reuse a vendor kernel with `NF_CONNTRACK` built in, and the armsr
target publishes no kmods, so a hard kmod dep would make it uninstallable on
its only hardware. Traffic counters fall back to `/proc/net/dev` when `vnstat`
is absent.

The package does **not** ship the `/usr/lib/wayne/*` helpers or the ROM's
`wayne.dashboard` / `wayne.charge` ubus objects; those stay in the ROM overlay, and
every page renders a readable "unavailable" state when they are missing.

After adding checksum-pinned upstream APKs and updating `upstream.json`,
regenerate/sign with the existing private key **outside the repository**:

```sh
python3 make-apk-index.py --apk /path/to/apk.static --sign-key /secure/path/themes-2512.pem
```

The shifu operator's key is retained in the profile-private
`~/.config/wayne-feed-signing/themes-2512.pem` (mode 0600); it is not committed
or printed. CI verifies the committed APK lane without signing secrets. The
opkg `make-index.py`/`Packages.gz` lane remains independent and unchanged.

## Merge status

The fold is done in-tree (t_c18e9585): one package, one sidebar entry
(`admin/modem/wayne`), one ACL object, three tabs. The feed does **not** publish
artifacts yet.

| Gate | State |
| --- | --- |
| local build `./build-all.sh` (clean clone) | green — `app.js` 263 kB + static aarch64 `wayne.telemetry` |
| `check-page-acl.py` | green — 1 package, 1 menu entry + 3 tabs, 1 ACL object, every RPC granted |
| `tools/check-vendored.py` | green — radio view pinned to `7f91c42`, moved assets pinned |
| `tools/page-sim.js` | green — full, absent and stale payloads render |
| device run | not yet |

Still open before it can ship: device-verified backend paths (t_3e1250d8), real
data instead of sample series on the React pages (t_063a54ef), the SDK/CI
packaging workflow (t_548d7d25), then publishing + ROM dependency (t_254deb10).

## Credits

Packages are built and maintained by their upstream authors — this feed only
repackages/mirrors them for the wayne build.

- [4IceG](https://github.com/4IceG) — luci-app-sms-manager
- [kenzok8](https://github.com/kenzok8/openwrt-packages) — adguardhome (+ more)
- [sirpdboy](https://github.com/sirpdboy) — luci-app-dockerman, luci-app-poweroffdevice
- [koshev-msk](https://github.com/koshev-msk/modemfeed) — mmconfig, sms-tool, qminfo, qtools, modeminfo
- [bobbyunknown](https://github.com/bobbyunknown) — luci-app-syscontrol
- [KawaiiHachimi](https://github.com/KawaiiHachimi/luci-theme-material3) — luci-theme-material3

## Adding a package to the build

In `assemble-2410.py`:

```python
PKG_REPOS = {
    ...
    'wayne': 'https://raw.githubusercontent.com/DevHamid/wayne-opkg-feed/master/aarch64_generic/',
}
```

then add the package name to `install_utils`'s `requested` list. `install_utils`
merges this feed's `Packages.gz`, resolves deps, and verifies SHA256.
