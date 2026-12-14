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
Every path below was read back on the device (Mi 6X / wayne, ImmortalWrt 25.12.1,
kernel `4.19.325-LKGeek-devhamid-remastered`, aarch64) on 2026-12-14. The raw
`ls`/`mmcli`/`qmicli` captures that back each one are in
[`docs/evidence/t_3e1250d8-backend-device-verification.md`](../../docs/evidence/t_3e1250d8-backend-device-verification.md).
Where a node does not exist the field is `null`; a refused write returns
`{"ok":false,"error":"..."}`. Nothing is invented.

| Reading | Path / command | Verified note |
| --- | --- | --- |
| Battery | `/sys/class/power_supply/battery/{capacity,status,current_now,voltage_now,temp,cycle_count,charge_counter,charge_full,charge_full_design,health,present,technology,time_to_full_now,charger_temp}` | all present |
| USB input | `/sys/class/power_supply/usb/{present,input_current_now,voltage_now,real_type,online}` | **`online` is 0 while charging**; presence is read from `present` |
| Charge restriction | `/sys/class/qcom-battery/{restrict_chg,restrict_cur}`, `main/constant_charge_current_max`, `parallel/input_suspend` | inhibited = `restrict_chg=1`, `restrict_cur=0`, `main_fcc=0`, `parallel=1` |
| CPU temperature | `/sys/class/thermal/thermal_zoneN/{type,temp}` | **zone numbers are not CPU**; zone0 is `pm660-tz`. CPU = peak of `cpu*`/`cpuss*` (`-usr`) types; battery = `type == battery` |
| Torch LEDs | `/sys/class/leds/flashlight` (rear, max 255), `led:torch_2` (front, max 150, 90 mA operating) + `led:switch_1` gate | `led:torch_0`/`led:torch_1` are the rear camera flash channels, **not** a front torch |
| SIM slot map | `qmicli -d qrtr://0 --uim-get-card-status`, `--uim-change-provisioning-session session-type=primary-gw-provisioning,...` | `mmcli --set-primary-sim-slot` is rejected (`Get Slot Status NotSupported`) |
| LTE signal | `mmcli -m any --signal-get` (often `--`), fallback `qmicli -d qrtr://0 --nas-get-signal-info` | ModemManager signal polling is off on this image |
| Modem port | `mmcli -m any` → `generic.primary-port` (`qrtr0`) + `/sys/class/modem-boot/modem0/state` | QMI over QRTR, not a serial port |
| Connection count | `/proc/sys/net/netfilter/nf_conntrack_count` | |
| Traffic | `vnstat --json` when the package is installed, else `/proc/net/dev` (`source` says which) | `vnstat` is not in the base image; `vnstat2` is a package dependency |
| Airplane journal | `/var/run/wayne-dashboard-airplane.json` | same file/schema as `luci-app-wayne-dashboard` |

ubus object `wayne.telemetry` (rpcd plugin): `get_all`, `get_bands`,
`get_power_policy`, `get_usage`, `set_flash`, `switch_sim`, `set_airplane`,
`set_power_policy`, `set_allowed_bands` — all implemented; there is no
`not_implemented` fallback left.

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
- Charging, LED and radio paths are read from the real nodes listed in §3; the
  backend refuses to vote on the charge restriction while
  `/usr/lib/wayne/charge.uc` (luci-app-wayne-charge) exists, because two writers
  on one restriction is how a limit gets silently released.
- The charge limit is off by default. Low-battery shutdown is **on** by default at
  3% and needs two consecutive low readings with USB absent.
- `switch_sim` requires `confirmation="confirm-sim-switch"`, `set_airplane`
  requires `confirmation="confirm-airplane"`, and both read their result back
  before reporting success.
- The Dashboard tab still mixes sample series; wiring it to `get_all`/`get_usage`
  is the frontend task. The **Modem & bearer** and **Radio** tabs are the existing,
  working pages moved into this package.
- The Rust backend and the UI build are compile-tested (`./build-all.sh` exits 0,
  `aarch64` static binary + `app.js` land in `files/`). The backend's device reads
  were captured from the running phone, but the built binary has not yet been
  executed on the device, and the charge-inhibit / SIM-switch / airplane writes
  have deliberately not been exercised.
