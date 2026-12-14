// #### Explanation: readings, charge limit, shutdown protection.
import React, { useEffect, useState } from 'react';
import AreaChart from '../components/AreaChart';
import { callWayneRpc, isLive } from '../api/ubus';

export default function BatteryPage({ state, series, onToggleCharge }) {
  const [openProt, setOpenProt] = useState(true);
  const [limitOn, setLimitOn] = useState(true);
  const [stopAt, setStopAt] = useState(90);
  const [shutOn, setShutOn] = useState(true);
  const [shutAt, setShutAt] = useState(3);

  // #### Explanation: load the saved policy; the daemon (not this page) enforces it.
  const [inhibited, setInhibited] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!isLive()) return;
    callWayneRpc('get_power_policy').then((p) => {
      setLimitOn(p.charge_limit_enabled); setStopAt(p.stop_charging_pct);
      setShutOn(p.low_battery_shutdown_enabled); setShutAt(p.shutdown_pct); setInhibited(p.inhibited);
    }).catch(() => setError('Could not load the saved policy.'));
  }, []);
  const fccInhibited = isLive() ? inhibited : limitOn && state.batPct >= stopAt;
  const pwr = Number((Math.abs(state.batCurr) * state.batVolt / 1000).toFixed(2));

  const applyPower = async () => {
    const cleanStop = Math.min(100, Math.max(50, Number(stopAt) || 90));
    const cleanShut = Math.min(20, Math.max(1, Number(shutAt) || 3));
    setStopAt(cleanStop);
    setShutAt(cleanShut);
    const res = await callWayneRpc('set_power_policy', {
      charge_limit_enabled: limitOn,
      stop_charging_pct: cleanStop,
      low_battery_shutdown_enabled: shutOn,
      shutdown_pct: cleanShut,
    }).catch(() => null);
    setError(res?.ok ? '' : `Not applied: ${res?.error || 'RPC failed'}`);
    if (res?.policy) setInhibited(res.policy.inhibited);
  };

  return (
    <div className="flex flex-col gap-5">
      {error && <p role="alert" className="text-xs font-bold text-brandPink">{error}</p>}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Battery &amp; Power (`wayne`)</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">PM660 Fuel Gauge • Li-poly 3010 mAh • Quick Charge 3.0</p>
        </div>
        <button onClick={onToggleCharge} className="px-4 py-2 rounded-xl bg-black/[0.055] dark:bg-white/[0.07] border border-black/10 text-xs font-bold">
          Simulate: {state.charging ? 'QC 3.0 Charging' : 'Discharging'}
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🔋 Charge Status</span><span className="chip !bg-brandGreen/15 !text-brandGreen">{state.charging ? 'Charging (QC 3.0)' : 'Discharging'}</span></div>
          <div className="flex items-baseline gap-3"><span className="text-5xl font-black text-brandGreen tabular-nums">{state.batPct}%</span><span className="text-sm font-bold text-[#686d76]">11h 45m left</span></div>
          <div className="text-[13.5px] font-bold text-[#686d76] mt-2">{state.batTemp}°C • {state.batVolt} V • {state.charging ? '+' : '-'}{pwr} W ({state.batCurr} mA)</div>
        </div>

        <div className="glass-card lg:col-span-2">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">📋 Battery Diagnostics (DevCheck `wayne`)</span><span className="chip !bg-brandGreen/15 !text-brandGreen">Health: Good (93%)</span></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>Technology</span><span className="font-extrabold">Li-poly</span></div>
              <div className="kv-row"><span>System Capacity</span><span className="font-extrabold">3010 mAh</span></div>
              <div className="kv-row"><span>Estimated Capacity</span><span className="font-extrabold">2800 mAh (93%)</span></div>
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>Charge Counter</span><span className="font-extrabold">{state.chargeCounterMah} mAh</span></div>
              <div className="kv-row"><span>Charge Cycles</span><span className="font-extrabold">13</span></div>
              <div className="kv-row"><span>Voltage / Temp</span><span className="font-extrabold">{state.batVolt} V • {state.batTemp}°C</span></div>
            </div>
          </div>
        </div>
      </div>

      {/* Battery charge and shutdown protection */}
      <div className="glass-card">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[15px] font-extrabold">🛡️ Battery charge and shutdown protection</span>
          <button onClick={() => setOpenProt((v) => !v)} className="w-[30px] h-[30px] rounded-[10px] border border-black/10 bg-black/[0.055] dark:bg-white/[0.07] grid place-items-center text-sm font-bold">
            {openProt ? '⌃' : '⌄'}
          </button>
        </div>
        {openProt && (
          <div>
            <p className="text-[13.5px] leading-relaxed text-[#686d76] dark:text-gray-400 mb-3.5">
              Charge-current inhibition is not hardware battery bypass. USB stays available; the battery can still supplement USB under load.
              Low-battery shutdown default: enabled at 3%; it requires two consecutive 30-second readings while USB is absent and battery status is Discharging.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mb-3.5">
              <div className="p-3.5 rounded-[18px] bg-black/[0.055] dark:bg-white/[0.07] border border-black/[0.08] flex flex-col gap-2">
                <label className="flex items-center justify-between cursor-pointer text-sm font-bold">
                  <span>Enable charge limit</span>
                  <input type="checkbox" checked={limitOn} onChange={(e) => setLimitOn(e.target.checked)} className="sr-only peer" />
                  <div className="relative w-11 h-6 rounded-full bg-black/15 dark:bg-white/15 peer-checked:bg-brandIndigo transition after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:w-5 after:h-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
                </label>
                <label className="text-xs font-bold text-[#686d76]">Stop charging at (%)</label>
                <input type="number" min="40" max="100" value={stopAt} onChange={(e) => setStopAt(Number(e.target.value))} className="w-full px-3 py-2 rounded-xl border border-black/10 bg-white/90 dark:bg-[#1e222b] text-[15px] font-extrabold tabular-nums" />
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
            <button onClick={applyPower} className="px-4 py-2 rounded-xl bg-brandIndigo text-white shadow-[0_6px_14px_rgba(91,107,225,0.28)] text-xs font-bold active:scale-95 transition">
              Apply power settings
            </button>
            <div className="mt-3 px-3.5 py-2.5 rounded-[14px] bg-black/[0.055] dark:bg-white/[0.07] text-[13px] font-bold">
              {limitOn ? `Charge limit enabled: ${stopAt}% / resume at ${Math.max(5, stopAt - 5)}%` : 'Charge limit disabled'} ·{' '}
              {fccInhibited ? 'Charge current inhibited (FCC 0 µA)' : 'Charging allowed (FCC normal)'} · Battery: {state.batPct}% ·{' '}
              {shutOn ? `Low-battery shutdown: On at ${shutAt}%` : 'Low-battery shutdown: Off'}
            </div>
          </div>
        )}
      </div>

      {/* All 7 DevCheck Battery Graphs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Power Drain</span><span className="text-[17px] font-black text-brandGreen">{pwr} W</span></div><AreaChart data={series.batPower} min={0} max={8} color="#16b864" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Estimated Remaining Time</span><span className="text-[17px] font-black text-brandGreen">11h 45m</span></div><AreaChart data={series.batEta} min={0} max={100} color="#16b864" dashed /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Discharge / Charge Current</span><span className="text-[17px] font-black text-brandPink">{state.batCurr} mA</span></div><AreaChart data={series.batCurr} min={-1500} max={2200} color="#ff3b5c" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Battery Voltage</span><span className="text-[17px] font-black text-brandBlue">{state.batVolt} V</span></div><AreaChart data={series.batVolt} min={3.4} max={4.5} color="#32a8ff" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Charge Counter</span><span className="text-[17px] font-black text-brandGreen">{state.chargeCounterMah} mAh</span></div><AreaChart data={series.batCnt} min={0} max={3010} color="#16b864" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Drain Rate</span><span className="text-[17px] font-black text-brandAmber">0.24 %/min</span></div><AreaChart data={series.batRate} min={0} max={1.0} color="#f59e0b" /></div>
        <div className="glass-card lg:col-span-2 flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Battery Temperature (40°C Amber Threshold)</span><span className="text-[17px] font-black text-brandOrange">{state.batTemp}°C</span></div><AreaChart data={series.batTemp} min={20} max={48} color="#ff6b35" width={720} threshold={40} /></div>
      </div>
    </div>
  );
}