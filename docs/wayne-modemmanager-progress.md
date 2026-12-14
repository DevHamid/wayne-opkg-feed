# Wayne Modem Manager — progress (plain language)

_Last updated: 2026-12-14_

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
| Built into an installable `.ipk` / `.apk` by CI | **Not yet** |
| Installed and tested on the phone | **Not yet** |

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
