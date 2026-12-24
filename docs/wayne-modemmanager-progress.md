# Wayne Modem Manager — progress (plain language)

_Last updated: 2026-12-23_

This is the everyday-language version of where the merged app stands.
Technical detail lives in
[`packages/luci-app-wayne-modemmanager/README.md`](../packages/luci-app-wayne-modemmanager/README.md),
and the merge decision with a capability-by-capability parity table is in
[`docs/evidence/t_c18e9585-modem-radio-merge.md`](evidence/t_c18e9585-modem-radio-merge.md).

## What this app is

One LuCI app that replaces the separate **Wayne Modem** and **Wayne Radio**
pages. It is now really one app — one installable package, one item in the LuCI
menu, one permissions file — with three tabs:

- **Dashboard** — the new phone-shaped screen (React + Tailwind).
- **Modem & bearer** — the working modem page you already use: live telemetry,
  charts, quick actions, charge limit, APN, cell/RF readout, AdGuard.
- **Radio** — the armed-gated radio page (bands, network mode, SIM switch,
  boot re-apply).

The small helper program that reads the phone's kernel files and talks to
ModemManager is written in Rust.

## Where it stands today

| Step | Status |
| --- | --- |
| Source vendored into this repo (`packages/luci-app-wayne-modemmanager/`) | **Done** |
| `./build-all.sh` builds the screen and the Rust helper, exit code 0 | **Done** (clean clone) |
| Old modem page + radio page folded into the one app | **Done** |
| One menu entry, one permissions file, one package | **Done** |
| Old `luci-app-wayne-modem` package, its built `.apk` and its CI job removed | **Done** |
| Automatic checks (menu/permissions, vendored files, page render) | **Done** — all green locally and in CI (run `49260893650`) |
| Real data on the phone's Dashboard/Wi-Fi/Usage/Storage/System/Thermal screens | **Done in the code** — every screen reads the phone's own data; sample numbers are gone from the shipped screen |
| Real paths from the phone's kernel wired in | **Done** — read on the phone 2026-12-14; no placeholder left in the Rust helper |
| Built into an installable `.ipk` / `.apk` by CI | **Done** — both lanes publish every version (currently 1.3.16-r1) |
| Installed and tested on the phone | **Partly** — 1.3.15-r1 installed from the feed 2026-12-22; the 1.3.16-r1 design pass is built and green but not yet on the phone |

So: the merge is finished in the repo, it still builds, and the Rust helper now
reads the phone's real kernel files instead of guessed ones. Nothing has been
executed on the phone yet, and the feed does not carry the package yet.

## Why nothing was lost in the merge

Before deleting the old package we listed everything its page could do and where
that ability lives now. Nothing was dropped: the old modem page and the radio
page ship **unchanged** inside the new package as the "Modem & bearer" and
"Radio" tabs. The full list is in the merge document linked above.

What *did* change, and is worth knowing:

- The menu moved: **Modem → Wayne Modem Manager**, with the Dashboard as the
  landing tab. The old "Pocket Modem", "Pocket Radio" and "Dashboard" rows are
  replaced by this one row.
- The permissions file was renamed to `luci-app-wayne-modemmanager`.
- The radio page is copied from the other board's fixed version and is pinned by
  a checksum, so it cannot be edited here by accident. When that board changes
  the radio page, the copy is refreshed on purpose.

## What the helper actually reads (and three surprises)

All of this was read from the running phone, not from a datasheet:

- **Battery** — level, charging state, current, voltage, temperature, health,
  cycle count and charge counters from `/sys/class/power_supply/battery/`.
- **USB socket** — the phone reports "plugged in" through `usb/present`. The file
  called `usb/online` says **0 even while the phone is charging**, so using it
  would have shown the phone as unplugged while it was plugged in (and the
  low-battery shutdown would have been armed by mistake).
- **CPU temperature** — the thermal zones are not in a fixed order: zone 0 is the
  power chip, not the CPU. The helper picks the CPU by the zone's name and reports
  the hottest one; battery temperature comes from the zone called `battery`.
- **Torch LEDs** — the rear torch is `flashlight`; the front torch is
  `led:torch_2` and only lights when `led:switch_1` is on. `led:torch_0`/`torch_1`
  are the rear camera flash channels, not a front torch.
- **Charging limit** — the phone's charger does not stop when you write 0 to the
  old current file; the working mechanism is `qcom-battery/restrict_chg` +
  `restrict_cur`. On this image the existing charge app already owns that switch,
  so the new helper refuses to touch it and only reports what it sees.
- **SIM switch** — the phone rejects the "switch physical slot" command; the data
  SIM moves by moving the modem's primary data session to the other slot, and the
  helper only reports success after reading the result back.
- **Data usage** — vnstat totals when vnstat is installed, otherwise the kernel's
  interface counters with the source named, so no number is invented.

## What each screen now shows

Every screen is fed by the phone, not by sample data. If the phone cannot answer,
the screen prints a dash (`—`) — never a made-up number.

| Screen | What you see | Where it comes from |
| --- | --- | --- |
| Home | battery %, signal, operator, SIM slot, month data used, Wi-Fi month traffic, RAM | one call to the helper (`get_all`) |
| Status / Usage | today / week / month totals for mobile and Wi-Fi, plus live up/down speed | vnStat, with interface counters for the live speed |
| Cellular | operator, state, signal bars, every radio band, and the band selector | ModemManager + the helper's band calls |
| Wi-Fi | SSID, channel, signal, encryption, DHCP address, connected stations, nearby networks | the system's own Wi-Fi library (`iwinfo`) |
| Battery | %, current, voltage, temperature, health, cycles, charge limit and shutdown policy | the phone's fuel gauge + the helper's policy calls |
| Storage | free/used space per mount, RAM, swap (zram) | `df` and the system's memory figures |
| System | hostname, model, firmware version, uptime, load, memory, interfaces | the system's own board/info calls |
| Thermal | CPU temperature, battery temperature, every readable CPU sensor | the phone's thermal zones |

Charts only draw what was measured: they fill up as samples arrive, and they say
"collecting samples…" until there are enough points. The rolling window is 60
samples (about 84 seconds at the 1.4 s poll) and it stops there.

Demo data now lives in one clearly named file that is dropped from the built
screen, and while it is in use an amber banner says so.

## 2026-12-23 — the design pass from the phone screenshots (1.3.16-r1)

Seven screenshots came off the phone. Five were the dashboard; what they showed
and what changed:

| What you saw | What it was | Now |
| --- | --- | --- |
| Four dots sitting on the battery ring in the side rail, plus a black dot above the clock | the signal dots were drawn on the ring radius, so they read as page dots; the top dot was a fixed near-black circle that read as a camera hole | the dots sit inside the ring; the top dot is a link light — green registered/connected, amber otherwise, grey with the radios off |
| Two dots floating inside the Mobile Data ring | a zero-length ring segment with a round cap still paints a dot | a ring segment is drawn only when there is something to show |
| Wi-Fi card badge reading "NOHT", with a water-drop icon | "NOHT" is the driver's raw token for "no 802.11n"; the drop was a stand-in | the badge reads the standard and width ("802.11g", "802.11ac · 80 MHz") and the card uses a Wi-Fi icon |
| A large empty box on the Wi-Fi card | the monthly bar was 0 % tall because there is no month counter yet | a dashed tile that says "no month traffic yet" |
| "0 / 30 GB" with "—" for both arrows | the month total had no data behind it | the card says "vnstat has no month total yet — nothing counted this month" |
| The Link card showing two white dashes under the title | the card printed a huge em dash because an access-point interface has no link rate or signal of its own | the headline is the standard and channel width, and the line under it says iwinfo reports no link rate for a Master interface |

Deliberately not changed: the DHCP-leases page (the underlined "Reserve IP"
button, the "-" IAID/DUID rows) is the stock LuCI page drawn by the shadcn
theme, not this app. It needs a theme-side fix, not a dashboard change.

Also fixed quietly: a link under 1000 kbit/s was printed as "Mbps", so a
540 kbit/s link showed "540 Mbps"; and the rail's Wi-Fi strength now comes from
one function (`lib/wifiMetrics.js`) so the rail and the charts cannot disagree.

Every fix above was rendered in the dev shell and screenshotted, including the
empty-month and access-point cases. Nothing is claimed for the phone: 1.3.16-r1
is built, gated and published, and still needs one look on the device.

If the phone still shows the old card titles ("Wi-Fi Signal", "Link Speed")
after installing 1.3.16-r1, the browser is serving its cached copy of the old
screen — hard-refresh before re-reading anything.

## 2026-12-24 — the Wi-Fi page lists clients by name (1.3.17-r1)

The Wi-Fi page only knew what the radio knew: a MAC address, a signal and a rate.
The stock LuCI DHCP page knew the rest (hostname, address, lease time) but drew it
on a page of its own, with an underlined "Reserve IP" button and two columns of
dashes for IPv6.

The client list now lives on the Wi-Fi page, one row per device:

| Before | Now |
| --- | --- |
| `A4:50:46:11:22:33` • -48 dBm • idle 20s • thr 288 Mbps | `devhamid` / `192.168.1.138 • A4:50:46:11:22:33` / -48 dBm • 288 Mbps / lease 59m left • idle 20s |
| nothing — a client without an iwinfo entry did not exist | the lease is still listed, marked "not associated" (a sleeping phone keeps its address) |
| nothing — a client without a lease was a bare MAC | the MAC is the fallback label, so the row is never blank |

Where the data comes from: the backend parses `/tmp/dhcp.leases` (dnsmasq's own
file) and ships it inside `get_all().wifi.leases`, so no new ubus object, no new
ACL grant and no second RPC per poll; `lib/wifiClients.js` joins it with the
iwinfo assoclist on the MAC. `*` — dnsmasq's "this client has no name" — becomes
null. `expires` is an absolute epoch second, so the countdown is real; `0` is a
permanent lease and prints as "lease without expiry".

Deliberately not ported: the "Reserve IP" button. It writes a `dhcp` host
section, which is a config change and needs its own confirmation gate — the card
stays read-only until that exists. The IAID/DUID columns are gone: with no IPv6
leases they were rows of dashes.

Also in this build: the Wi-Fi chart sample is taken after the assoclist refresh
(it used to read the previous poll and show "collecting samples" for a whole
window); the chart falls back to the negotiated PHY rate when the driver omits
expected throughput and no longer blanks when the vendor driver leaves the
AUTHORIZED flag unset — and it says which rate it used.

Verified: dev shell render (3 rows: named phone, unnamed phone, wired lease) and
the gate suite — `check-page-acl.py`, `check-vendored.py`, both page simulators,
`test-wifi-chart-metrics.mjs` (5 cases), `test-wifi-labels.mjs`,
`test-clients.mjs`. Not verified on the phone.

## 2026-12-24 — Messages shortcut and month cards that match Status (1.3.18-r1)

- The right rail now has **Messages** between Wi-Fi and Battery. It opens the
  existing `luci-app-sms-manager` page (`admin/modem/luci-app-sms-manager`) with
  the MynaUI `chat-messages` glyph; it is an `<a>` because that page is a LuCI
  view, not a React tab, and the URL goes through `L.url()` when LuCI provides it.
- The Home **Mobile Data (month)** and **Wi-Fi (month)** cards use
  `usage.month.*` first and fall back to the same `usage.cellular` / `usage.wifi`
  totals the Status page prints. The quota ring derives its used share from those
  bytes when vnstat has no month bucket, and the chip says **since boot** when
  the source is `/proc/net/dev` rather than pretending it is a month.
- The Wi-Fi rail arcs now use the same average client RSSI as the charts (AP
  mode) instead of the Master interface's empty `signal`; the status icon gets
  the theme's `dark` flag so its arcs and dots stay visible in dark mode.
- Backend: when vnstat has daily buckets but no `months` entry, the current month
  is summed from the newest year/month in `traffic.days`; a real `months` entry
  still wins.

Verified locally: frontend build, chart/client/label tests, ACL, vendor, both
page simulators and the persistence gate. Not verified on the phone.

## 2026-12-24 — both SIM slots on screen, one signal (1.3.19-r1)

The home cellular card showed one signal, so a dual-SIM phone looked single-SIM.
The modem, however, activates one UIM session at a time — that is exactly what the
SIM switch does — so only the primary slot is registered on a network.

| Where | What it shows now |
| --- | --- |
| Home, Cellular card | one tile per slot: `SIM 1 · Telkomsel · −89 dBm` with the bars, `SIM 2 · standby · no signal · —` |
| Cellular page | a SIM slots card: card present/absent, USIM ready, operator, RSRP, SNR per slot, plus a one-line note explaining why the standby slot has no numbers |

The standby slot deliberately gets no signal. Copying the active slot's bars (or
printing zeros) would claim a measurement the radio cannot produce: the second
SIM holds a card but is not registered. Its tile says so in words instead.

The slot list comes from the same `qmicli --uim-get-card-status` sample the SIM
switch already relies on, exposed as `cellular.sims` (`slot`, `card_state`,
`present`, `usim_ready`, `active`, `state`). If qmicli has never answered, the card
says the inventory is unknown rather than inventing two slots.

Verified: dev shell renders of both cards and the gate suite (ACL, vendor, both
page simulators, `test-sims.mjs` (new), `test-clients.mjs`, chart metrics, labels).
Not verified on the phone.

## Next steps, in order

1. ~~Wire the Dashboard, Wi-Fi, Usage, Storage, System and Thermal screens to the
   real calls~~ — done in the code (see above); still needs one look on the phone.
2. Test the charge-limit controls on the hardware while watching current and
   temperature — this is the part that can affect the phone, so it needs the owner
   present and an explicit go-ahead.
3. Run the built helper on the phone once and compare its answers with the shell
   reads above.
4. Add the CI job that builds the `.ipk` and `.apk` and publishes them here.
5. Install from the feed on a fresh image, remove the ROM's own copies of the old
   modem/radio pages, and check that only one menu row appears.

## Safety notes

- The helper's readings come from a real phone, but the built program has not been
  run on the device yet.
- Charge limiting is off by default; low-battery shutdown is on at 3% by default.
- SIM switching and airplane mode both require an explicit confirmation string,
  and both undo what they changed if the phone refuses.
- Do not use this package as a replacement for the working modem page until step
  4 is done and the build is installed from the feed.
