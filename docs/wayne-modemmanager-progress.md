# Wayne Modem Manager — progress (plain language)

_Last updated: 2026-12-14_

This is the everyday-language version of where the new merged app stands.
Technical detail lives in
[`packages/luci-app-wayne-modemmanager/README.md`](../packages/luci-app-wayne-modemmanager/README.md).

## What this app is

One LuCI app that replaces the separate **Wayne Modem** and **Wayne Radio**
pages: a phone-shaped dashboard for battery, cellular, Wi-Fi, storage, thermal,
system and usage. The screen is React + Tailwind; the small helper program that
reads the phone's kernel files and talks to ModemManager is written in Rust.

## Where it stands today

| Step | Status |
| --- | --- |
| Source vendored into this repo (`packages/luci-app-wayne-modemmanager/`) | **Done** |
| `./build-all.sh` builds the screen and the Rust helper, exit code 0 | **Done** (clean clone, this machine) |
| Real data on the phone's screen | **Not yet** — several pages still show sample numbers |
| Real paths from the phone's kernel wired in | **Not yet** |
| Built into an installable `.ipk` / `.apk` by CI | **Not yet** |

So: the app *builds*. It has not been *run* on the phone, and it is not in the
feed yet.

## What was fixed to get the build green

- `build-all.sh` was shipped without the executable bit — `./build-all.sh` failed
  with "Permission denied". It is now committed as executable.
- Lock files for both halves (`package-lock.json`, `Cargo.lock`) were added, so
  the same versions come out on any machine, including CI.
- Nothing else was needed: the Rust cross-compile to the phone's ARM chip works
  with the compiler's own linker (`rust-lld`), no extra ARM/musl toolchain
  install required.

## What the two build outputs look like

- Screen bundle: one JavaScript file, about 263 kB (70 kB compressed), self-contained.
- Helper program: `wayne.telemetry`, a 454 kB static ARM aarch64 binary, stripped.

## Next steps, in order

1. Read the real kernel files on the phone (battery, USB, LEDs, thermal, modem)
   and replace every placeholder path in the Rust helper.
2. Try the charge-limit controls on the hardware while watching current and
   temperature — this is the part that can affect the phone, so it gets tested
   with the owner present.
3. Implement the still-missing calls: usage (vnstat), SIM switch, airplane mode.
4. Wire Usage, Wi-Fi, Storage, System and Thermal pages to real data.
5. Add the CI job that builds the `.ipk` and `.apk` and publishes them here.
6. Only then fold the old `wayne-modem` / `wayne-radio` pages into this one app.

## Safety notes

- Nothing in this app has run on a device yet.
- Charge limiting is off by default; low-battery shutdown is on at 3% by default.
- Do not use this package as a replacement for the working modem page until step 5
  is done and the build is installed from the feed.
