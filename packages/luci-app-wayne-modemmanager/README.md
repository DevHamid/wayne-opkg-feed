# LuCI Expressive Dashboard (`luci-app-wayne-modemmanager`)

**Target device:** Xiaomi Mi 6X (`wayne`, Snapdragon 660, Linux 6.6-sdm660)
**Architecture:** `aarch64_generic` (backend built for `aarch64-unknown-linux-musl`)
**Packages:** OpenWrt 24.10 (`.ipk`) and OpenWrt 25.12+ / snapshots (`.apk`)

---

## 1. Project layout
#### Explanation
- `frontend-web/`: React + Tailwind CSS user interface (the Dashboard tab).
- `backend-rust/`: Rust rpcd plugin and battery-policy daemon.
- `files/`: files copied into the router image. It holds the three LuCI views —
  `view/wayne/dashboard.js` (React host), `view/wayne/modem.js` (Modem & bearer),
  `view/wayne/radio.js` (Radio) — behind one menu entry and one ACL object
  (`luci-app-wayne-modemmanager`).
- `vendor-provenance.json`: origin + sha256 of every file this repo does not
  author (the radio view is owned by the `debug-wayne-openwrt` board; the modem
  page and its assets came from the deleted `luci-app-wayne-modem` package).
  `tools/check-vendored.py` fails when a pin no longer matches.
- `AGENTS.md`: prompt and open tasks for your coding agent.

## 2. Required packages
#### Explanation
The Makefile pulls in the main dependencies. Check that your firmware also has the web server and Wi-Fi pieces.

- LuCI and web: `luci-base`, `uhttpd`, `uhttpd-mod-ubus`, `rpcd`, `rpcd-mod-luci`, `rpcd-mod-iwinfo`
- Modem and network: `modemmanager`, `iwinfo`, `wpad-openssl`
- Statistics: `vnstat2`, `kmod-nf-conntrack`
- Optional: `zram-swap`

The backend controls the modem with `mmcli`. Do not let `uqmi` manage the same modem.

## 3. Kernel paths used by the backend
#### Explanation
These are assumptions until you check them on the device.

- Battery: `/sys/class/power_supply/battery/` (`capacity`, `status`, `current_now`, `voltage_now`, `temp`, `cycle_count`, `charge_counter`, `constant_charge_current_max`)
- USB power: `/sys/class/power_supply/usb/online`
- CPU temperature: `/sys/class/thermal/thermal_zone0/temp`
- Flash LEDs: `/sys/class/leds/led:torch_0/brightness` (back), `led:torch_1` (front)
- Connection count: `/proc/sys/net/netfilter/nf_conntrack_count`

## 4. Build
#### Explanation
You need Node.js, npm and Rust (with `rustup`). The script builds the UI and backend and puts both into `files/`.

```bash
cd luci-app-wayne-modemmanager
./build-all.sh
```

Verified toolchain (first green run, `./build-all.sh` exits 0 from a clean clone):

| Tool | Version |
| --- | --- |
| node | v26.12.1 |
| npm | 12.2.2 |
| rustc / cargo | 1.100.1 (LLVM 23.1.5) |
| rust target | `aarch64-unknown-linux-musl` (rustup stable) |
| vite | 6.4.6 |
| react / react-dom | 18.3.1 |
| tailwindcss + `@tailwindcss/vite` | 4.3.5 |
| serde_json | 1.0.157 (`Cargo.lock` committed) |

No external musl toolchain is needed: `backend-rust/.cargo/config.toml` sets
`linker = "rust-lld"`, which rustc resolves from the rustup toolchain's sysroot
(`lib/rustlib/<host>/bin/rust-lld`) — it is not on `PATH` and `aarch64-linux-musl-gcc`
does not have to be installed. The result is
`ELF 64-bit LSB executable, ARM aarch64, statically linked, stripped`.
`frontend-web/package-lock.json` and `backend-rust/Cargo.lock` are committed, so
both halves build reproducibly.

## 5. Package with the OpenWrt SDK
#### Explanation
Run step 4 first. The SDK only packages the files that were already built.

```bash
cp -r luci-app-wayne-modemmanager /path/to/openwrt-sdk/package/
cd /path/to/openwrt-sdk
./scripts/feeds update -a && ./scripts/feeds install -a
make menuconfig   # LuCI -> 3. Applications -> luci-app-wayne-modemmanager
make package/luci-app-wayne-modemmanager/compile V=s
```

The package appears under `bin/packages/`: `.ipk` with the 24.10 SDK, `.apk` with 25.12+.

## 6. Install on the device
#### Explanation
Copy the package to the device and run the commands for your OpenWrt version.

OpenWrt 24.10:

```bash
opkg update
opkg install ./luci-app-wayne-modemmanager_*.ipk
/etc/init.d/rpcd restart
```

OpenWrt 25.12+:

```bash
apk update
apk add --allow-untrusted ./luci-app-wayne-modemmanager-*.apk
/etc/init.d/rpcd restart
```

Then open LuCI and go to **Modem → Wayne Modem Manager** (one row, three tabs:
Dashboard, Modem & bearer, Radio).

## 7. Safety and current limits
#### Explanation
- Verify the charging and LED paths before using those controls.
- The charge limit is off by default. Low-battery shutdown is **on** by default at 3%.
- Many Usage, Wi-Fi, Storage, System and Thermal values are still mock data.
- The **Modem & bearer** and **Radio** tabs are the existing, working pages moved
  into this package; the Dashboard tab is the one that still mixes sample data.
- The Rust backend and the UI build are compile-tested (`./build-all.sh` exits 0,
  `aarch64` static binary + `app.js` land in `files/`), but nothing has been run on
  the device yet.
