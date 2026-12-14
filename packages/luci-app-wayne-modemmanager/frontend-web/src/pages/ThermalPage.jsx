// #### Explanation: thermal readings straight from /sys/class/thermal through the
// backend. The backend selects CPU zones by type name (cpu*/cpuss*), because on
// this kernel thermal_zone0 is the PMIC and zone numbering means nothing. Only
// zones it actually reported are listed — no GPU/SoC figure is invented here.
import React from 'react';
import AreaChart from '../components/AreaChart';
import { DASH, fmt, fmtTemp } from '../lib/format';

const WARN_C = 70;

export default function ThermalPage({ v }) {
  const { thermal, series, latest } = v;
  const sensors = [...thermal.sensors].sort((a, b) => (b.temperature_c ?? -999) - (a.temperature_c ?? -999));
  const cpuNow = latest.cpuC ?? thermal.cpuC;
  const hot = cpuNow !== null && cpuNow >= WARN_C;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Thermal Telemetry</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">
            /sys/class/thermal — CPU zones selected by type name, battery from its own sensor
          </p>
        </div>
        <span className={`chip ${hot ? '!bg-brandPink/15 !text-brandPink' : '!bg-brandGreen/15 !text-brandGreen'}`}>
          {cpuNow === null ? `CPU ${DASH}` : hot ? `Hot: ${fmtTemp(cpuNow)}` : `Normal: ${fmtTemp(cpuNow)}`}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">CPU peak (cpu*/cpuss*)</span><span className="text-[17px] font-black text-brandGreen">{fmtTemp(cpuNow)}</span></div>
          <AreaChart data={series.cpuC} min={20} max={90} color="#16b864" threshold={WARN_C} />
        </div>
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Battery sensor</span><span className="text-[17px] font-black text-brandOrange">{fmtTemp(thermal.batC)}</span></div>
          <AreaChart data={series.batC} min={20} max={48} color="#ff6b35" threshold={40} />
        </div>
      </div>

      <div className="glass-card">
        <div className="flex items-center justify-between mb-3">
          <span className="text-[15px] font-extrabold">🌡️ Reported CPU Zones</span>
          <span className="chip !bg-brandAmber/15 !text-amber-700">{sensors.length ? `${sensors.length} sensor${sensors.length === 1 ? '' : 's'}` : DASH}</span>
        </div>
        <div className="flex flex-col gap-2.5">
          {sensors.length ? sensors.map((s) => {
            const pct = s.temperature_c === null ? null : Math.max(0, Math.min(100, (s.temperature_c / 90) * 100));
            return (
              <div className="partition-item" key={s.name}>
                <div className="flex justify-between font-extrabold text-sm"><span>{s.name}</span><span className="tabular-nums">{fmtTemp(s.temperature_c)}</span></div>
                <div className="w-full h-2.5 rounded-full bg-black/5 overflow-hidden">
                  <div className={`h-full ${s.temperature_c !== null && s.temperature_c >= WARN_C ? 'bg-brandPink' : 'bg-brandGreen'}`} style={{ width: `${pct ?? 0}%` }} />
                </div>
              </div>
            );
          }) : <p className="text-xs font-bold text-[#686d76]">No CPU zone readable.</p>}
        </div>
      </div>

      <div className="glass-card">
        <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🧭 Zone Map &amp; Policy</span><span className="chip">from device capture</span></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="kv-row"><span>thermal_zone0</span><span className="font-extrabold">pm660-tz (PMIC)</span></div>
          <div className="kv-row"><span>CPU dies</span><span className="font-extrabold">cpuss-*-usr / cpu-1-*-usr</span></div>
          <div className="kv-row"><span>Battery</span><span className="font-extrabold">type=battery zone</span></div>
          <div className="kv-row"><span>Amber line</span><span className="font-extrabold">{fmt(WARN_C, 0, '°C')} (display only)</span></div>
          <div className="kv-row"><span>Samples in window</span><span className="font-extrabold">{v.samples.length}</span></div>
          <div className="kv-row"><span>Poll</span><span className="font-extrabold">1.4 s</span></div>
        </div>
        <p className="text-[12.5px] text-[#686d76] dark:text-gray-400 mt-3">
          The amber line is a display threshold, not a kernel trip point: trip points live in
          /sys/class/thermal/thermal_zone*/trip_point_* and are not exposed by the backend yet.
        </p>
      </div>
    </div>
  );
}
