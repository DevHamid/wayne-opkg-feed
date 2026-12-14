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

## luci-app-wayne-modem — the Wayne Modem page (source-build + apk lane)

The consolidated modem page is a **first-class package**, not loose ROM overlay
files: `packages/luci-app-wayne-modem/` is compiled in the ImmortalWrt 24.10.4
`armsr/armv8` SDK by `.github/workflows/build-wayne-modem.yml`, which drops the
`.ipk` into `aarch64_generic/` (index.yml then regenerates `Packages`/`Packages.gz`)
and repacks the same payload as a **noarch `.apk`** with `make-wayne-modem-apk.py`,
asserting it is byte-identical to the signed `.apk` in `apk/25.12/noarch/`.

| Lane | Artifact | Version | Feed path |
| --- | --- | --- | --- |
| opkg (24.10) | `luci-app-wayne-modem_1.0.0-r1_all.ipk` | `1.0.0-r1` (SDK emits the "-rN" form from PKG_RELEASE:=1) | `aarch64_generic/` |
| apk (25.12) | `luci-app-wayne-modem-1.0.0-r1.apk` | `1.0.0-r1` (noarch) | `apk/25.12/noarch/packages.adb` |

Menu route: `admin/modem/wayne-modem`, view `wayne-modem/modem`, ACL object
`luci-app-wayne-modem` (unchanged names; grants only extended). Sections:
`#overview` (default), `#connection`, `#cellrf`, `#services`. Full route contract
and the ROM-side overlay files that become redundant are documented in
[`docs/evidence/modem-page-route.md`](docs/evidence/modem-page-route.md) — read it
before wiring the default landing page on the `debug-wayne-openwrt` board.

Install (opkg lane):

```sh
echo 'src/gz wayne https://raw.githubusercontent.com/DevHamid/wayne-opkg-feed/master/aarch64_generic/' >> /etc/opkg/customfeeds.conf
opkg update
opkg install luci-app-wayne-modem
```

The package does **not** ship the `/usr/lib/wayne/*` backends or the
`/usr/libexec/rpcd/wayne.*` ubus bridges; those stay in the ROM overlay, and the
page renders a readable "modem not available" state when they are missing.

Offline gates (run in CI on every build):

```sh
python3 check-page-acl.py .     # every declared RPC/file/uci is ACL-granted
node --check packages/luci-app-wayne-modem/files/www/luci-static/resources/view/wayne-modem/modem.js
```

After adding checksum-pinned upstream APKs and updating `upstream.json`,
regenerate/sign with the existing private key **outside the repository**:

```sh
python3 make-apk-index.py --apk /path/to/apk.static --sign-key /secure/path/themes-2512.pem
```

The shifu operator's key is retained in the profile-private
`~/.config/wayne-feed-signing/themes-2512.pem` (mode 0600); it is not committed
or printed. CI verifies the committed APK lane without signing secrets. The
opkg `make-index.py`/`Packages.gz` lane remains independent and unchanged.

## `luci-app-wayne-modemmanager` (source-built, in progress)

`packages/luci-app-wayne-modemmanager/` is the merged Modem + Radio app: a
React 18 + Tailwind v4 UI built by Vite into one `app.js`, plus a Rust rpcd
plugin (`wayne.telemetry`) cross-compiled to `aarch64-unknown-linux-musl`.

It is **not** in the feed yet. First gate — the local build — is green:
`./build-all.sh` exits 0 from a clean clone and produces

| Output | Check |
| --- | --- |
| `files/www/luci-static/resources/wayne-dash/app.js` | 263 kB, contains `mountWayneDashboard` |
| `files/usr/libexec/rpcd/wayne.telemetry` | `ELF 64-bit LSB executable, ARM aarch64, statically linked, stripped` |

Toolchain pinned by `frontend-web/package-lock.json` + `backend-rust/Cargo.lock`;
versions and the `rust-lld` (no external musl gcc) linker note are in the package
[README](packages/luci-app-wayne-modemmanager/README.md#4-build). Next gates:
device-verified sysfs paths, then the SDK/CI packaging workflow.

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
