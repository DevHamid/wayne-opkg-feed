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
`set_power_policy`, `set_allowed_bands`, `set_network_mode`, `set_radio_policy`,
`power_action` — all implemented; there is no
`not_implemented` fallback left.

`set_radio_policy` is the band/mode persistence control. It writes the UCI flag
`wayne-radio.main.reapply_boot` (0|1) with the `confirm-radio-policy` token,
commits the config, and reads the value back in the response. `get_all` exposes
the same flag as `cellular.reapply_boot`. The durable source of intent is UCI;
the device-qualified boot helper `/usr/lib/wayne/wayne-radio-boot` honours the
flag at preconnect and re-applies the saved policy after the modem registers. The
modem's own NV persistence is unverified and is not claimed.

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
- A SIM switch is only reported successful once the target slot reports a
  **ready** USIM. A card that answers with `Application state: 'detected'` never
  initialises, so the QMI provisioning session is accepted and then leaves the
  modem with a primary GW that has no card — ModemManager reports `failed`, the
  operator and signal disappear, and the device needs a reboot. The backend now
  waits up to 20 s for the target USIM to reach `ready`, restores the previous
  slot's session if it does not, and re-arms `modem-boot-trigger` when
  `/sys/class/modem-boot/modem0/state` has dropped out of `online`
  (`target_sim_not_ready`).
- The Dashboard tab reads only real data now (see §8): one 1.4 s poll of
  `wayne.telemetry.get_all` plus the slower `system.info` / `iwinfo` / netifd
  calls, with the rolling window kept client-side. The **Modem & bearer** and
  **Radio** tabs are the existing, working pages moved into this package.
- The Rust backend and the UI build are compile-tested (`./build-all.sh` exits 0,
  `aarch64` static binary + `app.js` land in `files/`). The backend's device reads
  were captured from the running phone, but the built binary has not yet been
  executed on the device, and the charge-inhibit / SIM-switch / airplane writes
  have deliberately not been exercised.

## 8. Frontend data contract
#### Explanation
Every screen is a pure function of one `buildView()` snapshot
(`frontend-web/src/lib/view.js`); pages never see raw JSON and never see a default.

| Screen | Source |
| --- | --- |
| Home | `get_all` (battery, signal, SIM, wifi, month totals), `uci get wayne_dash.global.apn` |
| Status / Usage | `get_usage {period}` (vnStat buckets) + counter deltas of `get_all.ifaces` |
| Cellular | `get_all.cellular` (ModemManager), `get_bands`, writes via `set_allowed_bands` |
| Wi-Fi | `iwinfo devices/info/assoclist/scan`, `network.interface dump`, `get_all.wifi.radios` |
| Battery | `get_all` battery/usb/charge objects, `get_power_policy`, writes via `set_power_policy` |
| Storage | `get_all.storage` (`df -Pk`) + `system.info` memory/swap |
| System | `system.board` + `system.info` + `get_all.ifaces`/conntrack |
| Thermal | `get_all.thermal` (CPU zones picked by type name, battery by its own sensor) |

The Wi-Fi Signal and Link Speed charts are built only from a measured peer link:
in STA mode from `iwinfo info` (`signal`, `bitrate`), in AP mode from the
average signal of `authorized` stations in `iwinfo assoclist` and their summed
`thr`. An AP's own `info` reply carries no peer signal or rate — its `signal: 0`
is not a reading — so those charts say "iwinfo reports no authorized client
signal/rate" instead of plotting zeros. `tools/test-wifi-chart-metrics.mjs`
pins that mapping in the CI gate.

Rules the code enforces:

- A value the backend could not read is `null`; `fmt*()` in `lib/format.js`
  render it as `—`. There is no fallback number, no jitter, no seeded array.
- Charts plot the samples that arrived. Under two real samples the chart prints
  "collecting samples…" instead of drawing a line.
- `src/api/dev-fixtures.js` is the only place with demo values. It is imported
  dynamically behind `import.meta.env.DEV`, so the shipped `app.js` contains no
  fixture data (verify: `grep -c "wayne_5G\|2818" files/www/luci-static/resources/wayne-dash/app.js`
  must print `0`). When the fixture is attached the UI shows an amber banner
  saying every reading is demo data.
- One timer owns the poll (`App.jsx`); the window is capped at 60 samples so the
  page cannot grow without bound.
- ETA to empty is `charge_counter_mah / |current_ma|`; the percentage slope is
  only a fallback because capacity moves in 1 % steps.

### Rendering rules added in 1.3.16-r1 (a design pass read off phone screenshots)

- **A zero-length dash with a round cap still paints a dot.** Two stray dots sat
  inside the Mobile Data donut because `strokeDasharray="0 289"` +
  `strokeLinecap="round"` draws a dot, not nothing. Draw a ring segment only when
  its length is at least 1.5 px (`ARC_MIN` in `HomePage.jsx`), and gate the hero
  pill's battery arc the same way. Applies to any future `stroke-dasharray` arc.
- **Dots must not share the ring's radius.** `DuoStatusIcon` drew the four signal
  dots at `R = 40`, i.e. exactly on the battery ring, so they read as pagination
  dots. They now sit at radius 31 with `r = 2.9`, clear of the ring stroke
  (36.1 inner edge) and of the Wi-Fi glyph.
- **An unlabelled dark circle reads as a camera hole.** The rail's top dot was a
  fixed `#12151c`; it now reports the modem link (green registered/connected,
  amber otherwise, grey with the radios off) with a `title`/`aria-label`.
- **Never print a raw iwinfo token.** `NOHT` is the driver's "no 802.11n"; the
  badge now runs it through `htLabel()` in `lib/wifiLabel.js`
  ("802.11g", "802.11ac · 80 MHz") and unknown tokens fall back to `—`.
  Pinned by `tools/test-wifi-labels.mjs` (CI gate).
- **Both donut rings measure the same quota.** The inner (Wi-Fi) arc used to be
  `cellArc * 0.62` — decoration. It is now `pctOf(wifiMonth, monthly_quota)`.
- **An empty month gets words, not an empty box.** A 0 %-tall bar and "0 / 30 GB"
  read as a rendering fault; the card now says "vnstat has no month total yet"
  and the tile is dashed with "no month traffic yet".
- **AP mode has no link rate, so use the client metrics.** A Master interface
  returns no `bitrate`/`signal`; the Link card headline now uses the same client
  expected throughput (or negotiated PHY rate when the driver omits `thr`) as the
  chart, with a label that says which. The sub-line uses the average associated
  client RSSI. The two "floating white lines" on the device screenshot were the
  old em-dash pair.
- **`fmtKbps` keeps kbit/s below 1000.** It used to label them `Mbps`, so a
  540 kbit/s link printed "540 Mbps".
- **Wi-Fi rail strength has one source**: `wifiStrength()` in `lib/wifiMetrics.js`
  (0 is reserved for "Wi-Fi off"; a weak-but-linked station lights one arc). In
  AP mode the value comes from the average associated-client RSSI, not the
  Master interface's empty `signal`.

### Home month cards and the Messages shortcut (1.3.18-r1)

- **Month cards fall back to the same totals as Status.** `usage.month.*` wins
  when vnstat has a month bucket; otherwise `usage.cellular` / `usage.wifi` are
  used. The quota ring derives its used share from those bytes, and the chip
  reads `since boot` when the source is `/proc/net/dev`. The backend also sums
  the newest `traffic.days` month when vnstat has days but no `months` entry.
- **Messages opens the SMS manager.** The right rail has a Messages item between
  Wi-Fi and Battery, using the MynaUI `chat-messages` path. It is an `<a>` to
  `admin/modem/luci-app-sms-manager` (via `L.url()` when available) because that
  page is a LuCI view, not a React tab.
- **Dark mode gets the dark flag.** `DuoRail` passes `dark` to `DuoStatusIcon`;
  without it the arcs and signal dots were drawn in the light-theme colour on a
  dark rail.

### Client list (1.3.17-r1)

- **Two sources, one row.** The Wi-Fi page lists a client once, joined on the MAC:
  `iwinfo assoclist` gives signal, expected throughput, PHY rate, idle and the
  byte counters; the dhcp lease table gives the name and the IPv4 address.
  The lease rows are parsed in the backend (`parse_dhcp_lease()` reading
  `/tmp/dhcp.leases`, exposed as `get_all().wifi.leases`) and joined in
  `lib/wifiClients.js`. This is why no `luci-rpc` grant is needed — the same
  answer without a second ubus object or a per-poll RPC.
- **dnsmasq writes `*` for a client that never sent a hostname.** The backend
  turns it into `null`, so the row shows the address instead of an asterisk.
- **A lease without an associated station is still a client.** A sleeping phone
  keeps its address; those rows are listed after the associated ones and say
  "not associated" rather than being dropped or counted as a station.
- **`expires` is an absolute epoch second.** `leaseRemainingS()` renders the
  countdown; `0` (or a missing value) is a permanent lease, printed as "lease
  without expiry", never as "expired".
- **The stock page's "Reserve IP" is not ported.** It writes a `dhcp` host
  section, which is a config change and needs its own confirmation gate; the
  card stays read-only until that exists. The IAID/DUID columns were dropped on
  purpose — with no IPv6 leases they printed rows of dashes.
- Pinned by `tools/test-clients.mjs` (join, lease-only row, null-not-zero,
  duplicate MAC, countdown).

### Rail icon layout — measured off the owner's reference (1.3.23-r1)

1.3.22 guessed the layout from screenshots and the owner rejected it ("worse").
This version measures the reference image instead: the icon is segmented into
connected components, the ring is circle-fitted (Kåsa) and the ink coverage is
sampled by angle. Everything below is a measurement, converted to the 0–100
viewBox, not an eyeball estimate.

- Ring: **two arcs**, centre (50, 51), **R 28.9**, stroke **5.5** — gaps of 32°
  at the top (the percentage) and 46° at the bottom (the dots). A single 264° arc
  put the dots on the stroke and they read as merged with the ring.
- Percentage: **font-size 20, baseline y 34.4**, so the cap height is 14.5 units
  and the digits sit in the top gap instead of on the ring.
- Wi-Fi glyph: origin y **61.3** (below the ring centre), inner arc **r 10**,
  outer arc **r 17.4**, wedge **5.9**, stroke 3.5 — the reference's glyph is
  bigger and lower than a glyph centred on the ring.
- Dots: **r 2.8**, on the ring's radius, at **±10° and ±31° off straight down**,
  inside the bottom gap. They stay data-driven (lit per cellular bar, tier
  coloured); the reference's always-solid row is a rendering of full signal.
- The rail icon is 50/62 px and the old percentage pill is gone — the number
  lives in the icon, so the pill printed it twice.
- Missing reading: `—` in the gap, empty track. No default number, no jitter.

### Wider top slot, larger digits (1.3.28-r1)

The owner's own 74 % shot puts the digits *standing in* the ring's opening, with
the arc caps level with the digits' upper third and real daylight on both sides.
1.3.27's 27° slot read as "squeezed between two stubs" by comparison, so the slot
is now **44° a side** (`240°→316°` left, `44°→120°` right) and the percentage grew
to `fontSize 28` on baseline `27`. The slot still has to keep the digits off the
band at every height: the digit corners reach ~18° from 12 o'clock at the ring's
inner radius, well inside 44°.

### Percentage in the top slot (1.3.27-r1)

1.3.26 put the digits inside a ring whose top was closed, which the owner rejected
against his mockup: the number belongs in a slot **between the two top ends**.
The track is therefore split into a left run `240°→333°` and a right run
`27°→120°` — 27° a side, because at rail size the digits need visible daylight
from the round caps and the bare chord (24°) left them touching at 50 px — and
the charge, still anchored at 240° and growing clockwise, is clipped to those two
runs so it never paints across the slot. A fill step that crosses 12 o'clock
stops at the slot's left edge and reappears at its right edge.

Consequences at 85 %: the left run is fully lit, the right run is lit from 27° to
84°, and the 36° between 84° and 120° stays pale — the same unfilled sliver the
reference shows, now sitting next to the bottom gap instead of behind the digits.
The percentage is `fontSize 25` on baseline `29`.

### Icon ported to the owner's reference CSS (1.3.26-r1)

1.3.24 and 1.3.25 both anchored the battery fill at 12 o'clock and only moved the
pale remainder around; the owner's reference (the
[iPhone-Duo-New-Status-Icon](https://github.com/ovoowovo1/iPhone-Duo-New-Status-Icon)
CSS, plus five screenshots of its steps) settles it with a different anchor
entirely. Every number below is a port of that 1em coordinate system into the
component's 100-unit viewBox (1em = 100 units) and was checked against a render of
the reference page:

- ring: `R 46.5`, stroke `7`, one open arc of **240°** starting at **240°**
  (bottom-left, 8 o'clock) with a **120° gap at the bottom** for the dots;
- battery fill: grows **clockwise from that bottom-left end**, `240 + pct × 2.4`
  degrees — a quarter battery lights the 8-to-10 o'clock band, half lights the
  whole left side, 85 % leaves a sliver pale on the right, 100 % closes the ring.
  At 85 % the component renders ink `236°→360°` and `0°→89°`, which is exactly the
  reference render's own scan;
- Wi-Fi glyph: concentric arcs of `R 30.5` and `R 17.9`, stroke `6.24`, spanning
  ±39.1° and ±35° about 12 o'clock, both centred at `y 65.3`; the round line caps
  are the reference's cap dots (`stroke/2 = 3.12`), and the wedge under them is a
  rounded diamond `(50,54.4) (56.3,58.4) (50,64.3) (43.7,58.4)`;
- signal dots: `r 5` at `x 26 / 42 / 58 / 74`, with the middle pair `5.5` units
  lower — the row follows the ring's curve instead of cutting across the gap;
- the percentage stays (the reference has no number): `fontSize 26`, baseline
  `y 30`, inside the ring above the glyph;
- the viewBox is now `0 0 100 104`, the reference's 1 : 1.04 box, and the rail
  sizes the icon to match so the dot row is not squashed.

### Ring drains from the bottom (1.3.25-r1) — superseded by 1.3.26-r1

Both top-anchored walks were rejected on the phone — pale notch at the top-left
in 1.3.23, at the top-right in 1.3.24 — because a ring that fills from 12 o'clock
has to park the leftover percent beside the number, and at 85 % that gap reads as
a broken ring. The owner picked the bottom-drain convention from a three-way
render ("B for sure"):

- `gapHalf = GAP_BOT + (1 - pct/100) * 102` — the visible track is 204°
  (360 − 2×32 − 2×46);
- the green is symmetric about 12 o'clock: `[32, 180 - gapHalf]` on the right and
  `[180 + gapHalf, 328]` on the left. At 100 % the whole track is lit, at 85 %
  each side keeps 87°, at 50 % 51°, at 0 % nothing is drawn;
- no pale arc appears on the ring at any level — every lost percent widens the
  bottom gap around the four dots, which is what "the green should decrease bit
  by bit" means;
- an arc shorter than 0.6° is skipped: a zero-length arc with a round cap still
  paints a dot.

### Ring fill direction and dot clearance (1.3.24-r1) — superseded by 1.3.26-r1

Two defects the owner circled on a screenshot of 1.3.23-r1 on the phone.

- **Fill direction.** The fill walked clockwise from the top gap's right edge, so
  the last 15 % of a nearly full ring landed at the **top-left** and an 85 %
  battery read as a ring that never closed ("I circle red, is should full
  green"). It now anchors at **12 o'clock and grows counter-clockwise**, down the
  left side first. That is also the reference's convention: its 50 % image has
  the dark arc on the left and the pale track on the right, which the same
  angular ink scan confirms (dark 230–320° and across the top, pale 42–132°).
- **Dot clearance.** The bottom gap went 42° → **46°** and the dots shrank to
  **r 2.8**, so the row has free space on both sides: 46° − 31° − 5.6° ≈ 9° clear
  of each ring end, ~12° between neighbouring dots.
- **Dot order.** They were listed `[-31, -10, 10, 31]`, which runs **right to
  left** on screen — 0° is up, so 180° − 31° = 149° is down-right — and with
  three bars lit the pale dot sat at the left. The list is now
  `[31, 10, -10, -31]`, so the lit bars grow from the left like a signal meter.

### Rail Wi-Fi glyph and signal dots (1.3.21-r1)

- **A lit glyph means the radio is ON, not that a signal was measured.** The rail
  icon (`components/DuoStatusIcon.jsx`) drew its Wi-Fi arcs in the empty-track
  colour whenever no station RSSI existed, so on this AP-only device the
  indicator was invisible while Wi-Fi was working — the reading only appeared
  while a client happened to report a signal.
- `wifiIndicatorLevel(on, airplane, strength)` in `lib/wifiMetrics.js` now
  decides: off or airplane → 0; a measured link → its 1–3 arc level; **on with
  nothing measured → 3**, because an AP has no station signal of its own. The
  glyph still dims to the track when Wi-Fi is actually off, and the rail button's
  tooltip spells the state out (`Wi-Fi on` / `Wi-Fi off` / `Wi-Fi off (airplane)`).
- `tools/test-wifi-indicator.mjs` pins the table; the build workflow runs it as a
  gate next to the SIM and client tests.
- **The four signal dots are a straight row, centred on the ring's vertical axis.**
  They used to be placed on radius 31 at angles `126, 108, 90, 72` — those are not
  symmetric about 90° (offsets -36, -18, 0, +18), so the row sat low and to the
  left and hugged the ring. They now sit at y 69 with 8.6 spacing about x=50, and
  the glyph origin moved 66 → 55 so the glyph+row block is centred inside the
  ring's inner edge (radius 36.1).

### SIM slots (1.3.19-r1)

- **One registration, so one signal.** The modem activates a single UIM session
  (that is what the SIM switch moves and what `SIM_STATE_FILE` records), therefore
  exactly one slot is registered on a network. `sim_slots()` in the backend reports
  every slot qmicli can see — `card_state`, USIM readiness, which one is primary —
  and the active slot alone inherits `cellular.signal`.
- **A standby slot must never borrow the active slot's numbers.** `lib/sims.js`
  gives the standby row `signal: null` and the note "card present, standby: the
  modem is registered on another slot, so there is no signal to read". Bars or a
  dBm value there would claim a measurement the radio cannot make.
- The Home cellular card draws one tile per slot (`SIM 1 · Telkomsel · −89 dBm`
  with bars, `SIM 2 · standby · no signal · —`), and the Cellular page has a SIM
  slots card with card state, USIM readiness, operator, RSRP and SNR per slot.
- If qmicli never answers, `cellular.sims` is empty and the card says the slot
  inventory is unknown instead of showing a guessed pair of slots.
- Pinned by `tools/test-sims.mjs` (active-slot merge, standby nulls, empty slot,
  sort by slot, badge text, missing operator).

