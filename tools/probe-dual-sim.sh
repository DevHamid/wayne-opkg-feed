#!/bin/sh
# #### Explanation: Android's status bar can show a signal for both SIMs because
# its framework keeps two network registrations alive (DSDS). This port activates
# one UIM session at a time -- that is what the SIM switch moves -- so the app only
# has one signal to show. Before writing any per-slot signal code, this script
# collects the facts that decide whether the modem can hold a second registration:
#
#   * how many Modem objects ModemManager exposes (two modems = two registrations)
#   * what the SIM inventory says about each slot
#   * whether QMI NAS reports a serving system for the non-primary slot
#
# Run it on the phone (root) and paste the whole output back. Nothing here writes
# to the modem; every command is a read.

set -u
OUT=/tmp/wayne-dual-sim-probe.txt
: > "$OUT"

say() { printf '\n=== %s ===\n' "$1" | tee -a "$OUT"; }
run() { printf '$ %s\n' "$*" | tee -a "$OUT"; "$@" 2>&1 | tee -a "$OUT"; }

say "host"
run sh -c 'uname -a; cat /etc/openwrt_release 2>/dev/null | head -3'
run sh -c 'mmcli --version; qmicli --version'

say "1. ModemManager objects (more than one Modem means MM manages two registrations)"
run mmcli -L

say "2. Modem key-value dump (SIM slot fields, capabilities, own numbers)"
run sh -c 'mmcli -m any -K 2>&1 | grep -i "modem.generic\|sim\.\|slot\|primary\|multiplex" | head -40'

say "3. Full modem block (registration state and SIM path)"
run sh -c 'mmcli -m any 2>&1 | sed -n "1,60p"'

say "4. Every SIM object MM knows about"
run sh -c 'for s in $(mmcli -L 2>/dev/null | grep -o "SIM/[0-9]*" | cut -d/ -f2); do echo "--- SIM $s ---"; mmcli -s "$s" 2>&1 | head -20; done'

say "5. QMI device and UIM card status (both slots, primary GW slot)"
DEV=$(qmicli --device-list 2>/dev/null | grep -o '/dev/[^ ]*\|qrtr://[^ ]*' | head -1)
[ -z "${DEV:-}" ] && DEV=$(mmcli -m any -K 2>/dev/null | sed -n 's/.*modem.generic.ports.value\[[0-9]\+\].name *: *//p' | head -1)
printf 'device: %s\n' "${DEV:-unknown}" | tee -a "$OUT"
if [ -n "${DEV:-}" ]; then
  run qmicli -d "$DEV" --uim-get-card-status
  run qmicli -d "$DEV" --uim-get-slot-status 2>&1
fi

say "6. NAS: signal + serving system for the active subscription"
if [ -n "${DEV:-}" ]; then
  run qmicli -d "$DEV" --nas-get-signal-info
  run qmicli -d "$DEV" --nas-get-signal-strength
  run qmicli -d "$DEV" --nas-get-serving-system
  run qmicli -d "$DEV" --nas-get-system-info
fi

say "7. What the app itself reports (sims[] is what the tiles render)"
run sh -c 'ubus call wayne.telemetry get_all 2>/dev/null | tr "," "\n" | grep -A2 -i "sims\|sim_slot" | head -30'

say "8. Current SIM slot state file"
run sh -c 'cat /etc/wayne-sim-slot 2>/dev/null || echo "no state file"'

printf '\nSaved to %s\n' "$OUT"
