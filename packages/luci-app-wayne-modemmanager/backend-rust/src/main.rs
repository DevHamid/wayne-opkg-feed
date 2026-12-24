//! #### Explanation
//! One binary, three jobs:
//! - `list` / `call <method>`: rpcd plugin (ubus object `wayne.telemetry`)
//! - `daemon`: enforces the battery policy every 30 s (run by procd)
//! - `restore`: releases the charge-current restriction (run when the service stops)
//! A value that cannot be read is returned as null, never invented.
//!
//! Every sysfs path and command below was read back on the device
//! (Mi 6X / wayne, ImmortalWrt 25.12.1, kernel 4.19.325); the `ls`/`mmcli`/
//! `qmicli` captures that back each one are pasted on the kanban card. Where the
//! hardware has no such node the field is `null`, and a refused write returns
//! `{"ok":false,"error":"..."}`.
use serde_json::{json, Value};
use std::collections::BTreeMap;
use std::{
    env, fs,
    io::{self, Read},
    path::Path,
    process::{Command, Stdio},
    thread,
    time::{Duration, Instant},
};

// #### Explanation: power supply nodes. `battery` is the physical pack; `usb` is
// the SMB2 input. `usb/online` is 0 on this device even while charging (verified
// 2026-12-14: online=0, present=1, input_current_now=227783 uA), so presence is
// read from `usb/present`, the same signal the audited wayne.charge uses.
const BAT: &str = "/sys/class/power_supply/battery";
const USB: &str = "/sys/class/power_supply/usb";
// #### Explanation: charge-current restriction ABI (qpnp-smb2). The audited
// luci-app-wayne-charge controller writes `restrict_cur`=0 then `restrict_chg`=1
// and journals the old current; that exact state was captured on the device.
const QCOM_RESTRICT_CUR: &str = "/sys/class/qcom-battery/restrict_cur";
const QCOM_RESTRICT_CHG: &str = "/sys/class/qcom-battery/restrict_chg";
const MAIN_FCC: &str = "/sys/class/power_supply/main/constant_charge_current_max";
const PARALLEL_SUSPEND: &str = "/sys/class/power_supply/parallel/input_suspend";
const FCC_SAVE: &str = "/var/run/wayne_fcc";
const CHARGE_OWNER: &str = "/usr/lib/wayne/charge.uc";
// #### Explanation: torch LEDs. Rear = `flashlight` (max 255). Front = `led:torch_2`
// (max 150, operational current 90) and it only lights while `led:switch_1` is on;
// `led:torch_0`/`led:torch_1` are the rear camera flash channels, not a front torch.
const FLASH_BACK: &str = "/sys/class/leds/flashlight";
const FLASH_FRONT: &str = "/sys/class/leds/led:torch_2";
const FLASH_FRONT_SWITCH: &str = "/sys/class/leds/led:switch_1";
// #### Explanation: shared with luci-app-wayne-dashboard: same file, same schema,
// so either UI can turn airplane mode back off.
const AIRPLANE_STATE: &str = "/var/run/wayne-dashboard-airplane.json";
const THERMAL: &str = "/sys/class/thermal";
const MODEM_BOOT_STATE: &str = "/sys/class/modem-boot/modem0/state";
const UIM_CACHE: &str = "/var/run/wayne-radio/sim.json";
const RFKILL: &str = "/sys/class/rfkill";
// #### Explanation: the Wayne firmware rejects physical slot mapping (Switch Slot
// 0x0046) with Get Slot Status NotSupported. The data SIM is moved by moving the
// UIM primary-GW provisioning session instead; verified on device and reversible.
const SIM_SESSION_TYPE: &str = "primary-gw-provisioning";
const SIM_CONFIRM: &str = "confirm-sim-switch";
// A provisioning session is accepted before the card finishes initialising.
// A slot that never reports a ready USIM leaves the modem with a primary GW
// that has no card, which ModemManager turns into a dead modem (no operator,
// no signal) until the device reboots. Give the card this long, then roll back.
const SIM_READY_TIMEOUT_S: u64 = 20;
// The boot gate (wayne-uim-activate) activates the primary-GW session before
// ModemManager probes, and without a state file it always activates slot 1 --
// which silently undoes a verified switch on the next reboot. Persist the
// verified slot+AID here so a reboot comes back on the same SIM.
const SIM_STATE_FILE: &str = "/etc/wayne-sim-slot";
fn sim_state_text(slot: i64, aid: &str) -> String {
    format!("slot={slot}\naid={aid}\n")
}
fn persist_sim_slot(slot: i64, aid: &str) {
    let _ = fs::write(SIM_STATE_FILE, sim_state_text(slot, aid));
}
const AIRPLANE_CONFIRM: &str = "confirm-airplane";
// #### Explanation: ModemManager quiesce + recovery paths. The UIM
// provisioning change is issued only while ModemManager is stopped, so the
// qrtr/UIM device is not being polled while the primary-GW session moves
// (the polling window is what precedes the firmware fatal + SSR panic). Every
// path below is checked for existence before use; if a safe in-place restart
// is impossible the caller returns `modem_needs_cold_reboot` instead of
// claiming success.
const MODEM_MM_INIT: &str = "/etc/init.d/modemmanager";
const DPM_INIT: &str = "/etc/init.d/wayne-dpm-open";
const MODEM_BOOT_NODE: &str = "/sys/class/modem-boot/modem0/boot";
const MODEM_RMTFS: &str = "/usr/bin/rmtfs";
const POWER_CONFIRM: &str = "confirm-power";
const NETMODE_CONFIRM: &str = "confirm-network-mode";
const RADIO_POLICY_CONFIRM: &str = "confirm-radio-policy";

// #### Explanation: small helpers for sysfs files and external commands.
fn read(p: &str) -> Option<String> {
    fs::read_to_string(p).ok().map(|s| s.trim().to_string())
}
fn num(p: &str) -> Option<i64> {
    read(p)?.parse().ok()
}
fn bat(n: &str) -> Option<i64> {
    num(&format!("{BAT}/{n}"))
}
fn flag(p: &str) -> Option<bool> {
    read(p).map(|s| s == "1")
}
// #### Explanation: every shell-out is bounded. `mmcli` and `qmicli` block for as
// long as ModemManager waits on the modem, and this binary is an rpcd exec
// plugin: one child that never returns stalls the whole `wayne.telemetry` ubus
// object, so the dashboard renders "wayne.telemetry did not answer" on every
// page while a dead modem is being probed. A child that misses its deadline is
// killed and reported as "no value", which the UI already knows how to show.
fn run_bounded(bin: &str, args: &[&str], ms: u64) -> Option<String> {
    let mut child = Command::new(bin)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut out = child.stdout.take()?;
    let deadline = Instant::now() + Duration::from_millis(ms);
    let status = loop {
        match child.try_wait() {
            Ok(Some(st)) => break Some(st),
            Ok(None) => {
                if Instant::now() >= deadline {
                    let _ = child.kill();
                    let _ = child.wait();
                    break None;
                }
                thread::sleep(Duration::from_millis(20));
            }
            Err(_) => break None,
        }
    }?;
    let mut buf = String::new();
    let _ = out.read_to_string(&mut buf);
    if !status.success() {
        return None;
    }
    Some(buf.trim().to_string())
}
// Default budget for a helper that reads sysfs or uci.
const RUN_MS: u64 = 4000;
// ModemManager and qmicli answer or hang; 3 s is long enough for a healthy
// modem and short enough that a dead one cannot stall a poll.
const MM_MS: u64 = 3000;
fn run(bin: &str, args: &[&str]) -> Option<String> {
    run_bounded(bin, args, RUN_MS)
}
fn run_t(bin: &str, args: &[&str], ms: u64) -> Option<String> {
    run_bounded(bin, args, ms)
}
fn run_json(bin: &str, args: &[&str]) -> Option<Value> {
    serde_json::from_str(&run(bin, args)?).ok()
}
/// Write then read back. The vendor class stores can return a short count after
/// changing state, so the readback (not the write result) is authoritative.
fn write_checked(p: &str, v: &str) -> bool {
    fs::write(p, v).is_ok() && read(p).as_deref() == Some(v)
}
fn mm(args: &[&str]) -> Option<Value> {
    let mut a = vec!["-m", "any", "-J"];
    a.extend_from_slice(args);
    serde_json::from_str(&run_t("mmcli", &a, MM_MS)?).ok()
}
fn mm_num(v: &Option<Value>, path: &str) -> Option<f64> {
    let n = v.as_ref()?.pointer(path)?;
    n.as_f64().or_else(|| n.as_str()?.trim().parse().ok())
}
fn uci_str(k: &str) -> Option<String> {
    run("uci", &["-q", "get", k]).filter(|s| !s.is_empty())
}
fn uci_int(k: &str, d: i64) -> i64 {
    uci_str(k).and_then(|s| s.parse().ok()).unwrap_or(d)
}
fn fail(e: &str) -> Value {
    json!({ "ok": false, "error": e })
}
fn fail_detail(e: &str, d: &str) -> Value {
    json!({ "ok": false, "error": e, "detail": d })
}

// #### Explanation: policy lives in UCI (/etc/config/wayne_dash, section `power`).
struct Policy {
    limit_on: bool,
    stop: i64,
    shut_on: bool,
    shut: i64,
}
fn policy() -> Policy {
    Policy {
        limit_on: uci_int("wayne_dash.power.limit_on", 0) == 1,
        stop: uci_int("wayne_dash.power.stop", 90).clamp(50, 100),
        shut_on: uci_int("wayne_dash.power.shut_on", 1) == 1,
        shut: uci_int("wayne_dash.power.shut", 3).clamp(1, 20),
    }
}
fn policy_json() -> Value {
    let p = policy();
    let mut c = charge_state();
    if let Value::Object(ref mut m) = c {
        m.insert("charge_limit_enabled".into(), json!(p.limit_on));
        m.insert("stop_charging_pct".into(), json!(p.stop));
        m.insert("low_battery_shutdown_enabled".into(), json!(p.shut_on));
        m.insert("shutdown_pct".into(), json!(p.shut));
    }
    c
}
fn set_policy(i: &Value) -> Value {
    let (Some(lon), Some(stop), Some(son), Some(shut)) = (
        i["charge_limit_enabled"].as_bool(),
        i["stop_charging_pct"].as_i64(),
        i["low_battery_shutdown_enabled"].as_bool(),
        i["shutdown_pct"].as_i64(),
    ) else {
        return fail("invalid_arguments");
    };
    if !(50..=100).contains(&stop) || !(1..=20).contains(&shut) {
        return fail("out_of_range");
    }
    if run("uci", &["set", "wayne_dash.power=power"]).is_none() {
        return fail("uci_failed");
    }
    for (k, v) in [
        ("limit_on", lon as i64),
        ("stop", stop),
        ("shut_on", son as i64),
        ("shut", shut),
    ] {
        if run("uci", &["set", &format!("wayne_dash.power.{k}={v}")]).is_none() {
            return fail("uci_failed");
        }
    }
    if run("uci", &["commit", "wayne_dash"]).is_none() {
        return fail("uci_failed");
    }
    apply_limit(&policy());
    json!({ "ok": true, "policy": policy_json() })
}

// #### Explanation: charge-current inhibition. The kernel exposes
// qcom-battery/restrict_cur + restrict_chg; writing 0 to
// battery/constant_charge_current_max does not stop charging on this charger and
// is not used here. On this image /usr/lib/wayne/charge.uc (luci-app-wayne-charge)
// is the audited owner of those nodes, so this binary never votes while it exists:
// two writers on one restriction is exactly how a limit gets silently released.
fn charge_state() -> Value {
    let restrict_chg = read(QCOM_RESTRICT_CHG).and_then(|s| s.parse::<i64>().ok());
    let restrict_cur = read(QCOM_RESTRICT_CUR).and_then(|s| s.parse::<i64>().ok());
    let main_fcc = num(MAIN_FCC);
    let parallel = read(PARALLEL_SUSPEND);
    // Only claim "inhibited" when the two nodes that define it were actually read;
    // on a machine without them the honest answer is null, not false.
    let inhibited = match (restrict_chg, restrict_cur) {
        (Some(rc), Some(ru)) => Some(
            rc == 1 && ru == 0 && main_fcc == Some(0) && parallel.as_deref() == Some("1"),
        ),
        _ => None,
    };
    let owned = fs::metadata(FCC_SAVE).is_ok();
    let owner = if fs::metadata(CHARGE_OWNER).is_ok() {
        "wayne.charge"
    } else if owned {
        "wayne.telemetry"
    } else {
        "none"
    };
    json!({
        "inhibited": inhibited,
        "owner": owner,
        "owned": owned,
        "restrict_chg": restrict_chg,
        "restrict_cur": restrict_cur,
        "main_fcc_ua": main_fcc,
        "parallel_input_suspend": parallel.and_then(|v| v.parse::<i64>().ok()),
        "battery_input_suspend": num(&format!("{BAT}/input_suspend")),
        "capacity": bat("capacity"),
        "battery_status": read(&format!("{BAT}/status")),
        "usb_present": flag(&format!("{USB}/present")),
        "detail": "Charge-current inhibition only; the battery stays connected and USB power can supplement load."
    })
}
fn restore() {
    let Some(saved) = read(FCC_SAVE).and_then(|s| s.parse::<i64>().ok()) else {
        return;
    };
    // Never overwrite a restriction that changed hands while we owned it.
    let cur = read(QCOM_RESTRICT_CUR).and_then(|s| s.parse::<i64>().ok());
    if cur == Some(0) || cur == Some(saved) {
        let _ = write_checked(QCOM_RESTRICT_CHG, "0");
        let _ = write_checked(QCOM_RESTRICT_CUR, &saved.to_string());
    }
    let _ = fs::remove_file(FCC_SAVE);
}
fn apply_limit(p: &Policy) {
    // #### Explanation: single writer. If the audited ucode controller is present
    // it owns the restriction; we only read and report it.
    if fs::metadata(CHARGE_OWNER).is_ok() {
        return;
    }
    let Some(cap) = bat("capacity") else {
        return;
    };
    let usb = flag(&format!("{USB}/present")) == Some(true);
    if !p.limit_on || !usb || cap <= p.stop - 5 {
        return restore();
    }
    if fs::metadata(FCC_SAVE).is_ok() {
        // The charger driver may reset the current (e.g. on replug): inhibit again.
        if num(MAIN_FCC).is_some_and(|v| v > 0) {
            let _ = write_checked(QCOM_RESTRICT_CUR, "0");
            let _ = write_checked(QCOM_RESTRICT_CHG, "1");
        }
        return;
    }
    // Someone else's vote (another controller) is never cleared or doubled.
    if read(QCOM_RESTRICT_CHG).as_deref() == Some("1") || cap < p.stop {
        return;
    }
    let Some(old) = num(QCOM_RESTRICT_CUR) else {
        return;
    };
    if fs::write(FCC_SAVE, old.to_string()).is_err() {
        return;
    }
    let ok = write_checked(QCOM_RESTRICT_CUR, "0")
        && write_checked(QCOM_RESTRICT_CHG, "1")
        && charge_state()["inhibited"] == json!(true);
    if !ok {
        restore();
    }
}
// #### Explanation: shutdown needs two low readings in a row, no USB input and a
// battery that reports Discharging. `usb/present` (not `usb/online`) is the
// unplugged signal on this device.
fn daemon() {
    let mut low = 0;
    loop {
        let p = policy();
        apply_limit(&p);
        let critical = p.shut_on
            && bat("capacity").is_some_and(|c| c <= p.shut)
            && flag(&format!("{USB}/present")) == Some(false)
            && read(&format!("{BAT}/status")).as_deref() == Some("Discharging");
        low = if critical { low + 1 } else { 0 };
        if low >= 2 {
            let _ = run("poweroff", &[]);
        }
        thread::sleep(Duration::from_secs(30));
    }
}

// #### Explanation: thermal zones are named, not numbered: zone0 is pm660-tz (the
// PMIC, 41 C) and the CPU dies are `cpuss-0-usr` / `cpu-1-0-usr` ... on this
// kernel. CPU temperature is therefore selected by `type`, mirroring the audited
// dashboard: only cpu*/cpuss* user sensors count, and the reported value is their
// peak. Zone numbering is never assumed.
fn cpu_zone(name: &str) -> bool {
    let base = name.strip_suffix("-usr").unwrap_or(name);
    let rest = match base.strip_prefix("cpuss") {
        Some(r) => r,
        None => match base.strip_prefix("cpu") {
            Some(r) => r,
            None => return false,
        },
    };
    if rest.is_empty() {
        return true;
    }
    match rest.strip_prefix('-') {
        Some(parts) => {
            parts.split('-').all(|p| {
                !p.is_empty() && p.chars().all(|c| c.is_ascii_digit())
            })
        }
        None => false,
    }
}
fn thermal() -> Value {
    let mut sensors: Vec<Value> = Vec::new();
    let mut peak: Option<f64> = None;
    let mut bat_c: Option<f64> = None;
    let mut zones: Vec<String> = match fs::read_dir(THERMAL) {
        Ok(rd) => rd
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().to_string())
            .filter(|n| n.starts_with("thermal_zone"))
            .collect(),
        Err(_) => Vec::new(),
    };
    zones.sort();
    for z in zones {
        let (Some(name), Some(raw)) = (
            read(&format!("{THERMAL}/{z}/type")),
            num(&format!("{THERMAL}/{z}/temp")),
        ) else {
            continue;
        };
        // Vendor zones are millidegrees; readings outside -20..150 C are junk
        // (backlight_therm reports -40000 when unpopulated) and are skipped.
        if !(-20000..=150000).contains(&raw) {
            continue;
        }
        let c = raw as f64 / 1000.0;
        if cpu_zone(&name) {
            sensors.push(json!({ "name": name, "temperature_c": c }));
            peak = Some(peak.map_or(c, |p| p.max(c)));
        } else if name == "battery" && bat_c.is_none() {
            bat_c = Some(c);
        }
    }
    json!({ "cpu_c": peak, "bat_c": bat_c, "sensors": sensors })
}

// #### Explanation: live LTE signal. ModemManager only fills its signal fields
// when polling is on (it reports "--" by default here), so one passive QMI NAS
// query is used as the fallback; both are real reads of the running modem.
struct Lte {
    rssi: Option<f64>,
    rsrq: Option<f64>,
    rsrp: Option<f64>,
    snr: Option<f64>,
}
fn db_value(line: &str, key: &str) -> Option<f64> {
    let rest = line.strip_prefix(key)?.trim().trim_start_matches('\'');
    rest.split_whitespace()
        .next()?
        .trim_end_matches('\'')
        .parse()
        .ok()
}
fn parse_nas_signal(text: &str) -> Lte {
    let mut out = Lte { rssi: None, rsrq: None, rsrp: None, snr: None };
    let mut in_lte = false;
    for line in text.lines() {
        let t = line.trim();
        if t.ends_with(':') && !t.contains(' ') && !t.contains('\t') {
            in_lte = t == "LTE:";
            continue;
        }
        if !in_lte {
            continue;
        }
        if let Some(v) = db_value(t, "RSSI:") {
            out.rssi = Some(v);
        } else if let Some(v) = db_value(t, "RSRQ:") {
            out.rsrq = Some(v);
        } else if let Some(v) = db_value(t, "RSRP:") {
            out.rsrp = Some(v);
        } else if let Some(v) = db_value(t, "SNR:") {
            out.snr = Some(v);
        }
    }
    out
}
fn qrtr_device(modem: &Option<Value>) -> Option<String> {
    let port = modem
        .as_ref()?
        .pointer("/modem/generic/primary-port")?
        .as_str()?;
    let n = port.strip_prefix("qrtr")?;
    if n.is_empty() || !n.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    if read(MODEM_BOOT_STATE).as_deref() != Some("online") {
        return None;
    }
    Some(format!("qrtr://{n}"))
}
fn nas_signal(modem: &Option<Value>) -> Option<Lte> {
    let dev = qrtr_device(modem)?;
    let text = run("qmicli", &["-d", &dev, "--nas-get-signal-info"])?;
    let lte = parse_nas_signal(&text);
    if lte.rsrp.is_none() && lte.rsrq.is_none() && lte.rssi.is_none() && lte.snr.is_none() {
        return None;
    }
    Some(lte)
}

// #### Explanation: /proc/net/dev rows: `iface: rx_bytes ... tx_bytes ...`.
fn proc_net_dev(text: &str) -> Vec<(String, i64, i64)> {
    let mut out = Vec::new();
    for line in text.lines() {
        let Some((name, rest)) = line.split_once(':') else {
            continue;
        };
        let name = name.trim();
        if name.is_empty() || name.contains('|') {
            continue;
        }
        let v: Vec<&str> = rest.split_whitespace().collect();
        if v.len() < 16 {
            continue;
        }
        let (Ok(rx), Ok(tx)) = (v[0].parse::<i64>(), v[8].parse::<i64>()) else {
            continue;
        };
        out.push((name.to_string(), rx, tx));
    }
    out
}
fn iface_class(name: &str) -> &'static str {
    if name.starts_with("rmnet") {
        "cellular"
    } else if name.starts_with("wlan") {
        "wifi"
    } else if name.starts_with("usb") {
        "usb"
    } else {
        "other"
    }
}
fn interfaces() -> Value {
    let rows = read("/proc/net/dev")
        .map(|t| proc_net_dev(&t))
        .unwrap_or_default();
    let list: Vec<Value> = rows
        .into_iter()
        .filter(|(n, _, _)| iface_class(n) != "other" || n == "br-lan")
        .map(|(n, rx, tx)| {
            json!({ "name": n, "class": iface_class(&n), "rx_bytes": rx, "tx_bytes": tx })
        })
        .collect();
    Value::Array(list)
}

// #### Explanation: `/proc/meminfo` is in kB.
fn memory() -> Value {
    let text = read("/proc/meminfo").unwrap_or_default();
    let get = |k: &str| -> Option<i64> {
        text.lines()
            .find(|l| l.starts_with(k))?
            .split_whitespace()
            .nth(1)?
            .parse::<i64>()
            .ok()
            .map(|v| v * 1024)
    };
    let total = get("MemTotal:");
    let available = get("MemAvailable:");
    json!({
        "total_bytes": total,
        "available_bytes": available,
        "used_bytes": match (total, available) { (Some(t), Some(a)) => Some(t - a), _ => None }
    })
}
/// `df -Pk` rows: fs 1024-blocks used available capacity mount
fn parse_df(text: &str) -> Vec<(String, i64, i64, i64)> {
    let mut out = Vec::new();
    for line in text.lines().skip(1) {
        let v: Vec<&str> = line.split_whitespace().collect();
        if v.len() < 6 {
            continue;
        }
        let (Ok(total), Ok(used), Ok(avail)) = (
            v[1].parse::<i64>(),
            v[2].parse::<i64>(),
            v[3].parse::<i64>(),
        ) else {
            continue;
        };
        out.push((v[5].to_string(), total * 1024, used * 1024, avail * 1024));
    }
    out
}
fn storage() -> Value {
    let text = run("df", &["-Pk"]).unwrap_or_default();
    let rows = parse_df(&text);
    let wanted = ["/", "/mnt/sdcard", "/mnt/wayne-userdata"];
    let mut out = Vec::new();
    for want in wanted {
        if !Path::new(want).is_dir() {
            continue;
        }
        if let Some((_, total, used, avail)) = rows.iter().find(|(m, _, _, _)| m == want) {
            out.push(json!({
                "mount": want, "total_bytes": total, "used_bytes": used, "available_bytes": avail
            }));
        }
    }
    Value::Array(out)
}

// #### Explanation: wireless state through netifd (same object the UI polls).
fn wireless_status() -> Option<Value> {
    run_json("ubus", &["call", "network.wireless", "status"])
}
fn radios(v: &Value) -> Vec<(String, bool, bool)> {
    let mut out = Vec::new();
    if let Value::Object(m) = v {
        for (name, r) in m {
            out.push((
                name.clone(),
                r["up"].as_bool().unwrap_or(false),
                r["pending"].as_bool().unwrap_or(false),
            ));
        }
    }
    out
}
fn wireless_set(name: &str, up: bool) -> bool {
    let arg = format!("{{\"device\":\"{name}\"}}");
    run(
        "ubus",
        &["call", "network.wireless", if up { "up" } else { "down" }, &arg],
    )
    .is_some()
}
fn bluetooth() -> (bool, Option<bool>) {
    let Ok(rd) = fs::read_dir(RFKILL) else {
        return (false, None);
    };
    let mut names: Vec<String> = rd
        .filter_map(|e| e.ok())
        .map(|e| e.file_name().to_string_lossy().to_string())
        .collect();
    names.sort();
    for n in names {
        let p = format!("{RFKILL}/{n}");
        if read(&format!("{p}/type")).as_deref() != Some("bluetooth") {
            continue;
        }
        let soft = flag(&format!("{p}/soft"));
        let hard = flag(&format!("{p}/hard"));
        // soft=1 means blocked; a hard block cannot be undone from software.
        return (true, Some(soft == Some(false) && hard == Some(false)));
    }
    (false, None)
}
fn bluetooth_set(enabled: bool) -> bool {
    let Ok(rd) = fs::read_dir(RFKILL) else {
        return false;
    };
    for e in rd.filter_map(|e| e.ok()) {
        let p = format!("{RFKILL}/{}", e.file_name().to_string_lossy());
        if read(&format!("{p}/type")).as_deref() != Some("bluetooth") {
            continue;
        }
        return write_checked(&format!("{p}/soft"), if enabled { "0" } else { "1" });
    }
    false
}
// Put the previous primary-GW session back after a switch that did not take.
// Without this the modem keeps a primary GW that has no card and ModemManager
// reports 'failed' until the device reboots.
fn restore_session(dev: &str, slot: Option<i64>, aid: Option<&str>) {
    let (Some(slot), Some(aid)) = (slot, aid) else {
        return;
    };
    let s = format!("session-type={SIM_SESSION_TYPE},activate=yes,slot={slot},aid={aid}");
    let _ = run("qmicli", &["-d", dev, "--uim-change-provisioning-session", &s]);
    let _ = fs::remove_file("/var/run/wayne-radio/sim.json");
    let _ = fs::remove_file("/var/run/wayne-radio/status.json");
}
fn modem_online() -> bool {
    read(MODEM_BOOT_STATE).as_deref() == Some("online")
}
// True when a ModemManager daemon (or its wrapper) is currently running.
fn modemmanager_running() -> bool {
    run(MODEM_MM_INIT, &["running"]).is_some()
        || run("pgrep", &["-f", "ModemManager"]).is_some()
}
// Pure decision: the UIM provisioning move may only be issued while ModemManager
// is quiesced. If MM was running and could not be stopped, the switch is
// refused (the polling window during the move is the observed crash trigger).
fn uim_change_allowed(was_running: bool, stopped: bool) -> bool {
    !was_running || stopped
}
// Pure decision: is a cold in-place modem restart possible at all? If neither
// the modem-boot sysfs node nor rmtfs exists, no safe recovery exists and the
// caller must report modem_needs_cold_reboot.
fn modem_recovery_possible(boot_node_exists: bool) -> bool {
    boot_node_exists || Path::new(MODEM_RMTFS).exists()
}
// Start ModemManager and wait (bounded) for the service to report running.
fn ensure_mm_started() -> bool {
    if modemmanager_running() {
        return true;
    }
    let _ = run(MODEM_MM_INIT, &["start"]);
    for _ in 0..20 {
        if modemmanager_running() {
            return true;
        }
        std::thread::sleep(std::time::Duration::from_secs(1));
    }
    modemmanager_running()
}
// Re-arm the modem boot path and return ModemManager to a usable state after a
// failed/refused SIM switch. This replaces the old `modem-boot-trigger restart`
// call, which used an init script that does not exist in the ROM.
//
// Sequence, all existence-checked and bounded:
//   1. cold-boot the modem through the modem-boot sysfs node (PIL load) if the
//      modem is not already online;
//   2. re-open DPM (IPA) + UIM + start ModemManager through `wayne-dpm-open`
//      if that service ships, otherwise start MM directly;
//   3. wait (bounded) for MM to expose a modem object.
// If any prerequisite or step cannot be satisfied, return Err(...) and the
// caller reports `modem_needs_cold_reboot` instead of claiming success.
// #### Explanation: the Q6 can be left in DMS `shutting-down` after a failed SIM
// switch or an IPA/Q6 crash. Every other service then answers error 48/49, the
// readiness gate polls until it expires, ModemManager is never started, and the
// modem reads as gone until the phone is power-cycled. Setting the operating
// mode back to online is the one step that recovers it in place; verified on the
// device 2026-12-16 (`shutting-down` -> `online`, then netifd reported "modem
// available" with no reboot).
fn dms_mode() -> Option<String> {
    let out = run_t("qmicli", &["-d", "qrtr://0", "--dms-get-operating-mode"], 8000)?;
    out.split('\'').nth(1).map(String::from)
}
// Pure decision, tested offline: anything that is not `online` needs the set.
fn dms_needs_online(mode: Option<&str>) -> bool {
    !matches!(mode, Some("online"))
}
fn dms_revive() -> bool {
    if !dms_needs_online(dms_mode().as_deref()) {
        return true;
    }
    run_t(
        "qmicli",
        &["-d", "qrtr://0", "--dms-set-operating-mode=online"],
        8000,
    )
    .is_some()
}
// #### Explanation: `boot` accepts only "1" and rejects anything else with
// EINVAL (observed on the device: `echo 0 > boot` -> "Invalid argument"), so a
// bare write of 1 cannot power-cycle a modem the driver still believes is
// booted. The driver exposes a dedicated write-only `restart` node for that.
fn modem_power_cycle() -> bool {
    const RESTART: &str = "/sys/class/modem-boot/modem0/restart";
    if Path::new(RESTART).exists() && fs::write(RESTART, "1").is_ok() {
        return true;
    }
    if Path::new(MODEM_BOOT_NODE).exists() {
        let _ = fs::write(MODEM_BOOT_NODE, "1");
        return true;
    }
    false
}
fn recover_modem() -> Result<(), &'static str> {
    // A shut-down Q6 is not a PIL problem: it still answers QMI and only needs
    // the operating mode set back to online. Only when that fails is a subsystem
    // restart justified.
    if !dms_revive() {
        if !modem_power_cycle() && !modem_recovery_possible(false) {
            return Err("modem_needs_cold_reboot");
        }
        let mut i = 0;
        while !modem_online() && i < 60 {
            std::thread::sleep(std::time::Duration::from_secs(1));
            i += 1;
        }
        if !modem_online() {
            return Err("modem_needs_cold_reboot");
        }
        let _ = dms_revive();
    }
    let ok = if Path::new(DPM_INIT).exists() {
        let _ = run(DPM_INIT, &["start"]);
        let mut ready = false;
        for _ in 0..30 {
            if mm(&[]).is_some() && modemmanager_running() {
                ready = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
        ready
    } else {
        ensure_mm_started()
    };
    if ok {
        Ok(())
    } else {
        Err("modem_needs_cold_reboot")
    }
}
fn modem_connect() -> bool {
    let ctl = "/usr/lib/wayne/wayne-modem-ctl.sh";
    if Path::new(ctl).exists() {
        return run(ctl, &["connect"])
            .map(|s| s.contains("\"ok\":true"))
            .unwrap_or(false);
    }
    let apn = uci_str("wayne_dash.global.apn").unwrap_or_else(|| "internet".to_string());
    run("mmcli", &["-m", "any", &format!("--simple-connect=apn={apn}")]).is_some()
}

// #### Explanation: UIM card status parsing, mirroring the audited radio-lib.
// The AID is printed as colon-separated hex on the line after `Application ID:`.
struct UimApp {
    kind: Option<String>,
    aid: Option<String>,
    state: Option<String>,
}
struct UimSlot {
    slot: i64,
    card_state: Option<String>,
    apps: Vec<UimApp>,
}
struct Uim {
    primary_gw_slot: Option<i64>,
    slots: Vec<UimSlot>,
}
fn parse_uim(text: &str) -> Uim {
    let mut out = Uim { primary_gw_slot: None, slots: Vec::new() };
    let mut want_aid = false;
    for raw in text.lines() {
        let line = raw.trim();
        if let Some(rest) = line.strip_prefix("Primary GW:") {
            // Primary GW:   slot '1', application '1'
            if let Some(i) = rest.find("slot '") {
                let tail = &rest[i + 6..];
                if let Some(end) = tail.find('\'') {
                    out.primary_gw_slot = tail[..end].parse().ok();
                }
            }
            continue;
        }
        if let Some(rest) = line.strip_prefix("Slot [") {
            if let Some(end) = rest.find(']') {
                if let Ok(n) = rest[..end].parse::<i64>() {
                    out.slots.push(UimSlot { slot: n, card_state: None, apps: Vec::new() });
                }
            }
            continue;
        }
        let Some(cur) = out.slots.last_mut() else {
            continue;
        };
        if line == "Application ID:" {
            want_aid = true;
            continue;
        }
        if want_aid {
            let hex: String = line.chars().filter(|c| *c != ':').collect();
            if !hex.is_empty() && hex.chars().all(|c| c.is_ascii_hexdigit()) {
                if let Some(app) = cur.apps.last_mut() {
                    app.aid = Some(hex.to_uppercase());
                }
            }
            want_aid = false;
            continue;
        }
        if let Some(rest) = line.strip_prefix("Card state: '") {
            cur.card_state = rest.split('\'').next().map(|s| s.to_string());
            continue;
        }
        if line.starts_with("Application [") {
            cur.apps.push(UimApp { kind: None, aid: None, state: None });
            continue;
        }
        if let Some(rest) = line.strip_prefix("Application state: '") {
            if let Some(app) = cur.apps.last_mut() {
                app.state = Some(rest.split('\'').next().unwrap_or("").to_string());
            }
            continue;
        }
        if let Some(rest) = line.strip_prefix("Application type:") {
            let v = rest.trim().trim_start_matches('\'');
            if let Some(app) = cur.apps.last_mut() {
                app.kind = Some(v.split(|c: char| c == ' ' || c == '\'').next().unwrap_or("").to_string());
            }
        }
    }
    out
}
fn usim_aid(slot: &UimSlot) -> Option<&str> {
    slot.apps
        .iter()
        .find(|a| a.kind.as_deref() == Some("usim") && a.aid.is_some())
        .and_then(|a| a.aid.as_deref())
}
// A USIM is only usable once its application reports 'ready'. 'detected' means
// the card answered but never initialised — switching the primary GW there
// costs the modem its SIM.
fn usim_ready(slot: &UimSlot) -> bool {
    slot.apps
        .iter()
        .any(|a| a.kind.as_deref() == Some("usim") && a.state.as_deref() == Some("ready"))
}

// #### Explanation: cached SIM inventory written by the Wayne radio collector.
fn sim_cache() -> Option<Value> {
    let v = serde_json::from_str::<Value>(&read(UIM_CACHE)?).ok()?;
    let uptime = read("/proc/uptime")
        .and_then(|s| s.split_whitespace().next().and_then(|v| v.parse::<f64>().ok()))?;
    let sample = v["sample_uptime"].as_f64()?;
    let age = uptime - sample;
    // 180 s, the same freshness window the audited dashboard uses.
    if !(0.0..180.0).contains(&age) {
        return None;
    }
    Some(v)
}
// #### Explanation: the capability must not depend on somebody opening a page.
// The LuCI dashboard was the only writer of the cache, so a backend-only install
// reported sim_slot=null forever. Sample the card status here, persist it in the
// same shape the dashboard used, and only then fall back to reading it.
fn sample_uim(modem: &Option<Value>) -> Option<Value> {
    let dev = qrtr_device(modem)?;
    let uim = parse_uim(&run("qmicli", &["-d", &dev, "--uim-get-card-status"])?);
    let uptime = read("/proc/uptime")
        .and_then(|s| s.split_whitespace().next().and_then(|v| v.parse::<f64>().ok()))?;
    let slots: Vec<Value> = uim
        .slots
        .iter()
        .map(|s| {
            json!({
                "slot": s.slot,
                "card_state": s.card_state,
                "applications": s
                    .apps
                    .iter()
                    .map(|a| json!({ "type": a.kind, "aid": a.aid, "state": a.state }))
                    .collect::<Vec<_>>(),
            })
        })
        .collect();
    let v = json!({
        "primary_gw_slot": uim.primary_gw_slot,
        "slots": slots,
        "sample_uptime": uptime,
    });
    let _ = fs::create_dir_all("/var/run/wayne-radio");
    if let Ok(text) = serde_json::to_string(&v) {
        let tmp = format!("{}.tmp", UIM_CACHE);
        if fs::write(&tmp, text).is_ok() {
            let _ = fs::rename(&tmp, UIM_CACHE);
        }
    }
    Some(v)
}
fn capability_from(c: &Value) -> (Option<i64>, bool, Option<f64>) {
    let slots = c["slots"].as_array().cloned().unwrap_or_default();
    let usable = slots
        .iter()
        .filter(|s| {
            s["card_state"].as_str() == Some("present")
                && s["applications"].as_array().is_some_and(|apps| {
                    apps.iter().any(|a| {
                        a["type"].as_str() == Some("usim") && a["aid"].as_str().is_some()
                    })
                })
        })
        .count();
    let age = read("/proc/uptime")
        .and_then(|s| s.split_whitespace().next().and_then(|v| v.parse::<f64>().ok()))
        .zip(c["sample_uptime"].as_f64())
        .map(|(u, s)| u - s);
    (c["primary_gw_slot"].as_i64(), usable >= 2, age)
}
fn sim_switch_capability(modem: &Option<Value>) -> (Option<i64>, bool, Option<f64>) {
    let Some(c) = sim_cache().or_else(|| sample_uim(modem)) else {
        return (None, false, None);
    };
    capability_from(&c)
}

// #### Explanation: this modem registers on one slot at a time (the switch moves
// the UIM session and re-registers), so only the primary GW slot has a network
// and a signal. The other slot still has a readable card, and saying "standby,
// no signal while the modem is on slot 1" is the honest reading -- inventing a
// second set of bars would be a lie about what the radio can do.
fn sim_slots(modem: &Option<Value>) -> Vec<Value> {
    let Some(c) = sim_cache().or_else(|| sample_uim(modem)) else {
        return Vec::new();
    };
    let primary = c["primary_gw_slot"].as_i64();
    let mut out = Vec::new();
    for s in c["slots"].as_array().cloned().unwrap_or_default() {
        let Some(slot) = s["slot"].as_i64() else {
            continue;
        };
        let card = s["card_state"].as_str().unwrap_or("unknown");
        let ready = s["applications"].as_array().is_some_and(|apps| {
            apps.iter()
                .any(|a| a["type"].as_str() == Some("usim") && a["aid"].as_str().is_some())
        });
        let active = primary == Some(slot);
        out.push(json!({
            "slot": slot,
            "card_state": card,
            "present": card == "present",
            "usim_ready": ready,
            "active": active,
            "state": if active { "active" } else if card == "present" { "standby" } else { "empty" },
        }));
    }
    out
}

// #### Explanation: dnsmasq keeps the active IPv4 leases here. iwinfo knows the
// radio link but not the name or address a client got, so the Wi-Fi page reads
// both: assoclist for signal/rate, this file for hostname/IP. A malformed line is
// skipped, never guessed; `*` is dnsmasq's "no hostname".
fn parse_dhcp_lease(line: &str) -> Option<Value> {
    let mut fields = line.split_whitespace();
    let expires = fields.next()?.parse::<i64>().ok()?;
    let mac = fields.next()?.to_ascii_lowercase();
    let ip = fields.next()?.to_string();
    let hostname = fields.next().unwrap_or("*");
    Some(json!({
        "expires": expires,
        "mac": mac,
        "ip": ip,
        "hostname": if hostname == "*" { Value::Null } else { json!(hostname) },
    }))
}
fn dhcp_leases() -> Vec<Value> {
    read("/tmp/dhcp.leases")
        .map(|text| text.lines().filter_map(parse_dhcp_lease).collect())
        .unwrap_or_default()
}

// #### Explanation: everything the UI polls. Only real reads; a missing node is null.
fn get_all() -> Value {
    // A modem that is not online cannot answer QMI, so skip the ModemManager and
    // qmicli probes instead of spending the whole poll budget inside three-second
    // timeouts. `cellular.available=false` tells the UI the sample is empty
    // rather than letting the call time out and read as "did not answer".
    let modem_up = modem_online();
    let sig = if modem_up { mm(&["--signal-get"]) } else { None };
    let modem = if modem_up { mm(&[]) } else { None };
    let mut rsrp = mm_num(&sig, "/modem/signal/lte/rsrp");
    let mut rsrq = mm_num(&sig, "/modem/signal/lte/rsrq");
    let mut rssi = mm_num(&sig, "/modem/signal/lte/rssi");
    let mut snr = mm_num(&sig, "/modem/signal/lte/snr");
    let mut source = if rsrp.is_some() || snr.is_some() { "modemmanager" } else { "none" };
    if source == "none" {
        if let Some(n) = nas_signal(&modem) {
            rsrp = n.rsrp;
            rsrq = n.rsrq;
            rssi = n.rssi;
            snr = n.snr;
            source = "qmicli_nas";
        }
    }
    let wireless = wireless_status();
    let radio_list: Vec<Value> = wireless
        .as_ref()
        .map(|w| {
            radios(w)
                .into_iter()
                .map(|(name, up, pending)| json!({ "name": name, "up": up, "pending": pending }))
                .collect()
        })
        .unwrap_or_default();
    let wifi_enabled = radio_list.iter().any(|r| r["up"] == json!(true));
    let (bt_supported, bt_enabled) = bluetooth();
    let (sim_slot, sim_switch, sim_age) = sim_switch_capability(&modem);
    let modem_state = modem
        .as_ref()
        .and_then(|m| m.pointer("/modem/generic/state"))
        .and_then(Value::as_str)
        .map(String::from);
    let airplane_requested = fs::metadata(AIRPLANE_STATE).is_ok();
    let airplane_verified = if airplane_requested {
        Some(
            !matches!(modem_state.as_deref(), Some("enabled") | Some("registered") | Some("connected") | Some("searching"))
                && (!bt_supported || bt_enabled == Some(false)),
        )
    } else {
        None
    };
    let sig_pct = mm_num(&modem, "/modem/generic/signal-quality/value");
    json!({
        "hostname": read("/proc/sys/kernel/hostname"),
        "uptime_s": read("/proc/uptime").and_then(|s| s.split_whitespace().next().and_then(|v| v.parse::<f64>().ok())),
        "battery": {
            "capacity": bat("capacity"),
            "status": read(&format!("{BAT}/status")),
            "current_ma": bat("current_now").map(|v| v / 1000),
            "voltage_mv": bat("voltage_now").map(|v| v / 1000),
            "temp_c": bat("temp").map(|v| v as f64 / 10.0),
            "cycle_count": bat("cycle_count"),
            "charge_counter_mah": bat("charge_counter").map(|v| v / 1000),
            "charge_full_mah": bat("charge_full").map(|v| v / 1000),
            "charge_full_design_mah": bat("charge_full_design").map(|v| v / 1000),
            "health": read(&format!("{BAT}/health")),
            "present": flag(&format!("{BAT}/present")),
            "technology": read(&format!("{BAT}/technology")),
            "time_to_full_s": bat("time_to_full_now").filter(|v| *v > 0),
            "charger_temp_c": bat("charger_temp").map(|v| v as f64 / 10.0),
        },
        "usb": {
            "present": flag(&format!("{USB}/present")),
            "online": flag(&format!("{USB}/online")),
            "current_ma": num(&format!("{USB}/input_current_now")).map(|v| v / 1000),
            "voltage_mv": num(&format!("{USB}/voltage_now")).map(|v| v / 1000),
            "type": read(&format!("{USB}/real_type")),
        },
        "charge": charge_state(),
        "thermal": thermal(),
        "traffic": { "conntrack_active": num("/proc/sys/net/netfilter/nf_conntrack_count") },
        "interfaces": interfaces(),
        "memory": memory(),
        "storage": storage(),
        "wifi": { "available": wireless.is_some(), "enabled": if wireless.is_some() { Some(wifi_enabled) } else { None }, "radios": radio_list, "leases": dhcp_leases() },
        "bluetooth": { "supported": bt_supported, "enabled": bt_enabled },
        "airplane": { "requested": airplane_requested, "verified": airplane_verified },
        "cellular": {
            "available": modem_up,
            "stale": !modem_up,
            "signal": {
                "rsrp": rsrp, "rsrq": rsrq, "rssi": rssi, "snr": snr,
                "pct": sig_pct, "source": if source == "none" { Value::Null } else { json!(source) }
            },
            "state": modem_state,
            "operator": modem.as_ref().and_then(|m| m.pointer("/modem/3gpp/operator-name")).and_then(Value::as_str),
            "registration": modem.as_ref().and_then(|m| m.pointer("/modem/3gpp/registration-state")).and_then(Value::as_str),
            "data": modem_state.as_deref().map(|s| s == "connected"),
            "sim_slot": sim_slot,
            "sim_switch": sim_switch,
            "sims": sim_slots(&modem),
            "sim_cache_age_s": sim_age,
            "network_mode": if modem.is_some() { current_modes() } else { None },
            "reapply_boot": uci_str("wayne-radio.main.reapply_boot") == Some("1".to_string()),
        }
    })
}

// #### Explanation: band lists come from ModemManager; only advertised names pass.
fn list_of(m: &Value, k: &str) -> Vec<String> {
    m.pointer(&format!("/modem/generic/{k}"))
        .and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect())
        .unwrap_or_default()
}
fn get_bands() -> Value {
    match mm(&[]) {
        Some(m) => json!({
            "ok": true,
            "supported": list_of(&m, "supported-bands"),
            "current": list_of(&m, "current-bands")
        }),
        None => fail("modem_unavailable"),
    }
}
fn set_bands(i: &Value) -> Value {
    let Some(m) = mm(&[]) else {
        return fail("modem_unavailable");
    };
    let ok = list_of(&m, "supported-bands");
    let want: Vec<&str> = i["bands"]
        .as_array()
        .map(|a| a.iter().filter_map(Value::as_str).collect())
        .unwrap_or_default();
    if want.is_empty() || want.iter().any(|b| !ok.iter().any(|s| s == b)) {
        return fail("unsupported_band");
    }
    match run("mmcli", &["-m", "any", &format!("--set-current-bands={}", want.join("|"))]) {
        Some(_) => json!({ "ok": true, "count": want.len() }),
        None => fail("mmcli_failed"),
    }
}

// Re-boots the modem firmware through the modem-boot driver. After a UIM
// change ModemManager leaves the modem disabled and the IPA interface
// registered, so this is the in-place recovery that works: the QMI ports are
// re-created and ModemManager re-detects the modem within ~20 s (verified on
// device). A full phone reboot still clears the IPA state.
fn restart_modem() -> Value {
    // Refused since 2026-12-22: on this vendor kernel wlan_pd is a child of the
    // modem root PD, so subsystem_restart(modem) shuts WLAN down too. icnss
    // then gets "QMI Capability request rejected, result:1 error:90"
    // (QMI_PROTOCOL_ERROR_INCOMPATIBLE_STATE) on reconnect, WLAN FW never
    // reports ready, wayne-wlfw loops on CAP error 90, and no beacon goes out
    // (wlan0 has no channel while hostapd still says ENABLED). Data cannot
    // re-establish either: ModemManager fails with "Cannot enable multiplex
    // support". Only a full reboot restores both. The sysfs node is still used
    // by wayne-modem-heal at boot; this RPC is user-facing only.
    fail_detail(
        "restart_modem_breaks_wifi",
        "Restarting the modem subsystem also takes Wi-Fi down (wlan_pd is a child of the modem PD) and the WLAN firmware then refuses the WLFW capability request, so neither Wi-Fi nor data returns until the phone reboots. Use Reboot instead.",
    )
}

// #### Explanation: torch control. The rear torch is `flashlight` at full scale;
// the front torch is `led:torch_2` at its 90 mA operational current gated by
// `led:switch_1`. Readback proves the write took, and the front switch is turned
// off first so a failed write cannot leave the LED latched on.
fn set_flash(i: &Value) -> Value {
    let target = match i["target"].as_str() {
        Some("front") => "front",
        Some("back") => "back",
        _ => return fail("bad_target"),
    };
    let Some(on) = i["state"].as_bool() else {
        return fail("invalid_arguments");
    };
    if target == "back" {
        let Some(max) = num(&format!("{FLASH_BACK}/max_brightness")) else {
            return fail("led_unavailable");
        };
        let want = if on { max.to_string() } else { "0".to_string() };
        if !write_checked(&format!("{FLASH_BACK}/brightness"), &want) {
            return fail("led_write_failed");
        }
        return json!({ "ok": true, "target": "back", "on": on,
                       "brightness": num(&format!("{FLASH_BACK}/brightness")) });
    }
    let (Some(max), Some(switch_max)) = (
        num(&format!("{FLASH_FRONT}/max_brightness")),
        num(&format!("{FLASH_FRONT_SWITCH}/max_brightness")),
    ) else {
        return fail("led_unavailable");
    };
    if max < 90 || switch_max < 1 {
        return fail("led_unavailable");
    }
    if !write_checked(&format!("{FLASH_FRONT_SWITCH}/brightness"), "0") {
        return fail("led_write_failed");
    }
    let want = if on { 90 } else { 0 };
    if !write_checked(&format!("{FLASH_FRONT}/brightness"), &want.to_string()) {
        let _ = write_checked(&format!("{FLASH_FRONT_SWITCH}/brightness"), "0");
        return fail("led_write_failed");
    }
    if on && !write_checked(&format!("{FLASH_FRONT_SWITCH}/brightness"), "1") {
        let _ = write_checked(&format!("{FLASH_FRONT_SWITCH}/brightness"), "0");
        return fail("led_write_failed");
    }
    let lit = num(&format!("{FLASH_FRONT_SWITCH}/brightness")) == Some(if on { 1 } else { 0 })
        && num(&format!("{FLASH_FRONT}/brightness")) == Some(want);
    if !lit {
        let _ = write_checked(&format!("{FLASH_FRONT_SWITCH}/brightness"), "0");
        return fail("led_readback_mismatch");
    }
    json!({ "ok": true, "target": "front", "on": on, "brightness": want })
}

// #### Explanation: data usage. vnstat2 is a package dependency; when it is not
// installed (or has no database yet) the real /proc/net/dev counters are returned
// instead and `source` says so. Nothing is estimated.
fn vnstat_buckets(v: &Value, period: &str) -> (Vec<String>, Vec<(i64, i64)>) {
    let key = if period == "day" { "hours" } else { "days" };
    let arr = v.pointer(&format!("/traffic/{key}")).and_then(Value::as_array);
    let mut labels = Vec::new();
    let mut values = Vec::new();
    if let Some(a) = arr {
        let skip = if period == "week" { a.len().saturating_sub(7) } else if period == "month" { a.len().saturating_sub(30) } else { a.len().saturating_sub(24) };
        for e in a.iter().skip(skip) {
            let label = if period == "day" {
                e.pointer("/date/hour").and_then(Value::as_i64).map(|h| format!("{h:02}h"))
            } else {
                let m = e.pointer("/date/month").and_then(Value::as_i64);
                let d = e.pointer("/date/day").and_then(Value::as_i64);
                match (m, d) {
                    (Some(m), Some(d)) => Some(format!("{m:02}/{d:02}")),
                    _ => None,
                }
            };
            labels.push(label.unwrap_or_default());
            values.push((
                e["rx"].as_i64().unwrap_or(0),
                e["tx"].as_i64().unwrap_or(0),
            ));
        }
    }
    (labels, values)
}
// #### Explanation: vnstat creates the `months` bucket only after a full month.
// A fresh database therefore has a real lifetime total and real daily buckets
// but no month entry, which made the Home "month" cards empty while Status had
// data. When `months` is missing, sum the days of the newest year/month present.
fn vnstat_month(v: &Value) -> Option<(i64, i64)> {
    if let Some(m) = v
        .pointer("/traffic/months")
        .and_then(Value::as_array)
        .and_then(|a| a.last())
    {
        return Some((
            m["rx"].as_i64().unwrap_or(0),
            m["tx"].as_i64().unwrap_or(0),
        ));
    }
    let days = v.pointer("/traffic/days").and_then(Value::as_array)?;
    let (year, month) = days
        .iter()
        .filter_map(|d| {
            Some((
                d.pointer("/date/year")?.as_i64()?,
                d.pointer("/date/month")?.as_i64()?,
            ))
        })
        .max()?;
    let mut rx = 0;
    let mut tx = 0;
    let mut seen = false;
    for d in days {
        if d.pointer("/date/year").and_then(Value::as_i64) == Some(year)
            && d.pointer("/date/month").and_then(Value::as_i64) == Some(month)
        {
            rx += d["rx"].as_i64().unwrap_or(0);
            tx += d["tx"].as_i64().unwrap_or(0);
            seen = true;
        }
    }
    seen.then_some((rx, tx))
}

fn usage_vnstat(period: &str) -> Option<Value> {
    let v = run_json("vnstat", &["--json"])?;
    let ifaces = v.pointer("/interfaces")?.as_array()?;
    if ifaces.is_empty() {
        return None;
    }
    let mut totals: BTreeMap<&'static str, (i64, i64, Vec<String>)> = BTreeMap::new();
    let mut srx: BTreeMap<&'static str, Vec<i64>> = BTreeMap::new();
    let mut stx: BTreeMap<&'static str, Vec<i64>> = BTreeMap::new();
    let mut month: BTreeMap<&'static str, (i64, i64)> = BTreeMap::new();
    let mut labels: Vec<String> = Vec::new();
    for iface in ifaces {
        let Some(name) = iface["name"].as_str() else {
            continue;
        };
        let class = iface_class(name);
        let e = totals.entry(class).or_insert((0, 0, Vec::new()));
        e.0 += iface["traffic"]["total"]["rx"].as_i64().unwrap_or(0);
        e.1 += iface["traffic"]["total"]["tx"].as_i64().unwrap_or(0);
        e.2.push(name.to_string());
        let (lb, vals) = vnstat_buckets(iface, period);
        if labels.len() < lb.len() {
            labels = lb;
        }
        let r = srx.entry(class).or_insert_with(|| vec![0; vals.len()]);
        let t = stx.entry(class).or_insert_with(|| vec![0; vals.len()]);
        for (i, (rx, tx)) in vals.iter().enumerate() {
            if i < r.len() {
                r[i] += rx;
            }
            if i < t.len() {
                t[i] += tx;
            }
        }
        if let Some((rx, tx)) = vnstat_month(iface) {
            let e = month.entry(class).or_insert((0, 0));
            e.0 += rx;
            e.1 += tx;
        }
    }
    let cls = |k: &str| -> Value {
        totals
            .get(k)
            .map(|(rx, tx, ifs)| json!({ "rx_bytes": rx, "tx_bytes": tx, "interfaces": ifs }))
            .unwrap_or(Value::Null)
    };
    let mon = |k: &str| -> Value {
        month
            .get(k)
            .map(|(rx, tx)| json!({ "rx_bytes": rx, "tx_bytes": tx }))
            .unwrap_or(Value::Null)
    };
    Some(json!({
        "source": "vnstat",
        "period": period,
        "since": Value::Null,
        "cellular": cls("cellular"),
        "wifi": cls("wifi"),
        "usb": cls("usb"),
        "labels": labels,
        "series": {
            "cellular_rx": srx.get("cellular").cloned().unwrap_or_default(),
            "cellular_tx": stx.get("cellular").cloned().unwrap_or_default(),
            "wifi_rx": srx.get("wifi").cloned().unwrap_or_default(),
            "wifi_tx": stx.get("wifi").cloned().unwrap_or_default(),
        },
        "month": {
            "cellular": mon("cellular"),
            "wifi": mon("wifi"),
            "usb": mon("usb"),
        }
    }))
}
fn usage_proc() -> Value {
    let rows = read("/proc/net/dev")
        .map(|t| proc_net_dev(&t))
        .unwrap_or_default();
    let mut totals: BTreeMap<&'static str, (i64, i64, Vec<String>)> = BTreeMap::new();
    for (name, rx, tx) in rows {
        let class = iface_class(&name);
        if class == "other" {
            continue;
        }
        let e = totals.entry(class).or_insert((0, 0, Vec::new()));
        e.0 += rx;
        e.1 += tx;
        e.2.push(name);
    }
    let cls = |k: &str| -> Value {
        totals
            .get(k)
            .map(|(rx, tx, ifs)| json!({ "rx_bytes": rx, "tx_bytes": tx, "interfaces": ifs }))
            .unwrap_or(Value::Null)
    };
    json!({
        "source": "proc_net_dev",
        "since": "boot",
        "cellular": cls("cellular"),
        "wifi": cls("wifi"),
        "usb": cls("usb"),
        "labels": [],
        "series": { "cellular_rx": [], "cellular_tx": [], "wifi_rx": [], "wifi_tx": [] },
        "month": { "cellular": Value::Null, "wifi": Value::Null, "usb": Value::Null }
    })
}
fn get_usage(i: &Value) -> Value {
    let period = match i["period"].as_str().unwrap_or("month") {
        "day" | "d" | "today" => "day",
        "week" | "w" => "week",
        _ => "month",
    };
    let mut out = usage_vnstat(period).unwrap_or_else(|| {
        let mut p = usage_proc();
        p["period"] = json!(period);
        p
    });
    // Quota comes from the package's own UCI; used_gb only when a real month
    // total exists, otherwise null (never a guess).
    let quota_gb = uci_str("wayne_dash.global.monthly_quota_gb").and_then(|s| s.parse::<f64>().ok());
    let month_rx = out
        .pointer("/month/cellular/rx_bytes")
        .and_then(Value::as_i64);
    let month_tx = out
        .pointer("/month/cellular/tx_bytes")
        .and_then(Value::as_i64);
    let used = month_rx.zip(month_tx).map(|(rx, tx)| rx + tx);
    if let Value::Object(m) = &mut out {
        m.insert(
            "quota".into(),
            json!({
                "monthly_gb": quota_gb,
                "used_gb": used.map(|b| b as f64 / 1e9),
                "pct": match (quota_gb, used) {
                    (Some(q), Some(b)) if q > 0.0 => Some(b as f64 / 1e9 / q * 100.0),
                    _ => None
                },
                "source": if used.is_some() { "vnstat_month" } else { "unavailable" }
            }),
        );
        m.insert("ok".into(), json!(true));
    }
    out
}

// #### Explanation: switch the data SIM by moving the UIM primary-GW provisioning
// session to the other slot. Guards, order and readback mirror the audited
// dashboard: a second present USIM is required, the bearer is dropped first, and
// success is only claimed after the provisioning mapping reads back.
fn modem_enable() -> bool {
    run("mmcli", &["-m", "any", "--enable"]).is_some()
}

// #### Explanation: after a UIM provisioning move the Q6 can sit in DMS
// 'shutting-down' for tens of seconds. A single `mmcli --enable` then fails,
// switch_sim() reported modem_reenable_failed, and the background recovery
// re-ran the boot gate, which activates slot 1 unconditionally — so the switch
// silently reverted to the original SIM (observed on device 2026-12-17:
// switch said "moved to slot 2 ... verified", then Primary GW was back on
// slot 1 after recovery). Retry with a bounded loop and re-arm DMS between
// attempts, and only declare failure once the modem object really is gone.
fn modem_enable_retry(attempts: u32) -> bool {
    for n in 0..attempts {
        let _ = dms_revive();
        let _ = run("mmcli", &["-m", "any", "--enable"]);
        if let Some(m) = mm(&[]) {
            let state = m
                .pointer("/modem/generic/state")
                .and_then(Value::as_str)
                .unwrap_or("");
            if matches!(state, "enabled" | "searching" | "registered" | "connected") {
                return true;
            }
        }
        if n + 1 < attempts {
            std::thread::sleep(Duration::from_secs(3));
        }
    }
    false
}

// #### Explanation: ModemManager leaves the modem 'disabled' after a UIM
// provisioning change, and also after a refused one. That is what produced the
// reported "no network at all": the switch left the modem down, airplane mode
// then saved modem:false, and turning airplane off restored nothing. Always
// re-enable, then report the switch result honestly.
// #### Explanation: the re-enable is bounded, and a failure starts the recovery
// in the background instead of handing the user a manual reboot. `mmcli --enable`
// cannot succeed in-process when the Q6 is gone; the recovery path reloads the
// modem subsystem, which takes tens of seconds and must never run inside an rpcd
// call (it would stall every other telemetry method).
fn spawn_recovery() {
    let _ = Command::new("sh")
        .arg("-c")
        .arg("/usr/libexec/rpcd/wayne.telemetry recover >/dev/null 2>&1 &")
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn();
}
fn switch_sim(i: &Value) -> Value {
    let out = switch_sim_inner(i);
    // The UIM move leaves the Q6 in DMS shutting-down; a single --enable is not
    // enough. Retry with DMS re-arm so the recovery path (which re-activates
    // slot 1 and would silently undo the switch) stays a last resort.
    let back = modem_enable_retry(8);
    if !back {
        spawn_recovery();
        return json!({
            "ok": false,
            "error": "modem_reenable_failed",
            "detail": "The SIM is switched and saved, but the modem did not come back in place. Recovery is running; if it does not return, reboot the device to bring it up on the new SIM.",
            "recovery": "background",
            "switch": out
        });
    }
    // Re-drive netifd so mobile data comes back on the new SIM without the user
    // having to toggle anything.
    let _ = run("ubus", &["call", "network.interface.wwan", "up"]);
    out
}

fn switch_sim_inner(i: &Value) -> Value {
    if i["confirmation"].as_str() != Some(SIM_CONFIRM) {
        return fail("confirmation_required");
    }
    let want_slot = i["sim"].as_i64().unwrap_or(0);
    let Some(modem) = mm(&[]) else {
        return fail("modem_unavailable");
    };
    let Some(dev) = qrtr_device(&Some(modem.clone())) else {
        return fail("modem_port_unavailable");
    };
    let Some(text) = run("qmicli", &["-d", &dev, "--uim-get-card-status"]) else {
        return fail("uim_status_unavailable");
    };
    let sim = parse_uim(&text);
    let usable: Vec<(i64, String)> = sim
        .slots
        .iter()
        .filter(|s| s.card_state.as_deref() == Some("present"))
        .filter_map(|s| usim_aid(s).map(|aid| (s.slot, aid.to_string())))
        .collect();
    if usable.len() < 2 {
        return fail_detail(
            "second_usim_required",
            &format!("only {} slot holds a readable USIM", usable.len()),
        );
    }
    let from = sim.primary_gw_slot;
    let from_aid = from
        .and_then(|s| sim.slots.iter().find(|x| x.slot == s))
        .and_then(usim_aid)
        .map(|a| a.to_string());
    let target = if want_slot > 0 {
        usable.iter().find(|(s, _)| *s == want_slot).cloned()
    } else {
        usable.iter().find(|(s, _)| Some(*s) != from).cloned()
    };
    let Some((to_slot, to_aid)) = target else {
        return fail("no_alternate_slot");
    };
    if Some(to_slot) == from {
        return fail("already_on_slot");
    }
    let connected = modem.pointer("/modem/generic/state").and_then(Value::as_str) == Some("connected");
    if connected && run("/usr/lib/wayne/wayne-modem-ctl.sh", &["disconnect"]).is_none() {
        if run("mmcli", &["-m", "any", "--simple-disconnect"]).is_none() {
            return fail("disconnect_failed");
        }
    }
    // Quiesce ModemManager OFF the device for the whole change. The UIM
    // provisioning move is issued only while MM is stopped, so it cannot poll
    // UIM/qrtr while the session is mid-flight (the observed crash chain: MM
    // polling during the move -> modem firmware fatal -> SSR -> IPA use-after-free
    // panic). If MM cannot be stopped and verified stopped, refuse the switch.
    let was_running = modemmanager_running();
    let mut stopped = false;
    if was_running {
        let _ = run(MODEM_MM_INIT, &["stop"]);
        for _ in 0..15 {
            if !modemmanager_running() {
                stopped = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
    }
    if !uim_change_allowed(was_running, stopped) {
        let _ = run(MODEM_MM_INIT, &["start"]);
        return json!({
            "ok": false,
            "error": "mm_quiesce_failed",
            "detail": "ModemManager did not stop; refusing the SIM switch to avoid a modem crash.",
        });
    }
    let session = format!(
        "session-type={SIM_SESSION_TYPE},activate=yes,slot={to_slot},aid={to_aid}"
    );
    if run("qmicli", &["-d", &dev, "--uim-change-provisioning-session", &session]).is_none() {
        let _ = run(MODEM_MM_INIT, &["start"]);
        if connected {
            modem_connect();
        }
        return fail("switch_refused");
    }
    // Invalidate the radio collector cache, then wait for the target slot to
    // actually carry a ready USIM. The QMI session is accepted immediately but
    // the card may never initialise; leaving the primary GW pointing at a dead
    // slot costs the modem its SIM and ModemManager reports 'failed'.
    let _ = fs::remove_file("/var/run/wayne-radio/sim.json");
    let _ = fs::remove_file("/var/run/wayne-radio/status.json");
    let mut applied = false;
    let mut last_slot = None;
    for _ in 0..SIM_READY_TIMEOUT_S {
        if let Some(u) = run("qmicli", &["-d", &dev, "--uim-get-card-status"]).map(|t| parse_uim(&t)) {
            last_slot = u.primary_gw_slot;
            if u.primary_gw_slot == Some(to_slot)
                && u.slots.iter().any(|s| s.slot == to_slot && usim_ready(s))
            {
                applied = true;
                break;
            }
        }
        std::thread::sleep(std::time::Duration::from_secs(1));
    }
    if !applied {
        restore_session(&dev, from, from_aid.as_deref());
        if let (Some(f), Some(fa)) = (from, from_aid.as_deref()) {
            // Reboot must also undo a failed move, not re-activate the target.
            persist_sim_slot(f, fa);
        }
        // Bring the modem back under MM. Prefer the cold, verified recovery
        // sequence; if it cannot complete, report it instead of claiming done.
        let recovered = match recover_modem() {
            Ok(()) => {
                let _ = modem_enable();
                if connected {
                    modem_connect();
                }
                true
            }
            Err(e) => {
                if connected {
                    modem_connect();
                }
                !matches!(e, "modem_needs_cold_reboot")
            }
        };
        if !recovered {
            return json!({
                "ok": false,
                "error": "modem_needs_cold_reboot",
                "detail": "The SIM switch could not be applied and the modem could not be recovered in place. A cold reboot is required to restore the modem.",
                "switch_error": "target_sim_not_ready",
            });
        }
        return fail_detail(
            "target_sim_not_ready",
            &format!(
                "slot {to_slot} never reported a ready USIM (primary GW read back as {}); previous slot restored",
                last_slot.map_or("unknown".into(), |v| v.to_string())
            ),
        );
    }
    // Release the quiesce guard: restart MM, re-enable, then reconnect.
    if !ensure_mm_started() {
        return json!({
            "ok": false,
            "error": "modem_needs_cold_reboot",
            "detail": "The SIM switched but ModemManager did not come back in place; a cold reboot is required.",
        });
    }
    let _ = modem_enable();
    let reconnected = if connected { modem_connect() } else { false };
    // Verified move: remember it so the boot gate re-activates the same slot.
    persist_sim_slot(to_slot, &to_aid);
    json!({
        "ok": true, "verified": true, "from_slot": from, "to_slot": to_slot,
        "reconnected": reconnected,
        "detail": format!(
            "Data SIM moved to slot {to_slot} (was slot {}). Provisioning read back. {}",
            from.map_or("?".into(), |v| v.to_string()),
            if reconnected { "Mobile data is reconnecting on the new SIM." } else { "Reconnect mobile data to use the new SIM." }
        )
    })
}

// #### Explanation: airplane mode. The pre-change radio state is journaled to
// /var/run/wayne-dashboard-airplane.json before the first write, so a partial
// failure always has an explicit restore path; the schema is the same one
// luci-app-wayne-dashboard writes, so either UI can turn it off.
fn airplane_state() -> Option<Value> {
    serde_json::from_str(&read(AIRPLANE_STATE)?).ok()
}
fn set_airplane(i: &Value) -> Value {
    if i["confirmation"].as_str() != Some(AIRPLANE_CONFIRM) {
        return fail("confirmation_required");
    }
    let Some(on) = i["state"].as_bool() else {
        return fail("invalid_arguments");
    };
    if on {
        if airplane_state().is_some() {
            return fail("airplane_already_requested");
        }
        let Some(modem) = mm(&[]) else {
            return fail("modem_unavailable");
        };
        let state = modem
            .pointer("/modem/generic/state")
            .and_then(Value::as_str)
            .unwrap_or("unknown")
            .to_string();
        let Some(wireless) = wireless_status() else {
            return fail("wireless_status_unavailable");
        };
        let list = radios(&wireless);
        let (bt_supported, bt_enabled) = bluetooth();
        let mut saved_radios = Vec::new();
        for (name, up, pending) in &list {
            if *up {
                saved_radios.push(json!({ "name": name, "up": up, "pending": pending }));
            }
        }
        let saved = json!({
            // Always restore the modem: ModemManager leaves it 'disabled' after
            // a failed SIM switch, and saving false here stranded the device
            // with no network at all once airplane mode was turned back off.
            "modem": true,
            "data": state == "connected",
            "radios": saved_radios,
            "bluetooth": if bt_supported { json!(bt_enabled) } else { Value::Null }
        });
        if fs::write(AIRPLANE_STATE, saved.to_string()).is_err() {
            return fail("airplane_state_unwritable");
        }
        let mut errors: Vec<String> = Vec::new();
        // netifd re-enables a disabled modem while the wwan interface is up, so
        // a bare `mmcli --disable` left the modem connected (measured on device
        // 2026-12-22). Take the interface down first - the proto's teardown
        // disconnects the bearer and disables the modem - then confirm the
        // modem is really off. Wi-Fi is never touched here on purpose.
        let _ = run("ubus", &["call", "network.interface.wwan", "down"]);
        for _ in 0..15 {
            let up = run("ubus", &["call", "network.interface.wwan", "status"])
                .map(|s| s.contains("\"up\": true"))
                .unwrap_or(false);
            if !up {
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
        let modem_state = || {
            mm(&[])
                .and_then(|m| {
                    m.pointer("/modem/generic/state")
                        .and_then(Value::as_str)
                        .map(String::from)
                })
                .unwrap_or_default()
        };
        if !matches!(modem_state().as_str(), "disabled" | "disabling") {
            if run("mmcli", &["-m", "any", "--disable"]).is_none() {
                errors.push("modem_disable_failed".into());
            }
        }
        let mut modem_off = false;
        for _ in 0..10 {
            if matches!(modem_state().as_str(), "disabled" | "disabling") {
                modem_off = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
        if !modem_off {
            errors.push("modem_still_enabled".into());
        }
        // Wi-Fi deliberately stays up in airplane mode: this is a pocket router,
        // and taking the AP down only locks the owner out of their own device.
        // Only the modem and Bluetooth go off.
        if bt_supported && bt_enabled == Some(true) && !bluetooth_set(false) {
            errors.push("bluetooth_disable_failed".into());
        }
        if !errors.is_empty() {
            return json!({ "ok": false, "error": "airplane_partial", "errors": errors,
                           "detail": "Radios requested off but not all confirmed; the restore state is saved." });
        }
        return json!({ "ok": true, "pending": true,
                       "detail": "Radios requested off. Check the live states; USB management stays available." });
    }
    let Some(saved) = airplane_state() else {
        return fail("no_airplane_state");
    };
    let mut errors: Vec<String> = Vec::new();
    if saved["modem"].as_bool() == Some(true) {
        // MM `--enable` cannot revive a Q6 that MM itself left in DMS
        // `shutting-down`/`low-power`; that is the reported `modem_reenable_failed`
        // and it left the phone with no modem until a power cycle. Put the
        // operating mode back to online first, then ask MM to enable.
        let _ = dms_revive();
        if run("mmcli", &["-m", "any", "--enable"]).is_none() {
            errors.push("modem_enable_failed".into());
        }
    }
    for r in saved["radios"].as_array().cloned().unwrap_or_default() {
        if let Some(name) = r["name"].as_str() {
            if !wireless_set(name, true) {
                errors.push(format!("wifi_up_failed:{name}"));
            }
        }
    }
    if saved["bluetooth"].as_bool() == Some(true) && !bluetooth_set(true) {
        errors.push("bluetooth_enable_failed".into());
    }
    if !errors.is_empty() {
        return json!({ "ok": false, "error": "airplane_restore_partial", "errors": errors,
                       "detail": "Restore state kept so the remaining radios can be restored." });
    }
    let _ = fs::remove_file(AIRPLANE_STATE);
    let data = if saved["data"].as_bool() == Some(true) {
        // Bringing the netifd interface up is what reconnects: the proto's
        // setup enables the modem, waits for registration and connects the
        // bearer. Fall back to poking the data connection only if netifd does
        // not get there in time.
        let _ = run("ubus", &["call", "network.interface.wwan", "up"]);
        let mut up = false;
        for _ in 0..30 {
            let s = run("ubus", &["call", "network.interface.wwan", "status"]).unwrap_or_default();
            if s.contains("\"up\": true") {
                up = true;
                break;
            }
            std::thread::sleep(std::time::Duration::from_secs(1));
        }
        if up {
            Some(true)
        } else {
            Some(modem_connect())
        }
    } else {
        None
    };
    json!({ "ok": true, "pending": true, "data_restored": data,
            "detail": "Previous radio states requested. Wi-Fi and LTE registration may take a moment." })
}

// #### Explanation: network-mode lock. MM 1.22 only offers
// '--set-allowed-modes' + '--set-preferred-mode'; the result is read back from
// the same `mmcli -m any` block the status uses, never assumed.
fn current_modes() -> Option<String> {
    let text = run("mmcli", &["-m", "any"])?;
    text.lines()
        .find(|l| l.contains("current: allowed:"))
        .and_then(|l| l.split("current:").nth(1))
        .map(|s| s.trim().to_string())
}

fn set_network_mode(i: &Value) -> Value {
    if i["confirmation"].as_str() != Some(NETMODE_CONFIRM) {
        return fail("confirmation_required");
    }
    let preset = i["preset"].as_str().unwrap_or("");
    let (allowed, preferred) = match preset {
        "lte_only" => ("4g", "4g"),
        "lte_3g" => ("3g,4g", "4g"),
        "auto" => ("2g,3g,4g", "4g"),
        "3g_2g" => ("2g,3g", "3g"),
        "gsm_only" => ("2g", "2g"),
        _ => return fail("invalid_preset"),
    };
    let a = format!("--set-allowed-modes={allowed}");
    let p = format!("--set-preferred-mode={preferred}");
    if run("mmcli", &["-m", "any", a.as_str(), p.as_str()]).is_none() {
        return fail("mode_not_applied");
    }
    json!({ "ok": true, "mode": current_modes(),
            "detail": format!("Allowed modes {allowed}, preferred {preferred}. The modem re-registers.") })
}

// #### Explanation: the band/mode persistence switch. The durable source of
// intent is UCI (wayne-radio.main.reapply_boot), which the device-qualified
// boot helper /usr/lib/wayne/wayne-radio-boot honours at preconnect. This writes
// the UCI flag with a confirmation token and reads it back; the modem's own NV
// persistence is unverified, so nothing beyond the UCI flag is claimed.
// The decision logic is a pure function so the write+readback path is covered
// by a unit test without a uci binary.
fn radio_policy_value(i: &Value) -> Option<&'static str> {
    if i["confirmation"].as_str() != Some(RADIO_POLICY_CONFIRM) {
        return None;
    }
    match i["reapply_boot"].as_bool() {
        Some(true) => Some("1"),
        Some(false) => Some("0"),
        None => None,
    }
}
// #### Explanation: the APN is what the modem dials. The dashboard used to
// show it read-only and the old modem.js form wrote wayne-modem.main.apn, a key
// netifd never reads. Write the two keys that matter - network.wwan.apn (the
// modemmanager proto reads this) and wayne_dash.global.apn (what the UI shows)
// - commit, and read both back before claiming success.
const APN_CONFIRM: &str = "confirm-apn";

fn valid_apn(s: &str) -> bool {
    !s.is_empty()
        && s.len() <= 100
        && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-' || b == b'_')
}

fn set_apn(i: &Value) -> Value {
    if i["confirmation"].as_str() != Some(APN_CONFIRM) {
        return fail("confirmation_required");
    }
    let apn = i["apn"].as_str().unwrap_or("").trim();
    if !valid_apn(apn) {
        return fail("invalid_apn");
    }
    if run("uci", &["set", &format!("network.wwan.apn={apn}")]).is_none() {
        return fail("uci_set_failed");
    }
    if run("uci", &["set", &format!("wayne_dash.global.apn={apn}")]).is_none() {
        return fail("uci_set_failed");
    }
    if run("uci", &["commit", "network"]).is_none() || run("uci", &["commit", "wayne_dash"]).is_none() {
        return fail("uci_commit_failed");
    }
    let wwan = uci_str("network.wwan.apn");
    let dash = uci_str("wayne_dash.global.apn");
    let ok = wwan.as_deref() == Some(apn) && dash.as_deref() == Some(apn);
    json!({
        "ok": ok,
        "apn": wwan,
        "detail": if ok {
            "APN saved. Reconnect mobile data to use it."
        } else {
            "UCI write did not read back the requested value"
        }
    })
}

fn set_radio_policy(i: &Value) -> Value {
    let Some(want) = radio_policy_value(i) else {
        return fail(if i["confirmation"].as_str() != Some(RADIO_POLICY_CONFIRM) {
            "confirmation_required"
        } else {
            "invalid_arguments"
        });
    };
    // The UCI config is in this package's conffiles, so `uci set` on it is the
    // sanctioned write path; only the key we own is ever touched.
    if run("uci", &["set", &format!("wayne-radio.main.reapply_boot={want}")]).is_none() {
        return fail("uci_set_failed");
    }
    if run("uci", &["commit", "wayne-radio"]).is_none() {
        return fail("uci_commit_failed");
    }
    let readback = uci_str("wayne-radio.main.reapply_boot");
    let ok = readback.as_deref() == Some(want);
    let on = want == "1";
    json!({
        "ok": ok,
        "reapply_boot": readback.as_deref() == Some("1"),
        "detail": if ok {
            if on {
                "Keep band/mode after reboot: ON. The saved policy is re-applied at boot after the modem registers (network confirm only; the modem's own NV persistence is not verified)."
            } else {
                "Keep band/mode after reboot: OFF. The saved policy is kept but is not re-applied at boot."
            }
        } else {
            "UCI write did not read back the requested value"
        }
    })
}

// #### Explanation: reboot / power off from Quick Actions. The command runs
// detached so the reply reaches the browser before the device goes down.
fn power_action(i: &Value) -> Value {
    if i["confirmation"].as_str() != Some(POWER_CONFIRM) {
        return fail("confirmation_required");
    }
    let cmd = match i["action"].as_str() {
        Some("reboot") => "sleep 3; sync; /sbin/reboot",
        Some("poweroff") => "sleep 3; sync; /sbin/poweroff",
        _ => return fail("invalid_action"),
    };
    match std::process::Command::new("/bin/sh").arg("-c").arg(cmd).spawn() {
        Ok(_) => json!({ "ok": true, "pending": true,
                         "detail": "The device is going down; this page will lose its connection." }),
        Err(_) => fail("spawn_failed"),
    }
}

fn main() {
    let a: Vec<String> = env::args().skip(1).collect();
    match a.first().map(String::as_str) {
        Some("daemon") => daemon(),
        Some("restore") => restore(),
        // Detached recovery: reload the modem subsystem and re-arm ModemManager
        // after a switch left the modem down. Started by switch_sim, never by an
        // rpcd call, so its long waits cannot stall the ubus object.
        Some("recover") => {
            let _ = recover_modem();
        }
        Some("list") => println!(
            "{}",
            json!({
                "get_all": {},
                "get_bands": {},
                "get_power_policy": {},
                "get_usage": { "period": "s" },
                "set_flash": { "target": "s", "state": true },
                "switch_sim": { "sim": 1, "confirmation": "s" },
                "restart_modem": {},
                "set_airplane": { "state": true, "confirmation": "s" },
                "set_power_policy": { "charge_limit_enabled": true, "stop_charging_pct": 1,
                                      "low_battery_shutdown_enabled": true, "shutdown_pct": 1 },
                "set_allowed_bands": { "bands": [] },
                "set_network_mode": { "preset": "s", "confirmation": "s" },
                "set_radio_policy": { "reapply_boot": true, "confirmation": "s" },
                "set_apn": { "apn": "s", "confirmation": "s" },
                "power_action": { "action": "s", "confirmation": "s" }
            })
        ),
        Some("call") => {
            let mut s = String::new();
            let _ = io::stdin().read_to_string(&mut s);
            let i: Value = serde_json::from_str(&s).unwrap_or_else(|_| json!({}));
            let out = match a.get(1).map(String::as_str) {
                Some("get_all") => get_all(),
                Some("get_bands") => get_bands(),
                Some("get_power_policy") => policy_json(),
                Some("get_usage") => get_usage(&i),
                Some("set_power_policy") => set_policy(&i),
                Some("set_allowed_bands") => set_bands(&i),
                Some("set_flash") => set_flash(&i),
                Some("switch_sim") => switch_sim(&i),
                Some("restart_modem") => restart_modem(),
                Some("set_airplane") => set_airplane(&i),
                Some("set_network_mode") => set_network_mode(&i),
                Some("set_radio_policy") => set_radio_policy(&i),
                Some("set_apn") => set_apn(&i),
                Some("power_action") => power_action(&i),
                _ => fail("unknown_method"),
            };
            println!("{out}");
        }
        _ => eprintln!("usage: list | call <method> | daemon | restore | recover"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // Captured from `qmicli -d qrtr://0 --uim-get-card-status` on the device.
    const UIM: &str = "[qrtr://0] Successfully got card status\n\
Provisioning applications:\n\
\tPrimary GW:   slot '1', application '1'\n\
\tPrimary 1X:   session doesn't exist\n\
Slot [1]:\n\
\tCard state: 'present'\n\
\tApplication [1]:\n\
\t\tApplication type:  'usim (2)'\n\
\t\tApplication state: 'ready'\n\
\t\tApplication ID:\n\
\t\t\tA0:00:00:00:87:10:02:F2:30:FF:01:89:07:02:00:00\n\
\tApplication [2]:\n\
\t\tApplication type:  'isim (5)'\n\
\t\tApplication state: 'detected'\n\
\t\tApplication ID:\n\
\t\t\tA0:00:00:00:87:10:04:F2:30:FF:01:89:07:02:00:00\n\
Slot [2]:\n\
\tCard state: 'present'\n\
\tApplication [1]:\n\
\t\tApplication type:  'usim (2)'\n\
\t\tApplication state: 'detected'\n\
\t\tApplication ID:\n\
\t\t\tA0:00:00:00:87:10:02:FF:86:11:04:89:FF:FF:FF:FF\n";

    #[test]
    fn uim_parses_two_slots() {
        let u = parse_uim(UIM);
        assert_eq!(u.primary_gw_slot, Some(1));
        assert_eq!(u.slots.len(), 2);
        assert_eq!(u.slots[0].card_state.as_deref(), Some("present"));
        assert_eq!(
            usim_aid(&u.slots[0]),
            Some("A0000000871002F230FF018907020000")
        );
        assert_eq!(usim_aid(&u.slots[1]), Some("A0000000871002FF86110489FFFFFFFF"));
        assert_eq!(u.slots[0].apps[1].kind.as_deref(), Some("isim"));
    }

    #[test]
    fn uim_slot_state_separates_ready_from_detected() {
        let u = parse_uim(UIM);
        assert_eq!(u.slots[0].apps[0].state.as_deref(), Some("ready"));
        assert!(usim_ready(&u.slots[0]));
        // Slot 2 answers with an application but never initialises: switching
        // the primary GW there is what left the modem without a SIM.
        assert_eq!(u.slots[1].apps[0].state.as_deref(), Some("detected"));
        assert!(!usim_ready(&u.slots[1]));
    }

    #[test]
    fn qrtr_device_needs_the_modem_json() {
        // qrtr_device(&None) bails on the modem pointer, so every caller must
        // pass the modem value; passing None silently disables the sample.
        assert_eq!(qrtr_device(&None), None);
    }

    #[test]
    fn capability_needs_two_usable_usims_and_reports_the_active_slot() {
        let mut c = json!({
            "primary_gw_slot": 1,
            "sample_uptime": 0.0,
            "slots": [
                { "slot": 1, "card_state": "present",
                  "applications": [{ "type": "usim", "aid": "A0000000871002" }] },
                { "slot": 2, "card_state": "present",
                  "applications": [{ "type": "usim", "aid": "A0000000871002FF86" }] }
            ]
        });
        let (slot, sw, _) = capability_from(&c);
        assert_eq!(slot, Some(1));
        assert!(sw);
        // A slot with no AID is not usable: the switch would land on no SIM.
        c["slots"][1]["applications"] = json!([]);
        let (_, sw, _) = capability_from(&c);
        assert!(!sw);
    }

    #[test]
    fn cpu_zones_are_named_not_numbered() {
        assert!(cpu_zone("cpu"));
        assert!(cpu_zone("cpuss-0-usr"));
        assert!(cpu_zone("cpu-1-0-usr"));
        assert!(cpu_zone("cpuss-2"));
        assert!(!cpu_zone("cpuss-0-step"));
        assert!(!cpu_zone("pm660-tz"));
        assert!(!cpu_zone("gpu-usr"));
        assert!(!cpu_zone("battery"));
    }

    #[test]
    fn nas_signal_parses_lte_block() {
        let text = "[qrtr://0] Successfully got signal info\nLTE:\n\tRSSI: '-74 dBm'\n\
\tRSRQ: '-14 dB'\n\tRSRP: '-109 dBm'\n\tSNR: '2.8 dB'\n";
        let l = parse_nas_signal(text);
        assert_eq!(l.rssi, Some(-74.0));
        assert_eq!(l.rsrq, Some(-14.0));
        assert_eq!(l.rsrp, Some(-109.0));
        assert_eq!(l.snr, Some(2.8));
    }

    #[test]
    fn proc_net_dev_rows() {
        let text = "Inter-|   Receive |  Transmit\n face |bytes packets\n\
  rmnet_data0:  703739    5229    0    0    0     0          0         0  1706374    8151    0    0    0     0       0          0\n\
    wlan0: 2255411    9034    0    0    0     0          0         0  2547070    7520    0    5    0     0       0          0\n";
        let rows = proc_net_dev(text);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0], ("rmnet_data0".into(), 703739, 1706374));
        assert_eq!(iface_class("wlan0"), "wifi");
        assert_eq!(iface_class("usb0"), "usb");
    }

    // Shape of `vnstat --json` (vnstat 2.x schema: interfaces[].traffic.{total,hours,days,months}).
    #[test]
    fn vnstat_buckets_and_labels() {
        let v: Value = serde_json::from_str(
            r#"{"name":"rmnet_data0","traffic":{"total":{"rx":703739,"tx":1706374},
            "hours":[{"date":{"year":2026,"month":12,"day":14,"hour":21},"rx":10,"tx":20},
                     {"date":{"year":2026,"month":12,"day":14,"hour":22},"rx":30,"tx":40}],
            "days":[{"date":{"year":2026,"month":12,"day":13},"rx":1,"tx":2},
                    {"date":{"year":2026,"month":12,"day":14},"rx":3,"tx":4}],
            "months":[{"date":{"year":2026,"month":11},"rx":5,"tx":6},
                      {"date":{"year":2026,"month":12},"rx":7,"tx":8}]}}"#,
        )
        .unwrap();
        let (labels, vals) = vnstat_buckets(&v, "day");
        assert_eq!(labels, vec!["21h".to_string(), "22h".to_string()]);
        assert_eq!(vals, vec![(10, 20), (30, 40)]);
        let (labels, vals) = vnstat_buckets(&v, "week");
        assert_eq!(labels, vec!["12/13".to_string(), "12/14".to_string()]);
        assert_eq!(vals.len(), 2);
        let (_, vals) = vnstat_buckets(&v, "month");
        assert_eq!(vals, vec![(1, 2), (3, 4)]);
    }

    #[test]
    fn vnstat_month_falls_back_to_the_newest_day_bucket() {
        // A fresh vnstat database has days but no months entry; the Home card
        // must still show the current month instead of an empty ring.
        let v: Value = serde_json::from_str(
            r#"{"traffic":{"total":{"rx":999,"tx":999},
            "days":[{"date":{"year":2026,"month":11,"day":30},"rx":100,"tx":10},
                    {"date":{"year":2026,"month":12,"day":23},"rx":3,"tx":4},
                    {"date":{"year":2026,"month":12,"day":24},"rx":5,"tx":6}]}}"#,
        )
        .unwrap();
        assert_eq!(vnstat_month(&v), Some((8, 10)));
        // Once the months bucket exists it wins, including a real zero.
        let v: Value = serde_json::from_str(
            r#"{"traffic":{"days":[{"date":{"year":2026,"month":12,"day":24},"rx":5,"tx":6}],
            "months":[{"date":{"year":2026,"month":11},"rx":7,"tx":8}]}}"#,
        )
        .unwrap();
        assert_eq!(vnstat_month(&v), Some((7, 8)));
    }

    #[test]
    fn dhcp_lease_rows_keep_real_identity() {
        let row = parse_dhcp_lease("1800000000 a4:50:46:11:22:33 192.168.1.138 devhamid 01:aa:bb").unwrap();
        assert_eq!(row["mac"].as_str(), Some("a4:50:46:11:22:33"));
        assert_eq!(row["ip"].as_str(), Some("192.168.1.138"));
        assert_eq!(row["hostname"].as_str(), Some("devhamid"));
        assert_eq!(row["expires"], 1800000000i64);
        let unnamed = parse_dhcp_lease("1800000000 3C:5A:B4:44:55:66 192.168.1.141 *").unwrap();
        assert!(unnamed["hostname"].is_null());
        assert_eq!(unnamed["mac"].as_str(), Some("3c:5a:b4:44:55:66"));
        assert!(parse_dhcp_lease("not a lease").is_none());
    }

    #[test]
    fn df_rows() {
        let text = "Filesystem           1024-blocks    Used Available Capacity Mounted on\n\
/dev/mmcblk0p61        6022712    519524   5176300   9% /\n";
        let rows = parse_df(text);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].0, "/");
        assert_eq!(rows[0].1, 6022712 * 1024);
    }

    #[test]
    fn radio_policy_write_readback_path() {
        // Confirmation token required; anything else is refused.
        assert_eq!(radio_policy_value(&json!({"reapply_boot": true})), None);
        assert_eq!(
            radio_policy_value(&json!({"reapply_boot": true, "confirmation": "confirm-radio-policy"})),
            Some("1")
        );
        assert_eq!(
            radio_policy_value(&json!({"reapply_boot": false, "confirmation": "confirm-radio-policy"})),
            Some("0")
        );
        // Non-boolean value is refused.
        assert_eq!(
            radio_policy_value(&json!({"reapply_boot": "yes", "confirmation": "confirm-radio-policy"})),
            None
        );
    }

    #[test]
    fn airplane_on_never_disables_wifi() {
        // The airplane contract: ON = modem off + Bluetooth off, Wi-Fi untouched.
        // Scan only the ON branch: it runs from `fn set_airplane` to the restore
        // path, which legitimately calls wireless_set(name, true) to bring radios
        // back up. Slicing to the end of the function would include that restore
        // and fail for the wrong reason.
        let src = include_str!("main.rs");
        let start = src.find("fn set_airplane").expect("set_airplane");
        let end = src[start..]
            .find("let Some(saved) = airplane_state() else {")
            .map(|off| start + off)
            .expect("restore branch marker");
        let on_branch = &src[start..end];
        assert!(
            !on_branch.contains("wireless_set("),
            "airplane ON branch must not touch Wi-Fi radios: {on_branch}"
        );
        // No path may power a radio down. The needle is assembled at runtime:
        // a plain literal would appear in this file's own text, and
        // `src.contains(literal)` would then always be true.
        let needle = concat!("wireless_set(name, ", "false)");
        assert!(
            !src.contains(needle),
            "airplane restore must never power a radio down"
        );
    }

    #[test]
    fn uim_change_refused_when_mm_cannot_quiesce() {
        // MM was running and did not stop: the switch must be refused.
        assert!(!uim_change_allowed(true, false));
        // MM was running and stopped cleanly: allowed.
        assert!(uim_change_allowed(true, true));
        // MM was not running in the first place: allowed.
        assert!(uim_change_allowed(false, false));
    }

    #[test]
    fn recovery_declares_cold_reboot_when_no_paths() {
        // No modem-boot node and no rmtfs: no safe in-place recovery.
        assert!(!modem_recovery_possible(false));
    }

    #[test]
    fn dms_revive_is_needed_for_every_mode_but_online() {
        // The Q6 that killed the modem answered 'shutting-down'; MM cannot
        // recover that on its own, so the setter must run.
        assert!(dms_needs_online(Some("shutting-down")));
        assert!(dms_needs_online(Some("low-power")));
        assert!(dms_needs_online(Some("offline")));
        assert!(dms_needs_online(Some("persisting")));
        assert!(dms_needs_online(None), "unreadable mode must be retried");
        assert!(!dms_needs_online(Some("online")));
    }

    #[test]
    fn run_bounded_returns_output_of_a_fast_helper() {
        let out = run_bounded("sh", &["-c", "echo hello"], 2000);
        assert_eq!(out.as_deref(), Some("hello"));
    }

    #[test]
    fn run_bounded_kills_a_child_that_misses_its_deadline() {
        // This is the whole point of the helper: `mmcli` on a dead modem blocks
        // forever, and an unbounded child stalls the ubus object so every page
        // reads "wayne.telemetry did not answer".
        let started = Instant::now();
        let out = run_bounded("sh", &["-c", "sleep 30; echo late"], 300);
        let took = started.elapsed();
        assert!(out.is_none(), "a timed-out helper must report no value");
        assert!(
            took < Duration::from_secs(3),
            "the timeout must actually bound the wait, took {took:?}"
        );
    }

    #[test]
    fn run_bounded_reports_nothing_for_a_failing_helper() {
        assert!(run_bounded("sh", &["-c", "exit 7"], 2000).is_none());
    }

    #[test]
    fn sim_state_file_matches_the_boot_gate_format() {
        // wayne-uim-activate.c reads key=value lines ("slot=N", "aid=<hex>").
        let text = sim_state_text(2, "A0:00:00:00:87:10:02:F2:30:FF:01:89:07:02:00:00");
        assert_eq!(text.lines().next(), Some("slot=2"));
        assert!(text.lines().any(|l| l.starts_with("aid=A0:00:00:00:87:10:02:")));
        assert!(text.ends_with('\n'));
    }
}
