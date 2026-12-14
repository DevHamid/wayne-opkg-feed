# t_3e1250d8 — backend device verification (wayne.telemetry)

Read-only captures taken on the real device, through the owner's PC
(`100.86.22.114` → `root@192.168.1.1`), 2026-12-14.
Device: ImmortalWrt 25.12.1, kernel `4.19.325-LKGeek-devhamid-remastered`, aarch64.

Every constant in `backend-rust/src/main.rs` maps to one of the captures below.
Nothing here was written to the phone: the only writes performed in this task are
none — the charge/SIM/airplane paths are implemented but were not exercised.

## 1. Power supplies

```
== POWER_SUPPLY ==
battery  bms  dc  main  parallel  pc_port  usb
--- /sys/class/power_supply/battery
capacity charge_control_limit charge_control_limit_max charge_counter charge_done
charge_full charge_full_design charge_type charger_temp charger_temp_max
charging_enabled constant_charge_current_max current_now current_qnovo cycle_count
device die_health dp_dm force_recharge health input_current_limited input_suspend
parallel_disable power present rerun_aicl set_ship_mode status step_charging_enabled
subsystem sw_jeita_enabled technology temp time_to_full_now type uevent voltage_max
voltage_now voltage_qnovo
--- /sys/class/power_supply/usb
boost_current charger_status ctm_current_max current_max device hw_current_max
input_current_now input_current_settled min_icl online pd_active pd_allowed
pd_current_max pd_voltage_max pd_voltage_min pe_start power pr_swap present real_type
rerun_apsd sdp_current_max subsystem type typec_cc_orientation typec_mode
typec_power_role typec_src_rp uevent voltage_max voltage_max_design voltage_now
--- /sys/class/power_supply/main
constant_charge_current_max current_max fcc_delta fcc_stepper_enable
input_current_settled input_voltage_settled power subsystem type uevent voltage_max
--- /sys/class/power_supply/parallel
charge_type charging_enabled connector_type constant_charge_current_max current_max
input_current_limited input_suspend model_name parallel_mode power status subsystem
type uevent voltage_max
```

Battery values at capture time (USB plugged into the owner's PC):

```
capacity=88            status=Charging        current_now=-20019
voltage_now=4093495    temp=395               cycle_count=2
charge_counter=2202028 constant_charge_current_max=3000000
charging_enabled=1     charge_type=Fast       health=Good
present=1              technology=Li-poly     time_to_full_now=0
charger_temp=495       input_suspend=0        charge_done=0

usb/present=1   usb/online=0   usb/current_max=750000   usb/voltage_now=4863281
usb/real_type=USB   usb/input_current_now=227783
dc/online=0     pc_port/online=1
```

**`usb/online` is 0 while charging on this device.** The old daemon treated
`usb/online == 0` as "unplugged" and would have powered the phone off while it was
plugged in. `usb/present` is the signal the audited `wayne.charge` uses, and it
reads `1` here.

## 2. Charge restriction ABI (`/sys/class/qcom-battery`)

```
== QCOM-BATTERY ==
fcc_stepping_in_progress  parallel_pct  restrict_chg  restrict_cur  version
restrict_chg=1  restrict_cur=0
main_fcc=0  parallel_input_suspend=1  battery_input_suspend=0
```

That is the exact "inhibited" invariant the audited ucode controller checks
(`restrict_chg=1`, `restrict_cur=0`, `main/constant_charge_current_max=0`,
`parallel/input_suspend=1`, `battery/input_suspend=0`). `ubus call wayne.charge
status` reports `{"ok":true,"supported":true,"enabled":true,"limit":90,...}` —
i.e. **luci-app-wayne-charge already owns this restriction on the running image**.
`backend-rust` therefore refuses to vote while `/usr/lib/wayne/charge.uc` exists;
it only reads and reports. Writing 0 to `battery/constant_charge_current_max`
(the old code) is not the mechanism this charger honours and is gone.

## 3. Thermal — zone numbers are meaningless, names are not

```
zone thermal_zone0  type=pm660-tz          temp=41284
zone thermal_zone1  type=pm660l-tz         temp=37000
zone thermal_zone4  type=quiet-therm-adc   temp=39976
zone thermal_zone5  type=mpm-usr           temp=44900
zone thermal_zone6  type=cpuss-0-usr       temp=44900
zone thermal_zone8  type=cpu-1-0-usr       temp=44300
zone thermal_zone10 type=cpu-1-2-usr       temp=44600
zone thermal_zone12 type=cpuss-2-usr       temp=44900
zone thermal_zone13 type=gpu-usr           temp=44600
zone thermal_zone21 type=cpuss-0-step      temp=44900
zone thermal_zone28 type=backlight_therm   temp=-40000
zone thermal_zone29 type=battery           temp=39500
zone thermal_zone30 type=bms               temp=39500
```

`thermal_zone0` is the **PMIC**, not the CPU. CPU temperature is selected by
`type` (`cpu*`/`cpuss*`, optional `-usr`) and reported as the peak; junk readings
outside -20…150 °C (e.g. `backlight_therm=-40000`) are skipped. Battery
temperature comes from the `battery` zone.

## 4. LEDs

```
== LEDS ==
flashlight lcd-backlight led:flash_0 led:flash_1 led:flash_2 led:switch_0
led:switch_1 led:torch_0 led:torch_1 led:torch_2 mmc0:: mmc1:: red torch-light0
torch-light0_1 torch-light1

led:torch_0  max=1000 bright=100  (pm660l leds@d300 — rear camera flash channel)
led:torch_1  max=1000 bright=100  (pm660l leds@d300 — rear camera flash channel)
led:torch_2  max=150  bright=90   (pm660l leds@d300 — front torch current)
led:switch_0 max=255  bright=0    (rear flash gate)
led:switch_1 max=255  bright=0    (front torch gate)
flashlight   max=255  bright=0    (rear torch)
red          max=255  bright=0
```

The old mapping (`front = led:torch_1`, `back = led:torch_0`) was wrong: those are
the two rear flash channels. Verified production usage in
`/usr/lib/wayne/dashboard.uc`: `FLASH = /sys/class/leds/flashlight` (rear) and
`FRONT = /sys/class/leds/led:torch_2` with `FRONT_SWITCH = /sys/class/leds/led:switch_1`
and an operational current of 90 mA (the node's max is 150). The front LED does not
light from `brightness` alone; `switch_1` gates it.

## 5. Modem / SIM

```
== MMCLI VER ==  mmcli 1.22.0        == QMICLI VER ==  qmicli 1.36.0
modem generic: plugin=qcom-soc, primary-port=qrtr0, ports=["qrtr0 (qmi)","rmnet_ipa0 (net)"]
              state=registered|connected, signal-quality={value:"71"}
              sim-slots=[]   primary-sim-slot="--"
modem signal-get: all LTE fields "--"   (ModemManager signal polling is off)
/sys/class/modem-boot/modem0/state = online

qmicli -d qrtr://0 --nas-get-signal-info
  LTE: RSSI '-74 dBm'  RSRQ '-14 dB'  RSRP '-109 dBm'  SNR '2.8 dB'

qmicli -d qrtr://0 --uim-get-card-status
  Primary GW:   slot '1', application '1'
  Slot [1]: Card state: 'present' / usim AID A0:00:...:02:00:00 (ready), isim detected
  Slot [2]: Card state: 'present' / usim AID A0:00:...:FF:FF:FF:FF (detected)

/var/run/wayne-radio/sim.json
  {"slots":[{"slot":1,...},{"slot":2,...}],"primary_gw_slot":1,...}
uci show wayne-radio → main.allow_changes='1'
```

`mmcli --set-primary-sim-slot` is the *physical slot mapping*, which this firmware
rejects (`Get Slot Status NotSupported` — see the comment in `dashboard.uc`). The
data SIM is moved with `qmicli --uim-change-provisioning-session
session-type=primary-gw-provisioning,activate=yes,slot=N,aid=…` and success is only
claimed after `Primary GW` reads back as the new slot.

## 6. Other nodes used

```
/proc/sys/net/netfilter/nf_conntrack_count = 10
/proc/net/dev → rmnet_data0, rmnet_ipa0, wlan0, usb0, br-lan
/sys/class/rfkill/rfkill0 type=bluetooth soft=1 hard=0 name=bt_power
/sys/class/rfkill/rfkill1 type=wlan      soft=0 hard=0 name=phy0
df -Pk /  → /dev/mmcblk0p61 6022712 519524 5176300 9% /
df -Pk    → /mnt/sdcard, /mnt/wayne-userdata, /mnt/wayne-modem-firmware present
/proc/meminfo MemTotal=3721680 kB MemAvailable=3460836 kB
ubus call network.wireless status → radio0 up=true, iface wlan0 ap mode
ubus list 'wayne*' → wayne.charge, wayne.dashboard      (wayne.telemetry not installed yet)
ubus -v list wayne.telemetry → Command failed: Not found
apk list --installed | grep vnstat → (none)
command -v vnstat → not found
```

`wayne.telemetry` cannot be listed on the device yet because this package is not
installed there; the object only exists once `luci-app-wayne-modemmanager` is
installed. The `list` output was therefore verified by running the built binary
itself (`wayne-telemetry list`), which is exactly what rpcd consumes.

`vnstat` is not installed, so `get_usage` falls back to the real `/proc/net/dev`
counters and reports `source: "proc_net_dev", since: "boot"`. The package declares
`DEPENDS:=... +vnstat2`, so a normal install provides it; when it is present the
same method returns vnstat totals and the day/week/month series instead.

## 7. What was NOT done, and why

- **Charge inhibit write test.** The restriction is already owned and active
  (`restrict_chg=1`) by luci-app-wayne-charge. Releasing it to "test" would have
  changed the owner's live charging behaviour (the phone would charge past 90 %),
  and the card says not to write to charging nodes without asking first. The read
  side of the same invariant is captured above, and the write path is guarded so it
  cannot run while that controller is installed.
- **SIM switch.** Both slots hold a usable USIM, so the preflight passes, but
  switching moves the owner's data subscription to the other card and drops the
  bearer. Implemented, guarded (`confirmation="confirm-sim-switch"`), not executed.
- **Airplane mode.** Implemented with the shared restore journal; turning it on
  disables the modem and takes the Wi-Fi radios down, so it was not executed.
- **On-device end-to-end run of the new binary.** The owner's PC stopped answering
  on tailscale part-way through the run (ping to 100.86.22.114 fails). The binary
  was built and unit-tested locally; the on-device `call` run is the one item left.

## 8. Build and offline verification (this run)

Toolchain installed for this run only (`RUSTUP_HOME=/tmp/rustup`,
`CARGO_HOME=/tmp/cargo`, rustup stable, target `aarch64-unknown-linux-musl`):

```
$ cargo test --release
running 6 tests
test tests::cpu_zones_are_named_not_numbered ... ok
test tests::nas_signal_parses_lte_block ... ok
test tests::df_rows ... ok
test tests::proc_net_dev_rows ... ok
test tests::uim_parses_two_slots ... ok
test tests::vnstat_buckets_and_labels ... ok
test result: ok. 6 passed; 0 failed

$ cargo build --release --target aarch64-unknown-linux-musl
Finished `release` profile [optimized] target(s)
ELF64, Type EXEC, Machine AArch64, no INTERP (static)
527960 B  sha256 3fddda4ce2d085646f1ff27e4b4df670193122cfadab3fab95f6b2b3abe1eb58
   (= files/usr/libexec/rpcd/wayne.telemetry, rebuilt twice: same hash)
```

rpcd protocol smoke test on the host binary (`list` output is what rpcd consumes;
`call` reads stdin), on a machine with **no** wayne hardware:

```
$ wayne-telemetry list            -> 9 methods, args match the ubus ACL
$ echo '{"period":"week"}' | wayne-telemetry call get_usage
  {"ok":true,"source":"proc_net_dev","since":"boot","period":"week",
   "cellular":null,"wifi":null,"usb":null,
   "quota":{"monthly_gb":null,"used_gb":null,"pct":null,"source":"unavailable"},...}
$ echo '{}' | wayne-telemetry call get_all
  battery.* all null, usb.* all null, charge.inhibited null,
  cellular.state null, cellular.data null   <- no invented values off-device
$ call switch_sim / set_airplane with no args -> {"ok":false,"error":"confirmation_required"}
$ call set_flash {"target":"front","state":true} -> {"ok":false,"error":"led_unavailable"}
```

Two values were made nullable during this run because `false` was still a claim:
`charge.inhibited` is now `null` unless `restrict_chg` and `restrict_cur` were both
read, and `cellular.data` is `null` unless the modem state was readable.

Offline repo gates after the change: `check-page-acl.py` OK (1 package, 1 menu
entry, 1 ACL, 14 declared ubus methods granted), `check-vendored.py` OK (4 pins),
`node --check` OK on the three views, `tools/page-sim.js` RESULT ok.

## 9. Residual gap

The bridge to the owner's PC (100.86.22.114) was unreachable for the rest of the
run (100% packet loss), so the new binary could not be executed on the phone and
the three write paths were not exercised. That is deliberate for the charge path:
`luci-app-wayne-charge` already owns `restrict_chg`/`restrict_cur` on this image
and the backend refuses to become a second voter. The on-device write test is
tracked as its own gated card (t_d43c761a) and needs explicit owner approval.
