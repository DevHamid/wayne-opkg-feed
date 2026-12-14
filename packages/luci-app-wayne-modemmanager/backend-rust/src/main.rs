//! #### Explanation
//! One binary, three jobs:
//! - `list` / `call <method>`: rpcd plugin (ubus object `wayne.telemetry`)
//! - `daemon`: enforces the battery policy every 30 s (run by procd)
//! - `restore`: gives the charge current back (run when the service stops)
//! A value that cannot be read is returned as null, never invented.
use serde_json::{json, Value};
use std::{env, fs, io::{self, Read}, process::Command, thread, time::Duration};

const BAT: &str = "/sys/class/power_supply/battery";
const FCC_SAVE: &str = "/var/run/wayne_fcc";

// #### Explanation: small helpers for sysfs files and external commands.
fn read(p: &str) -> Option<String> { fs::read_to_string(p).ok().map(|s| s.trim().to_string()) }
fn num(p: &str) -> Option<i64> { read(p)?.parse().ok() }
fn bat(n: &str) -> Option<i64> { num(&format!("{BAT}/{n}")) }
fn run(bin: &str, args: &[&str]) -> Option<String> {
    let o = Command::new(bin).args(args).output().ok()?;
    if !o.status.success() { return None; }
    Some(String::from_utf8_lossy(&o.stdout).trim().to_string())
}
fn mm(args: &[&str]) -> Option<Value> {
    let mut a = vec!["-m", "any", "-J"];
    a.extend_from_slice(args);
    serde_json::from_str(&run("mmcli", &a)?).ok()
}
fn mm_num(v: &Option<Value>, path: &str) -> Option<f64> { v.as_ref()?.pointer(path)?.as_str()?.parse().ok() }

// #### Explanation: policy is stored in UCI (/etc/config/wayne_dash, section `power`).
struct Policy { limit_on: bool, stop: i64, shut_on: bool, shut: i64 }
fn uci(k: &str, d: i64) -> i64 {
    run("uci", &["-q", "get", &format!("wayne_dash.power.{k}")]).and_then(|s| s.parse().ok()).unwrap_or(d)
}
fn policy() -> Policy {
    Policy {
        limit_on: uci("limit_on", 0) == 1,
        stop: uci("stop", 90).clamp(50, 100),
        shut_on: uci("shut_on", 1) == 1,
        shut: uci("shut", 3).clamp(1, 20),
    }
}
fn policy_json() -> Value {
    let p = policy();
    json!({ "charge_limit_enabled": p.limit_on, "stop_charging_pct": p.stop,
            "low_battery_shutdown_enabled": p.shut_on, "shutdown_pct": p.shut,
            "inhibited": fs::metadata(FCC_SAVE).is_ok() })
}
fn set_policy(i: &Value) -> Value {
    let (Some(lon), Some(stop), Some(son), Some(shut)) = (
        i["charge_limit_enabled"].as_bool(), i["stop_charging_pct"].as_i64(),
        i["low_battery_shutdown_enabled"].as_bool(), i["shutdown_pct"].as_i64(),
    ) else { return fail("invalid_arguments") };
    if !(50..=100).contains(&stop) || !(1..=20).contains(&shut) { return fail("out_of_range"); }
    if run("uci", &["set", "wayne_dash.power=power"]).is_none() { return fail("uci_failed"); }
    for (k, v) in [("limit_on", lon as i64), ("stop", stop), ("shut_on", son as i64), ("shut", shut)] {
        if run("uci", &["set", &format!("wayne_dash.power.{k}={v}")]).is_none() { return fail("uci_failed"); }
    }
    if run("uci", &["commit", "wayne_dash"]).is_none() { return fail("uci_failed"); }
    apply_limit(&policy());
    json!({ "ok": true, "policy": policy_json() })
}

// #### Explanation: charge limit. PLACEHOLDER, verify on wayne that writing 0 to
// constant_charge_current_max really stops charging and that the old value restores.
fn fcc_path() -> String { format!("{BAT}/constant_charge_current_max") }
fn restore() {
    if let Some(v) = read(FCC_SAVE) {
        if fs::write(fcc_path(), v).is_ok() { let _ = fs::remove_file(FCC_SAVE); }
    }
}
fn apply_limit(p: &Policy) {
    let Some(cap) = bat("capacity") else { return restore() };
    if !p.limit_on || cap <= p.stop - 5 { return restore(); }
    // The charger driver may reset the current (e.g. on replug): inhibit again.
    if fs::metadata(FCC_SAVE).is_ok() {
        if bat("constant_charge_current_max").is_some_and(|v| v > 0) { let _ = fs::write(fcc_path(), "0"); }
    } else if cap >= p.stop {
        if let Some(old) = bat("constant_charge_current_max").filter(|v| *v > 0) {
            if fs::write(FCC_SAVE, old.to_string()).is_ok() && fs::write(fcc_path(), "0").is_err() {
                let _ = fs::remove_file(FCC_SAVE);
            }
        }
    }
}
// #### Explanation: shutdown needs two low readings in a row, USB absent, Discharging.
fn daemon() {
    let mut low = 0;
    loop {
        let p = policy();
        apply_limit(&p);
        let _ = run("mmcli", &["-m", "any", "--signal-setup=30"]);
        let critical = p.shut_on
            && bat("capacity").is_some_and(|c| c <= p.shut)
            && num("/sys/class/power_supply/usb/online") == Some(0)
            && read(&format!("{BAT}/status")).as_deref() == Some("Discharging");
        low = if critical { low + 1 } else { 0 };
        if low >= 2 { let _ = run("poweroff", &[]); }
        thread::sleep(Duration::from_secs(30));
    }
}

// #### Explanation: everything the UI polls.
fn get_all() -> Value {
    let sig = mm(&["--signal-get"]);
    let modem = mm(&[]);
    json!({
        "hostname": read("/proc/sys/kernel/hostname"),
        "battery": {
            "capacity": bat("capacity"),
            "status": read(&format!("{BAT}/status")),
            "current_ma": bat("current_now").map(|v| v / 1000),
            "voltage_mv": bat("voltage_now").map(|v| v / 1000),
            "temp_c": bat("temp").map(|v| v as f64 / 10.0),
            "cycle_count": bat("cycle_count"),
            "charge_counter_mah": bat("charge_counter").map(|v| v / 1000),
        },
        // PLACEHOLDER: confirm which thermal_zone is the CPU on this kernel
        "thermal": { "cpu_c": num("/sys/class/thermal/thermal_zone0/temp").map(|v| v as f64 / 1000.0) },
        "traffic": { "conntrack_active": num("/proc/sys/net/netfilter/nf_conntrack_count") },
        "cellular": { "signal": {
            "rsrp": mm_num(&sig, "/modem/signal/lte/rsrp"),
            "snr": mm_num(&sig, "/modem/signal/lte/snr"),
            "pct": mm_num(&modem, "/modem/generic/signal-quality/value"),
        } }
    })
}

// #### Explanation: band lists come from ModemManager; only supported names are accepted.
fn list_of(m: &Value, k: &str) -> Vec<String> {
    m.pointer(&format!("/modem/generic/{k}")).and_then(Value::as_array)
        .map(|a| a.iter().filter_map(|v| v.as_str().map(String::from)).collect()).unwrap_or_default()
}
fn get_bands() -> Value {
    match mm(&[]) {
        Some(m) => json!({ "ok": true, "supported": list_of(&m, "supported-bands"), "current": list_of(&m, "current-bands") }),
        None => fail("modem_unavailable"),
    }
}
fn set_bands(i: &Value) -> Value {
    let Some(m) = mm(&[]) else { return fail("modem_unavailable") };
    let ok = list_of(&m, "supported-bands");
    let want: Vec<&str> = i["bands"].as_array().map(|a| a.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
    if want.is_empty() || want.iter().any(|b| !ok.iter().any(|s| s == b)) { return fail("unsupported_band"); }
    match run("mmcli", &["-m", "any", &format!("--set-current-bands={}", want.join("|"))]) {
        Some(_) => json!({ "ok": true, "count": want.len() }),
        None => fail("mmcli_failed"),
    }
}

fn set_flash(i: &Value) -> Value {
    // PLACEHOLDER: verify LED names with `ls /sys/class/leds`
    let led = match i["target"].as_str() { Some("front") => "led:torch_1", Some("back") => "led:torch_0", _ => return fail("bad_target") };
    let Some(on) = i["state"].as_bool() else { return fail("invalid_arguments") };
    match fs::write(format!("/sys/class/leds/{led}/brightness"), if on { "1" } else { "0" }) {
        Ok(_) => json!({ "ok": true }),
        Err(_) => fail("led_write_failed"),
    }
}
fn fail(e: &str) -> Value { json!({ "ok": false, "error": e }) }

fn main() {
    let a: Vec<String> = env::args().skip(1).collect();
    match a.first().map(String::as_str) {
        Some("daemon") => daemon(),
        Some("restore") => restore(),
        Some("list") => println!("{}", json!({
            "get_all": {}, "get_bands": {}, "get_power_policy": {}, "get_usage": { "period": "s" },
            "set_flash": { "target": "s", "state": true }, "switch_sim": { "sim": 1 }, "set_airplane": { "state": true },
            "set_power_policy": { "charge_limit_enabled": true, "stop_charging_pct": 1,
                                  "low_battery_shutdown_enabled": true, "shutdown_pct": 1 },
            "set_allowed_bands": { "bands": [] }
        })),
        Some("call") => {
            let mut s = String::new();
            let _ = io::stdin().read_to_string(&mut s);
            let i: Value = serde_json::from_str(&s).unwrap_or_else(|_| json!({}));
            let out = match a.get(1).map(String::as_str) {
                Some("get_all") => get_all(),
                Some("get_bands") => get_bands(),
                Some("get_power_policy") => policy_json(),
                Some("set_power_policy") => set_policy(&i),
                Some("set_allowed_bands") => set_bands(&i),
                Some("set_flash") => set_flash(&i),
                // PLACEHOLDER: get_usage (vnstat), switch_sim, set_airplane
                _ => fail("not_implemented"),
            };
            println!("{out}");
        }
        _ => eprintln!("usage: list | call <method> | daemon | restore"),
    }
}
