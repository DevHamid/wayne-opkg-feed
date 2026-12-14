# Merged app: `luci-app-wayne-modemmanager` (t_c18e9585)

Scope: **DevHamid/wayne-opkg-feed**. Folds the two separate Wayne UI packages/pages
into one app — one `.ipk`/`.apk`, one menu entry, one ACL object.

Radio *behaviour* is not changed here. The radio page is shipped byte-identical
from the `debug-wayne-openwrt` board (source commit `7f91c42`), pinned in
`packages/luci-app-wayne-modemmanager/vendor-provenance.json`.

## 1. Final shape

One package installs three views behind one sidebar entry, rendered by LuCI as
one page with an in-page tab bar (`alias` parent + tab children, the same pattern
`luci-mod-network` uses):

| Tab | View resource | Source | Owner |
| --- | --- | --- | --- |
| Dashboard (landing) | `wayne/dashboard` | React + Tailwind bundle `wayne-dash/app.js` | this board (`redesign-ui`) |
| Modem & bearer | `wayne/modem` | former `luci-app-wayne-modem` page, moved verbatim (3 path edits) | this card |
| Radio | `wayne/radio` | `wayne-openwrt` `overlay-openwrt/.../view/wayne-modem/radio.js` @ `7f91c42`, byte-identical | `debug-wayne-openwrt` board |

Menu nodes:

| Node | Action |
| --- | --- |
| `admin/modem/wayne` | `alias` → `admin/modem/wayne/dashboard` (the single sidebar row) |
| `admin/modem/wayne/dashboard` | view `wayne/dashboard` |
| `admin/modem/wayne/modem` | view `wayne/modem` |
| `admin/modem/wayne/radio` | view `wayne/radio` |

ACL: one file, one object — `luci-app-wayne-modemmanager`. It is the union of the
former `luci-app-wayne-modem` grants, the former `luci-app-wayne-radio` grants
and the `wayne.telemetry` grants the React bundle needs.

Deleted from the feed: `packages/luci-app-wayne-modem/`, the built
`apk/25.12/noarch/luci-app-wayne-modem-1.0.0-r1.apk` (and its `upstream.json`
entry + regenerated signed `packages.adb`), and the now-dead
`.github/workflows/build-wayne-modem.yml` + `make-wayne-modem-apk.py` (the merged
package carries an `aarch64` ELF, so a noarch repack of an `.ipk` is no longer a
valid lane — its CI lane is t_548d7d25).

## 2. Parity check — what the old pages could do, and where it is now

Nothing was dropped: the consolidated modem page and the radio page are shipped
as views of the merged package, so every capability below still exists, now as a
tab of the one app.

### 2.1 Former `luci-app-wayne-modem` page (`wayne-modem/modem.js`)

| Capability | After merge |
| --- | --- |
| 10 s telemetry poll; traffic + signal history charts (300 s window, gap-aware, tooltip, arrow-key inspect) | same code, tab **Modem & bearer** |
| Pause motion / `prefers-reduced-motion` | same |
| Per-source `safe()` degradation; absent-modem banner; stale-telemetry banner | same |
| LTE radio conditions (operator, RSRP/RSRQ/RSSI/SNR, band, PCI, EARFCN, global cell ID, data SIM, cache age, CA detail) | same |
| Quick actions: mobile data, Wi-Fi, airplane, Bluetooth, back/front flashlight — each with its own confirmation prompt, capability + freshness gating, read-only mode | same |
| Restart / power-off with confirmation and reconnect wait | same |
| Battery card (charge %, temperature, state, meter), CPU usage/temperature, online cores, uptime, memory + storage meters | same |
| Wi-Fi access-point list | same |
| Charge-limit policy (state, enable, 50–100 % limit, hysteresis 5, confirmation) | same |
| APN save (`wayne-modem.main.apn`, validation, confirmation) | same |
| ModemManager identity table (state, registration, operator, firmware, IMEI, data interface, APN, IPv4/v6, DNS, IP type) | same |
| Bearer/session counters (RX, TX, duration) and notices | same |
| Cell & RF table (state/operator, access tech, network-mode policy read-only, RF band/channel, cell ID dec/hex, PCI/TAC/EARFCN, signal quality, RSRP/RSRQ, provisioning slot, CA, per-SIM-slot applications) with cache-freshness gating | same |
| Services tab: AdGuard Home status, confirmed start, link to port 3000 | same |
| Tabs + `#hash` routing (`#overview`, `#connection`, `#cellrf`, `#services`) | same (hash routing still works inside the tab) |
| In-page links to Radio, SMS Manager, Wi-Fi | same; the Radio link now targets `admin/modem/wayne/radio` |
| Read-only enforcement via `session.access`; manual Refresh | same |

### 2.2 Former Wayne Radio page (`wayne-modem/radio.js`)

| Capability | After merge |
| --- | --- |
| Radio cache readout (sample time, cache age, state/operator, access tech, network-mode policy, allowed band mask, RF band/channel, derived DL/UL frequency, cell ID dec/hex, PCI/TAC/EARFCN, signal quality, RSRP/RSRQ, RSSI/SNR, provisioning slot, CA, per-slot USIM state) | same, tab **Radio** |
| Serving + neighbour LTE measurement table | same |
| Stale-cache banner; stale disables band/mode/SIM while arming stays available | same |
| Arm / disarm radio writes (armed gate) | same |
| Band / frequency-range selection (multi-select, select-all, previous policy) | same |
| Network-mode lock / preference | same |
| Dual-SIM switch with its own confirmation | same |
| Persistence: boot re-apply on/off, saved-policy readout, clear saved policy | same |
| Capability gating (`sim_switch`, `bands`, `modes`, `lte_only`, `channel_lock_reason`) and `state_settable` explanation | same |
| 10 s poll | same |

## 3. Deliberate changes (not regressions)

These are the only differences a user or the ROM can notice:

1. **Menu paths.** `admin/modem/wayne-modem` → `admin/modem/wayne/modem`;
   `admin/modem/wayne-radio` → `admin/modem/wayne/radio`; the single sidebar row is
   `admin/modem/wayne` (title *Wayne Modem Manager*), landing on
   `admin/modem/wayne/dashboard`.
2. **ACL object rename.** `luci-app-wayne-modem` + `luci-app-wayne-radio` →
   `luci-app-wayne-modemmanager`. Nothing outside the package referenced those
   objects except the ROM overlay files that the ship card removes.
3. **Package name.** `luci-app-wayne-modem` → `luci-app-wayne-modemmanager`
   (version `1.2.0`). An image that installed the old package must drop it.
4. **View paths.** `view/wayne-modem/*` → `view/wayne/*` (the ROM overlay keeps the
   old directory until the ship card removes it).
5. **One new uci read grant:** `system` (the radio page already tried to read the
   hostname for its title; the merged ACL now allows that read).

## 4. Still owned elsewhere (must be green before this app ships)

- t_063a54ef — React Dashboard/Wi-Fi/Usage/Storage/System/Thermal pages still render
  sample series; they must be wired to `wayne.telemetry` before the Dashboard tab can
  be called finished. This is why the legacy tabs are shipped rather than retired.
- t_3e1250d8 — Rust backend placeholders (`get_usage`, `switch_sim`, `set_airplane`)
  and the device-verified sysfs paths.
- t_254deb10 — publish the `.ipk`/`.apk`, and in `wayne-openwrt`: remove the overlay
  copies (`view/wayne-modem/{radio,status,connection,adguardhome}.js`,
  `menu.d/luci-app-wayne-modem.json`, `menu.d/luci-app-wayne-radio.json`,
  `menu.d/wayne-modem-section.json`, and the two `rpcd/acl.d/luci-app-wayne-{modem,radio}.json`
  copies), then repoint the landing redirect and add
  `'/usr/share/luci/menu.d/luci-app-wayne-modemmanager.json': { 'admin/modem/wayne': { title: stem('Modem Manager') } }`
  to `wayne-menu-title.uc` (it keys on menu file name + node path, so the new file
  otherwise loses the hostname-based title).

## 5. Gates

```sh
python3 check-page-acl.py .        # one package, one menu entry, one ACL, every RPC granted
python3 tools/check-vendored.py .  # vendored radio view + moved assets still match their pins
node --check packages/luci-app-wayne-modemmanager/files/www/luci-static/resources/view/wayne/{dashboard,modem,radio}.js
node tools/page-sim.js             # legacy modem page renders with full, absent and stale payloads
node tools/page-sim-radio.js       # radio page renders; arm/gating rules held
```

### 5.1 Negative controls (the gates actually fail)

Run on a copy of the package, one mutation at a time:

| Mutation | Result |
| --- | --- |
| drop `wayne.telemetry.set_allowed_bands` from ACL `write` | `ubus wayne.telemetry.set_allowed_bands is called by a page but ACL write… does not grant it` → exit 1 |
| point `admin/modem/wayne/radio` at a view the package does not ship | `view wayne/radio-missing is not shipped by the package` → exit 1 |
| recreate `packages/luci-app-wayne-modem/` | `still exists; the merge must delete it` → exit 1 |
| append a line to the vendored `radio.js` | sha256 mismatch against `vendor-provenance.json` → exit 1 |

### 5.2 CI (observed)

Commit `3d77a37` on `master`, both workflows green:

- *Check the Wayne UI package (offline gates)* — run `49260893650`, success, 22 s
- *Verify self-hosted 25.12 APK feed* — run `49260893686`, success, 8 s

Nothing has been built into an installable `.ipk`/`.apk` or installed on the phone yet;
that is t_548d7d25 (publish) and t_254deb10 (ship in the ROM).
