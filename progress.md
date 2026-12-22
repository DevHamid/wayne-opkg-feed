# Progress

## 2026-12-22 — APN editor implementation

The Wayne dashboard's Cellular tab previously showed the current APN read-only. The retired `wayne/modem.js` form wrote `wayne-modem.main.apn`, which is not the active WAN setting. Implemented a replacement editor in `luci-app-wayne-modemmanager` 1.3.12-r1:

- The UI calls confirmation-gated `wayne.telemetry.set_apn`.
- The backend validates the APN, writes and commits `network.wwan.apn` and `wayne_dash.global.apn`, then reads both values back.
- The RPC is authorized only in the write ACL; the checker knows it is a state-changing RPC.
- The frontend production build passed (`vite build`, 41 modules, 295.55 kB bundle).
- The static ACL gate passed: 20 declared ubus methods, correct read/write helper separation.
- Full Rust cross-compilation and package publication are pending GitHub Actions; local environment does not have Cargo/Rust installed.
- No device APN was changed in this work; hardware/runtime validation remains pending.

Next: push the feed change, run the existing app build workflow, verify package artifact and install on a confirmed Wayne image before claiming end-to-end APN validation.
