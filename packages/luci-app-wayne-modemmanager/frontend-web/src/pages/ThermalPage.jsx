// #### Explanation: thermal zones. PLACEHOLDER values.
import React from 'react';
import AreaChart from '../components/AreaChart';

export default function ThermalPage({ series }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div><h2 className="text-[1.35rem] font-extrabold tracking-tight">Thermal Telemetry</h2><p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">Real-time SDM660 &amp; PM660 sensor zones with throttling guardrails</p></div>
        <span className="chip !bg-brandGreen/15 !text-brandGreen">Thermal Status: Normal</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">CPU Thermal Zone</span><span className="text-[17px] font-black text-brandGreen">{series.thermCpu.at(-1)}°C</span></div><AreaChart data={series.thermCpu} min={25} max={80} color="#16b864" threshold={70} /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">GPU (Adreno 512) Zone</span><span className="text-[17px] font-black text-brandBlue">{series.thermGpu.at(-1)}°C</span></div><AreaChart data={series.thermGpu} min={25} max={80} color="#32a8ff" threshold={70} /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">SoC / PMIC Package</span><span className="text-[17px] font-black text-brandPurple">{series.thermSoc.at(-1)}°C</span></div><AreaChart data={series.thermSoc} min={25} max={80} color="#8b5cf6" threshold={70} /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Battery Sensor (Warn 40°C)</span><span className="text-[17px] font-black text-brandOrange">{series.thermBat.at(-1)}°C</span></div><AreaChart data={series.thermBat} min={20} max={48} color="#ff6b35" threshold={40} /></div>
      </div>

      <div className="glass-card">
        <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🌡️ Thermal Zone Thresholds &amp; Policies</span><span className="chip !bg-brandAmber/15 !text-amber-700">Warning 70°C • Critical 85°C</span></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="kv-row"><span>CPU Trip (Passive)</span><span className="font-extrabold">75°C (schedutil cap)</span></div>
          <div className="kv-row"><span>Modem Skin Limit</span><span className="font-extrabold">46°C (CA backoff)</span></div>
          <div className="kv-row"><span>PM660 Charge Throttle</span><span className="font-extrabold">43°C (Current step-down)</span></div>
        </div>
      </div>
    </div>
  );
}