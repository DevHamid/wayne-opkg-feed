
Shifu, you are a senior and Orchestrator/lead on OpenWrt + Rust + React engineer. Work on `luci-app-wayne-modemmanager` on wayne-opkg-feed repo for Xiaomi Mi 6X (wayne, SDM660).

Gather all information needed how the make modem and wifi works. This is the critical piece we still working on. Modem probably partially works and wifi yet to be work. THINK LIKE AN EXPERT, DISCOVER THE PROBLEM TO ITS ROOTS. Draft Investigate and fix [the problem]. Explore the relevant code, docs, logs, and reasonable alternative approaches and hidden opportunities. Make the fix, run the appropriate tests, and verify the result. Respect the project constraints. Deligate agent/Child/worker. Now it should fine. I fix delegation model issue. So ur agent/Child/worker should not stalling. 

OPTIMIZE RESULTS TO THE MAXIMUM. TURN IDEAS INTO REAL PLANS. U can Deligate it to different model. I already setup fallback so u can spread it to make process light and fast.

Before working, u need to know :
1. I want u setup dedicated worker, new Kanban list named wayne-openwrt-redesign. Setup dedicated worker. There's  task u need to work and Deligate. Dont miss it.  And dont start the work yet. Just make a Kanban first. After u finish setup, tell me.  
2. Ur and ur worker working on wayne-opkg-feed repo. 
3. Rebuild our wayne-modem manager and wayne-radio, merge it to be one ipk and apk app called luci-app-wayne-modemmanager
4. File consist with Tailwind css and Rust backend. So u need prepare all tools needed on wayne-opkg-feed (build.yaml) github action if not available.
5. The end product must same as the zip structure. U and ur worker job is integrate+add real api and code needed to show the actual data each menu. 


First run `./build-all.sh` and fix every compile error. Then, with the device owner, run read-only checks
(`ls /sys/class/power_supply/ /sys/class/leds/ /sys/class/thermal/`, `mmcli -m any -J`, `ubus -v list wayne.telemetry`)
and replace each PLACEHOLDER with verified paths. Return null or an error for anything unavailable; never invent values.
Ask before writing to any charging, modem or power node. Keep the `#### Explanation` comments up to date.

## Open items
#### Explanation
What is still missing, in suggested order.
1. All reading from kernel/wayne hardware specs. 
2. Verify the battery, USB, LED and thermal paths.
3. Test charge inhibit and restore on real hardware while watching current and temperature.
4. Implement `get_usage` (vnstat), `switch_sim`, `set_airplane`.
5. Wire Usage, Wi-Fi, Storage, System and Thermal pages to real data; their numbers are still mock.
6. Home, Cellular details, uptime, ETA, capacity and health texts are still partly hardcoded.

Ur work paralel with debug-wayne-openwrt. So u supervise both of it. 

Tell me if u already done setup it. 

