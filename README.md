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
