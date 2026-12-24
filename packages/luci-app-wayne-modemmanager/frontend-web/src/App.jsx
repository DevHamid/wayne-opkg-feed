// #### Explanation: root component. One timer polls the backend; every page reads
// the same snapshot plus the rolling window built from real samples. There is no
// seeded series anywhere: a sample only exists once the backend answered.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  callWayneRpc, getBoard, getIwinfoAssoc, getIwinfoDevices, getIwinfoInfo, getIwinfoScan,
  getNetworkInterfaces, getSystemInfo, getUci, isFixture, isLive,
} from './api/ubus';
import { buildView, wifiDevice } from './lib/view';
import { wifiChartMetrics } from './lib/wifiMetrics';
import { pushSample, rate, sumBy } from './lib/series';
import DuoRail, { ModemNavbarSection } from './components/DuoRail';
import HomePage from './pages/HomePage';
import UsagePage from './pages/UsagePage';
import CellularPage from './pages/CellularPage';
import WifiPage from './pages/WifiPage';
import BatteryPage from './pages/BatteryPage';
import StoragePage from './pages/StoragePage';
import SystemPage from './pages/SystemPage';
import ThermalPage from './pages/ThermalPage';
import { fmtDuration } from './lib/format';

// #### Explanation: 1.4 s live poll (the audited dashboard's cadence). The slower
// objects ride the same timer on a counter — there is no second interval.
const TICK_MS = 1400;

export default function App() {
  const [page, setPage] = useState('home');
  const [dark, setDark] = useState(false);
  const [clock, setClock] = useState(() => new Date().toTimeString().slice(0, 5));
  const [raw, setRaw] = useState({
    data: null, system: null, board: null, usage: null, ifaces: null,
    wifi: null, apn: null, lastAt: null, error: null,
  });
  const [samples, setSamples] = useState([]);
  const [notice, setNotice] = useState(null);
  const [flash, setFlash] = useState({ front: null, back: null });
  const [busy, setBusy] = useState(false);

  const ticks = useRef(0);
  const prev = useRef(null);
  const sysRef = useRef(null);
  const wifiRef = useRef(null);

  const view = useMemo(() => buildView({ ...raw, samples, live: isLive() }), [raw, samples]);

  const refreshSystem = useCallback(async () => {
    const r = await getSystemInfo();
    if (r) {
      sysRef.current = r;
      setRaw((x) => ({ ...x, system: r }));
    }
  }, []);

  const refreshWifi = useCallback(async () => {
    const devs = await getIwinfoDevices();
    const names = Array.isArray(devs?.devices) ? devs.devices : [];
    const out = [];
    for (const name of names) {
      const [info, assoc] = await Promise.all([getIwinfoInfo(name), getIwinfoAssoc(name)]);
      out.push(wifiDevice(info, assoc, name));
    }
    wifiRef.current = out;
    setRaw((x) => ({ ...x, wifi: { devices: out, scan: x.wifi?.scan ?? null } }));
  }, []);

  const refreshUsage = useCallback(async () => {
    const r = await callWayneRpc('get_usage', { period: 'month' });
    if (r) setRaw((x) => ({ ...x, usage: r }));
  }, []);

  const refreshIdentity = useCallback(async () => {
    const [board, ifaces, apn] = await Promise.all([
      getBoard(), getNetworkInterfaces(), getUci('wayne_dash', 'global', 'apn'),
    ]);
    setRaw((x) => ({
      ...x,
      board: board || x.board,
      ifaces: ifaces || x.ifaces,
      apn: apn?.value ?? x.apn,
    }));
  }, []);

  const tick = useCallback(async () => {
    const data = await callWayneRpc('get_all');
    ticks.current += 1;
    const n = ticks.current;
    if (n === 1 || n % 8 === 0) refreshSystem();
    // The chart sample is taken below, so the Wi-Fi refresh has to finish first:
    // otherwise every sample reads the previous assoclist and a fresh link shows
    // "collecting samples" for a whole poll window.
    if (n === 1 || n % 4 === 0) await refreshWifi();
    if (n === 2 || n % 20 === 0) refreshUsage();
    if (n === 1 || n % 12 === 0) refreshIdentity();
    if (!data) {
      setRaw((x) => ({ ...x, error: 'wayne.telemetry did not answer' }));
      return;
    }

    const t = Date.now();
    const p = prev.current;
    const dt = p ? t - p.t : 0;
    const cellRx = sumBy(data.interfaces, 'cellular', 'rx_bytes');
    const cellTx = sumBy(data.interfaces, 'cellular', 'tx_bytes');
    const wifiRx = sumBy(data.interfaces, 'wifi', 'rx_bytes');
    const wifiTx = sumBy(data.interfaces, 'wifi', 'tx_bytes');
    prev.current = { t, cellRx, cellTx, wifiRx, wifiTx };

    const sys = sysRef.current;
    const wifiMetrics = wifiChartMetrics(wifiRef.current || []);
    const b = data.battery || {};
    const sig = data.cellular?.signal || {};
    const volt = typeof b.voltage_mv === 'number' ? b.voltage_mv / 1000 : null;
    const cur = typeof b.current_ma === 'number' ? b.current_ma : null;

    setSamples((list) => pushSample(list, {
      t,
      rsrp: sig.rsrp ?? null,
      snr: sig.snr ?? null,
      sigPct: sig.pct ?? null,
      batPct: b.capacity ?? null,
      batCurr: cur,
      batVolt: volt,
      batTemp: b.temp_c ?? null,
      batPower: cur !== null && volt !== null ? Math.abs(cur * volt) / 1000 : null,
      chargeCounter: b.charge_counter_mah ?? null,
      load: Array.isArray(sys?.load) && typeof sys.load[0] === 'number' ? sys.load[0] / 65536 : null,
      memUsedB: data.memory?.used_bytes ?? null,
      swapUsedB: typeof sys?.swap?.total === 'number' && typeof sys?.swap?.free === 'number'
        ? sys.swap.total - sys.swap.free
        : null,
      cpuC: data.thermal?.cpu_c ?? null,
      batC: data.thermal?.bat_c ?? null,
      cellRxBps: rate(p?.cellRx, cellRx, dt),
      cellTxBps: rate(p?.cellTx, cellTx, dt),
      wifiRxBps: rate(p?.wifiRx, wifiRx, dt),
      wifiTxBps: rate(p?.wifiTx, wifiTx, dt),
      wifiSignal: wifiMetrics.signalDbm,
      wifiBitrate: wifiMetrics.expectedThroughputKbps,
    }));

    setRaw((x) => ({ ...x, data, lastAt: t, error: null }));
  }, [refreshIdentity, refreshSystem, refreshUsage, refreshWifi]);

  useEffect(() => {
    let stop = false;
    let inFlight = false;
    const run = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        await tick();
      } finally {
        inFlight = false;
      }
      if (stop) return;
      setClock(new Date().toTimeString().slice(0, 5));
    };
    run();
    const id = setInterval(run, TICK_MS);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [tick]);

  const runAction = async (fn, okText) => {
    setBusy(true);
    try {
      const r = await fn();
      setNotice(r?.ok ? { kind: 'ok', text: okText || r.detail || 'Applied.' } : { kind: 'err', text: `Not applied: ${r?.error || 'no answer from wayne.telemetry'}` });
      return r;
    } finally {
      setBusy(false);
    }
  };

  const onAirplane = () => runAction(
    () => callWayneRpc('set_airplane', { state: !view.airplane.requested, confirmation: 'confirm-airplane' }),
    view.airplane.requested ? 'Radio restore requested.' : 'Radios requested off; the saved state lets you turn them back on.',
  );

  const onFlash = (target) => runAction(async () => {
    const r = await callWayneRpc('set_flash', { target, state: flash[target] !== true });
    if (r?.ok) setFlash((f) => ({ ...f, [target]: r.on === true }));
    return r;
  }, `${target === 'front' ? 'Front' : 'Back'} torch toggled.`);

  // #### Explanation: the target slot is explicit and taken from the live
  // snapshot. The old toggle re-sent the same slot whenever the snapshot was
  // stale, and the backend answered 'already_on_slot' — which looked like a
  // stalled switch. A specific slot can also be picked on the Cellular page.
  const nextSimSlot = view.cell.simSlot === 1 ? 2 : 1;
  const switchSim = (slot) => runAction(
    () => callWayneRpc('switch_sim', { sim: slot, confirmation: 'confirm-sim-switch' }),
    `SIM ${slot} requested; the modem re-registers on that slot.`,
  );
  const onSim = () => switchSim(nextSimSlot);
  // A modem-subsystem restart also powers down wlan_pd (WLAN is a child of the
  // modem PD on this SoC): the WLAN firmware then rejects the WLFW capability
  // request (QMI INCOMPATIBLE_STATE, error 90), Wi-Fi stays off the air and the
  // IPA mux cannot be re-enabled until a full reboot. Recovery is a reboot.
  const restartModem = () => runAction(
    () => callWayneRpc('power_action', { action: 'reboot', confirmation: 'confirm-power' }),
    'Rebooting now to recover the modem and Wi-Fi; this page will disconnect.',
  );
  const powerAction = (action) => runAction(
    () => callWayneRpc('power_action', { action, confirmation: 'confirm-power' }),
    action === 'reboot' ? 'Rebooting now; this page will disconnect.' : 'Powering off now; this page will disconnect.',
  );

  const onScan = async () => {
    const dev = view.wifi.devices?.[0]?.name;
    if (!dev) return null;
    const r = await getIwinfoScan(dev);
    const list = Array.isArray(r?.results) ? r.results : null;
    setRaw((x) => ({ ...x, wifi: { ...(x.wifi || {}), devices: x.wifi?.devices || [], scan: list } }));
    return list;
  };

  const hostname = view.hostname || 'wayne';

  return (
    <div
      data-theme={dark ? 'dark' : 'light'}
      className="min-h-screen font-sans bg-cream dark:bg-obsidian text-[#1c1e22] dark:text-[#f4f5f7] transition-colors duration-300 overflow-x-hidden antialiased"
      style={{ '--duo-track': dark ? 'rgba(255,255,255,0.2)' : 'rgba(28,30,34,0.16)', '--duo-fg': dark ? '#f3f4f6' : '#2b2e34', '--glass-stroke': dark ? 'rgba(255,255,255,0.08)' : 'rgba(24,28,34,0.08)' }}
    >
      <div className="flex min-h-screen w-full max-w-[1440px] mx-auto pt-3 md:pt-[18px] pb-8 pl-3 md:pl-6 pr-[76px] md:pr-[110px]">
        <main className="flex-1 min-w-0 flex flex-col gap-5">
          <header className="flex items-center justify-between gap-3 px-1 py-1.5 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="w-10 h-10 rounded-full bg-brandGreen grid place-items-center shrink-0 shadow-[0_8px_18px_rgba(22,184,100,0.32)]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.2" strokeLinecap="round">
                  <circle cx="9" cy="10" r="1" fill="#111" /><circle cx="15" cy="10" r="1" fill="#111" /><path d="M8.5 14.5c1.2 1.5 5.8 1.5 7 0" />
                </svg>
              </div>
              <span className="text-2xl font-extrabold tracking-tight">{hostname}</span>
              <ModemNavbarSection hostname={hostname} activePage={page} onNavigate={setPage} />
            </div>

            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/90 dark:border-white/15 bg-white/75 dark:bg-[#181b22]/70 backdrop-blur-xl text-[13px] font-semibold shadow-sm">
                {view.uptimeS === null ? 'Up —' : `Up ${fmtDuration(view.uptimeS)}`}
              </span>
              <button
                onClick={() => setDark((d) => !d)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/90 dark:border-white/15 bg-white/75 dark:bg-[#181b22]/70 backdrop-blur-xl text-[13px] font-semibold shadow-sm active:scale-95 transition"
              >
                {dark ? '☀️ Light' : '🌙 Dark'}
              </button>
            </div>
          </header>

          {(isFixture() || !isLive()) && (
            <p className="px-1 text-xs font-bold text-brandAmber">
              {isFixture()
                ? 'Dev server without a ubus session: every reading on this page comes from src/api/dev-fixtures.js, not from a device.'
                : 'No ubus session: this page is not attached to a device, so every reading is empty.'}
            </p>
          )}
          {isLive() && raw.error && (
            <p className="px-1 text-xs font-bold text-brandPink">{raw.error} — values below are the last real sample, or empty.</p>
          )}
          {notice && (
            <p role="status" className={`px-1 text-xs font-bold ${notice.kind === 'ok' ? 'text-brandGreen' : 'text-brandPink'}`}>{notice.text}</p>
          )}

          <div key={page} className="page-fade">
          {page === 'home' && <HomePage v={view} dark={dark} onNavigate={setPage} onAirplane={onAirplane} onFlash={onFlash} flash={flash} onSim={onSim} onPower={powerAction} busy={busy} />}
          {page === 'usage' && <UsagePage v={view} onPeriod={(p) => callWayneRpc('get_usage', { period: p })} />}
          {page === 'cellular' && <CellularPage v={view} onSim={onSim} onSimSlot={switchSim} onRestart={restartModem} busy={busy} />}
          {page === 'wifi' && <WifiPage v={view} onScan={onScan} />}
          {page === 'battery' && <BatteryPage v={view} />}
          {page === 'storage' && <StoragePage v={view} />}
          {page === 'system' && <SystemPage v={view} />}
          {page === 'thermal' && <ThermalPage v={view} />}
          </div>
        </main>
      </div>

      <DuoRail clock={clock} v={view} dark={dark} activePage={page} onNavigate={setPage} hostname={hostname} />
    </div>
  );
}
