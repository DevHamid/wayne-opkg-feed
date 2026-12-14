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
| Real data on the phone's Dashboard/Wi-Fi/Usage/Storage/System/Thermal screens | **Not yet** — those pages still show sample numbers |
| Real paths from the phone's kernel wired in | **In progress** |
| Built into an installable `.ipk` / `.apk` by CI | **Not yet** |
| Installed and tested on the phone | **Not yet** |

So: the merge is finished in the repo and it still builds. Nothing has run on
the phone, and the feed does not carry the package yet.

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

## Next steps, in order

1. Read the real kernel files on the phone (battery, USB, LEDs, thermal, modem)
   and replace every placeholder path in the Rust helper.
2. Try the charge-limit controls on the hardware while watching current and
   temperature — this is the part that can affect the phone, so it gets tested
   with the owner present.
3. Finish the still-missing calls: usage (vnstat), SIM switch, airplane mode.
4. Wire the Dashboard, Wi-Fi, Usage, Storage, System and Thermal screens to real
   data, so the sample numbers disappear.
5. Add the CI job that builds the `.ipk` and `.apk` and publishes them here.
6. Install from the feed on a fresh image, remove the ROM's own copies of the old
   modem/radio pages, and check that only one menu row appears.

## Safety notes

- Nothing in this app has run on a device yet.
- Charge limiting is off by default; low-battery shutdown is on at 3% by default.
- Do not use this package as a replacement for the working modem page until step
  5 is done and the build is installed from the feed.
