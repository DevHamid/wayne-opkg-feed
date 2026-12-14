// #### Explanation: battery readings, the charge limit policy and the shutdown
// protection. Policy is read from and written to the backend (UCI + the qcom
// restriction nodes); the pages only display what was read back.
import React, { useEffect, useState } from 'react';
import AreaChart from '../components/AreaChart';
import { callWayneRpc, isLive } from '../api/ubus';
import { DASH, fmt, fmtEta, fmtTemp } from '../lib/format';

export default function BatteryPage({ v }) {
  const [openProt, setOpenProt] = useState(true);
  const [policy, setPolicy] = useState(null);
  const [limitOn, setLimitOn] = useState(false);
  const [stopAt, setStopAt] = useState(90);
  const [shutOn, setShutOn] = useState(true);
  const [shutAt, setShutAt] = useState(3);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // #### Explanation: the saved policy is read once; the daemon, not this page,
  // enforces it. Until it arrives the form shows the backend defaults.
  useEffect(() => {
    if (!isLive()) return;
    callWayneRpc('get_power_policy').then((p) => {
      if (!p) return;
      setPolicy(p);
      setLimitOn(p.charge_limit_enabled === true);
      setStopAt(p.stop_charging_pct ?? 90);
      setShutOn(p.low_battery_shutdown_enabled === true);
      setShutAt(p.shutdown_pct ?? 3);
    }).catch(() => setMsg('Could not read the saved policy.'));
  }, []);

  const applyPower = async () => {
    const cleanStop = Math.min(100, Math.max(50, Number(stopAt) || 90));
    const cleanShut = Math.min(20, Math.max(1, Number(shutAt) || 3));
    setBusy(true);
    try {
      const res = await callWayneRpc('set_power_policy', {
        charge_limit_enabled: limitOn,
        stop_charging_pct: cleanStop,
        low_battery_shutdown_enabled: shutOn,
        shutdown_pct: cleanShut,
      }).catch(() => null);
      if (!res?.ok) {
        setMsg(`Not applied: ${res?.error || 'RPC failed'}`);
        return;
      }
      setPolicy(res.policy || policy);
      setMsg('Policy saved. The daemon enforces it on its next 30 s pass.');
    } finally {
      setBusy(false);
    }
  };

  const { bat, usb, thermal } = v;
  const inhibited = policy?.inhibited ?? null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Battery &amp; Power{v.hostname ? ` (${v.hostname})` : ''}</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">
            {[bat.technology, bat.designMah === null ? null : `${fmt(bat.designMah, 0)} mAh design`, 'fuel gauge via sysfs'].filter(Boolean).join(' • ')}
          </p>
        </div>
        <span className={`chip ${bat.charging ? '!bg-brandGreen/15 !text-brandGreen' : ''}`}>
          {bat.status || DASH}
        </span>
      </div>

      {msg && <p role="alert" className="px-1 text-xs font-bold text-brandIndigo">{msg}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🔋 Charge Status</span><span className="chip">{usb.present === null ? DASH : usb.present ? 'USB present' : 'USB absent'}</span></div>
          <div className="flex items-baseline gap-3">
            <span className="text-5xl font-black text-brandGreen tabular-nums">{bat.pct === null ? DASH : `${bat.pct}%`}</span>
            <span className="text-sm font-bold text-[#686d76]">{bat.charging ? `full in ${fmtEta(bat.timeToFullS)}` : `est. ${fmtEta(bat.etaDischargeS)} left`}</span>
          </div>
          <div className="text-[13.5px] font-bold text-[#686d76] mt-2">
            {fmtTemp(bat.tempC)} • {fmt(bat.voltV, 3, 'V')} • {fmt(bat.powerW, 2, 'W')} ({fmt(bat.currentMa, 0, 'mA')})
          </div>
          <div className="text-[12.5px] font-semibold text-[#686d76] mt-1">
            {bat.etaSource === 'charge_counter'
              ? `${fmt(bat.chargeCounterMah, 0, 'mAh')} / ${fmt(Math.abs(bat.currentMa ?? 0), 0, 'mA')} draw — from charge counter`
              : `drain ${bat.drainPctPerMin === null ? DASH : `${fmt(bat.drainPctPerMin, 3)} %/min`} (window slope)`}
          </div>
        </div>

        <div className="glass-card lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[15px] font-extrabold">📋 Battery Diagnostics</span>
            <span className="chip !bg-brandGreen/15 !text-brandGreen">{bat.health || DASH} {bat.healthPct === null ? '' : `(${fmt(bat.healthPct, 0)}%)`}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>Technology</span><span className="font-extrabold">{bat.technology || DASH}</span></div>
              <div className="kv-row"><span>Design capacity</span><span className="font-extrabold">{fmt(bat.designMah, 0, 'mAh')}</span></div>
              <div className="kv-row"><span>Full charge capacity</span><span className="font-extrabold">{fmt(bat.fullMah, 0, 'mAh')}</span></div>
              <div className="kv-row"><span>Charger temp</span><span className="font-extrabold">{fmtTemp(bat.chargerTempC)}</span></div>
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>Charge counter</span><span className="font-extrabold">{fmt(bat.chargeCounterMah, 0, 'mAh')}</span></div>
              <div className="kv-row"><span>Charge cycles</span><span className="font-extrabold">{fmt(bat.cycles, 0)}</span></div>
              <div className="kv-row"><span>Voltage / temp</span><span className="font-extrabold">{fmt(bat.voltV, 3, 'V')} • {fmtTemp(bat.tempC)}</span></div>
              <div className="kv-row"><span>Battery sensor</span><span className="font-extrabold">{fmtTemp(thermal.batC)}</span></div>
            </div>
          </div>
        </div>
      </div>

      {/* Battery charge and shutdown protection */}
      <div className="glass-card">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[15px] font-extrabold">🛡️ Battery charge and shutdown protection</span>
          <button onClick={() => setOpenProt((x) => !x)} className="w-[30px] h-[30px] rounded-[10px] border border-black/10 bg-black/[0.055] dark:bg-white/[0.07] grid place-items-center text-sm font-bold">
            {openProt ? '⌃' : '⌄'}
          </button>
        </div>
        {openProt && (
          <div>
            <p className="text-[13.5px] leading-relaxed text-[#686d76] dark:text-gray-400 mb-3.5">
              {policy?.detail || 'Charge-current inhibition is not hardware battery bypass. USB stays available; the battery can still supplement USB under load.'}
              {' '}Low-battery shutdown requires two consecutive 30-second readings while USB is absent and the battery is discharging.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-3.5">
              <div className="p-3.5 rounded-[18px] bg-black/[0.055] dark:bg-white/[0.07] border border-black/[0.08] flex flex-col gap-2">
                <label className="flex items-center justify-between cursor-pointer text-sm font-bold">
                  <span>Enable charge limit</span>
                  <input type="checkbox" checked={limitOn} onChange={(e) => setLimitOn(e.target.checked)} className="sr-only peer" />
                  <div className="relative w-11 h-6 rounded-full bg-black/15 dark:bg-white/15 peer-checked:bg-brandIndigo transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
                </label>
                <label className="text-xs font-bold text-[#686d76]">Stop charging at (%)</label>
                <input type="number" min="50" max="100" value={stopAt} onChange={(e) => setStopAt(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-black/10 bg-white/90 dark:bg-[#1e222b] text-[15px] font-extrabold tabular-nums" />
              </div>

              <div className="p-3.5 rounded-[18px] bg-black/[0.055] dark:bg-white/[0.07] border border-black/[0.08] flex flex-col gap-2">
                <label className="flex items-center justify-between cursor-pointer text-sm font-bold">
                  <span>Enable low-battery shutdown</span>
                  <input type="checkbox" checked={shutOn} onChange={(e) => setShutOn(e.target.checked)} className="sr-only peer" />
                  <div className="relative w-11 h-6 rounded-full bg-black/15 dark:bg-white/15 peer-checked:bg-brandIndigo transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
                </label>
                <label className="text-xs font-bold text-[#686d76]">Shutdown at or below (%)</label>
                <input type="number" min="1" max="20" value={shutAt} onChange={(e) => setShutAt(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-black/10 bg-white/90 dark:bg-[#1e222b] text-[15px] font-extrabold tabular-nums" />
              </div>
            </div>
            <button disabled={busy} onClick={applyPower} className="px-4 py-2 rounded-xl bg-brandIndigo text-white shadow-[0_6px_14px_rgba(91,107,225,0.28)] text-xs font-bold active:scale-95 transition disabled:opacity-50">
              {busy ? 'Applying…' : 'Apply power settings'}
            </button>
            <div className="mt-3 px-3.5 py-2.5 rounded-[14px] bg-black/[0.055] dark:bg-white/[0.07] text-[13px] font-bold">
              {limitOn ? `Charge limit enabled: ${stopAt}%` : 'Charge limit disabled'} ·{' '}
              {inhibited === null ? `inhibition state ${DASH}` : inhibited ? 'Charge current inhibited' : 'Charging allowed'} · owner: {policy?.owner || DASH} · Battery: {bat.pct === null ? DASH : `${bat.pct}%`} ·{' '}
              {shutOn ? `Low-battery shutdown: On at ${shutAt}%` : 'Low-battery shutdown: Off'}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Power (W)</span><span className="text-[17px] font-black text-brandGreen">{fmt(bat.powerW, 2, 'W')}</span></div><AreaChart data={v.series.batPower} min={0} max={Math.max(1, bat.powerW || 0) * 2} color="#16b864" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Capacity (%)</span><span className="text-[17px] font-black text-brandGreen">{bat.pct === null ? DASH : `${bat.pct}%`}</span></div><AreaChart data={v.series.batPct} min={0} max={100} color="#16b864" dashed /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Current (mA)</span><span className="text-[17px] font-black text-brandPink">{fmt(bat.currentMa, 0, 'mA')}</span></div><AreaChart data={v.series.batCurr} min={-2500} max={2500} color="#ff3b5c" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Voltage (V)</span><span className="text-[17px] font-black text-brandBlue">{fmt(bat.voltV, 3, 'V')}</span></div><AreaChart data={v.series.batVolt} min={3.2} max={4.5} color="#32a8ff" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Charge counter (mAh)</span><span className="text-[17px] font-black text-brandGreen">{fmt(bat.chargeCounterMah, 0, 'mAh')}</span></div><AreaChart data={v.series.chargeCounter} min={0} max={Math.max(1, bat.fullMah || 0)} color="#16b864" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">USB input</span><span className="text-[17px] font-black text-brandAmber">{usb.currentMa === null ? DASH : fmt(usb.currentMa, 0, 'mA')}</span></div><div className="flex flex-col gap-2.5"><div className="kv-row"><span>present</span><span className="font-extrabold">{usb.present === null ? DASH : usb.present ? 'yes' : 'no'}</span></div><div className="kv-row"><span>online</span><span className="font-extrabold">{usb.online === null ? DASH : usb.online ? 'yes' : 'no'}</span></div><div className="kv-row"><span>type</span><span className="font-extrabold">{usb.type || DASH}</span></div><div className="kv-row"><span>voltage</span><span className="font-extrabold">{fmt(usb.voltV, 3, 'V')}</span></div></div></div>
        <div className="glass-card lg:col-span-2 flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Battery temperature (amber line at 40 °C)</span><span className="text-[17px] font-black text-brandOrange">{fmtTemp(bat.tempC)}</span></div><AreaChart data={v.series.batTemp} min={20} max={48} color="#ff6b35" width={720} threshold={40} /></div>
      </div>
    </div>
  );
}
