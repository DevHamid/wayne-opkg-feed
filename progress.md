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
