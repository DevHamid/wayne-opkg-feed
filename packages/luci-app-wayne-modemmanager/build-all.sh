#!/usr/bin/env bash
# #### Explanation: run on your PC or CI before the OpenWrt SDK build.
set -euo pipefail
cd "$(dirname "$0")"
(cd frontend-web && npm install && npm run build)
mkdir -p files/www/luci-static/resources/wayne-dash files/usr/libexec/rpcd
cp frontend-web/dist/app.js files/www/luci-static/resources/wayne-dash/
rustup target add aarch64-unknown-linux-musl
(cd backend-rust && cargo build --release --target aarch64-unknown-linux-musl)
cp backend-rust/target/aarch64-unknown-linux-musl/release/wayne-telemetry files/usr/libexec/rpcd/wayne.telemetry
echo "Done. Copy this folder into <SDK>/package/ and run: make package/luci-app-wayne-modemmanager/compile"
