# wayne-opkg-feed

Custom opkg feed for the **wayne** (Xiaomi Mi 6X / SDM660) ImmortalWrt pocket-modem build.

Hosts third-party packages that aren't in the official ImmortalWrt feeds so
`assemble-2410.py` can pull them at build time by adding one entry to `PKG_REPOS`.

## Lanes

**Prebuilt lane** — static `.ipk`s under `aarch64_generic/`, with a generated
`Packages` / `Packages.gz` index. Drop an `.ipk` in, CI regenerates the index,
the build pulls it. Seeded with:

| Package | Source | Note |
| --- | --- | --- |
| `luci-app-sms-manager` | [4IceG/luci-app-sms-manager](https://github.com/4IceG/luci-app-sms-manager) | SMS/USSD/AT via ModemManager. `_all.ipk` (arch-indep). Requires `modemdata` + `sms-tool`. Dev version — expect rough edges. |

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
