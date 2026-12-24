# Progress

## 2026-12-22 — APN editor implementation

The Wayne dashboard's Cellular tab previously showed the current APN read-only. The retired `wayne/modem.js` form wrote `wayne-modem.main.apn`, which is not the active WAN setting. Implemented a replacement editor in `luci-app-wayne-modemmanager` 1.3.12-r1:

- The UI calls confirmation-gated `wayne.telemetry.set_apn`.
- The backend validates the APN, writes and commits `network.wwan.apn` and `wayne_dash.global.apn`, then reads both values back.
- The RPC is authorized only in the write ACL; the checker knows it is a state-changing RPC.
- The frontend production build passed (`vite build`, 41 modules, 295.55 kB bundle).
- The static ACL gate passed: 20 declared ubus methods, correct read/write helper separation.
- Full Rust cross-compilation and package publication are pending GitHub Actions; local environment does not have Cargo/Rust installed.
- The first CI attempt built the frontend/Rust payload and 24.10 IPK, but 25.12 APK packaging failed before build: pinned Alpine `apk-tools-static-3.0.12-r0.apk` returned HTTP 404. Directly downloaded and SHA-256 verified `apk-tools-static-3.0.14-r0.apk` (`12b5f2bb235dd75c8589e957437b2939ae54315236fa7f03a908a5ce2cb95bcd`); workflow pin updated for retry.
- No device APN was changed in this work; hardware/runtime validation remains pending.

Next: rerun the feed workflow, verify both package artifacts and installation on a confirmed Wayne image before claiming end-to-end APN validation.

## 2026-12-23 — design fixes from the phone screenshots (1.3.16-r1)

Seven screenshots off the phone; five were the dashboard. Fixed: signal dots were drawn on the battery ring (they read as page dots) and the rail's top dot was an unlabelled black circle (read as a camera hole); two stray dots sat inside the Mobile Data donut (a zero-length round-capped arc paints a dot); the Wi-Fi card badge printed the raw driver token `NOHT` with a water-drop icon and an empty 0 %-tall box; an empty month read "0 / 30 GB" with "—" arrows; and the Link card headlined a giant em dash because an access-point interface has no link rate of its own.

The DHCP-leases page with the underlined "Reserve IP" button is the stock LuCI page under the shadcn theme, not this app — it needs a theme-side fix and was left alone.

Also corrected: a link under 1000 kbit/s was labelled Mbps (540 kbit/s printed "540 Mbps").

Every fix was rendered and screenshotted in the dev shell, including the empty-month and access-point cases. Gates green locally: `check-page-acl.py` (19 methods), `check-vendored.py`, both page simulators, and the new `tools/test-wifi-labels.mjs`. 1.3.16-r1 is pushed; publication and one look on the device are the remaining steps.

## 2026-12-24 — Wi-Fi page now shows clients by name (1.3.17-r1)

The Wi-Fi page listed a client as a MAC address and a signal. It now joins the iwinfo assoclist with dnsmasq's lease table (parsed in the backend from `/tmp/dhcp.leases`, shipped inside `get_all().wifi.leases`) and shows one row per device: name, address, MAC, signal, expected throughput, idle time and the real lease countdown. A lease whose station is asleep is still listed, marked "not associated"; a client without a name shows its address instead of dnsmasq's `*`.

The stock page's "Reserve IP" button is not ported — it writes a dhcp host section, which is a config change and needs its own confirmation gate. The IAID/DUID columns were dropped; with no IPv6 leases they printed rows of dashes.

Also in this build: the Wi-Fi chart no longer samples the previous poll's assoclist (that is why cards sat on "collecting samples"), falls back to the negotiated PHY rate when the driver omits expected throughput, survives the vendor driver's missing AUTHORIZED flag, and reports which rate it used.

Verified in the dev shell (named phone, unnamed phone, wired lease) and locally: ACL gate, vendor gate, both page simulators, `test-wifi-chart-metrics.mjs` (5 cases), `test-wifi-labels.mjs`, `test-clients.mjs`. 1.3.17-r1 is pushed for the CI build; nothing is claimed for the phone yet.

## 2026-12-24 — Messages shortcut and month cards (1.3.18-r1)

- Added a **Messages** shortcut between Wi-Fi and Battery on the right rail. It opens `luci-app-sms-manager` at `admin/modem/luci-app-sms-manager` using the MynaUI `chat-messages` glyph; it is a real LuCI link, so it uses `L.url()` when available.
- Home's **Mobile Data (month)** and **Wi-Fi (month)** cards now fall back to the same `usage.cellular` / `usage.wifi` totals the Status page prints when vnstat has no `month` bucket. The quota ring derives its used share from those bytes, and the chip says **since boot** when the source is `/proc/net/dev`.
- The Wi-Fi rail arcs now use the average associated-client RSSI in AP mode, and the status icon receives the theme's dark flag so its arcs and dots remain visible in dark mode.
- Backend: when vnstat has days but no months entry, the newest day-bucket month is summed instead of returning a null month.

Local gates: frontend build, `test-wifi-chart-metrics.mjs`, `test-clients.mjs`, `test-wifi-labels.mjs`, ACL, vendor, both page simulators, persistence toggle. Device verification still pending.

## 2026-12-24 — both SIM slots shown, one signal (1.3.19-r1)

The home cellular card now lists every SIM slot instead of one: the active slot with its operator, bars and dBm, and the standby slot with its card state and "no signal". The Cellular page has a SIM slots card with card present/USIM ready, operator, RSRP and SNR per slot.

The standby slot gets no numbers on purpose. This modem activates one UIM session at a time — that is what the SIM switch moves — so only the primary slot is registered on a network; printing bars for the other slot would claim a measurement the radio cannot make. The tile says so in words.

Verified in the dev shell (two tiles on Home, SIM slots card on Cellular) and locally with a new `test-sims.mjs` gate plus the existing ones. 1.3.19-r1 also carries the vnstat month fallback and the Messages shortcut from the previous commit, which had no build of their own. Not verified on the phone.
