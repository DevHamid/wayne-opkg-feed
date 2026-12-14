// #### Explanation: SoC info. PLACEHOLDER values.
import React from 'react';
import AreaChart from '../components/AreaChart';

export default function SystemPage({ series }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div><h2 className="text-[1.35rem] font-extrabold tracking-tight">System &amp; Hardware (`wayne`)</h2><p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">Xiaomi Mi 6X • Qualcomm® Snapdragon™ 660 • Adreno™ 512</p></div>
        <span className="chip !bg-brandGreen/15 !text-brandGreen">arm64-v8a • 64-bit</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="flex items-center gap-2 text-[15px] font-extrabold"><svg width="24" height="24" viewBox="0 0 24 24" fill="none"><rect width="24" height="24" rx="7" fill="#FF6900"/><path d="M6 16V9h5.2c1.1 0 1.8.7 1.8 1.8V16h-2v-4.6c0-.4-.2-.6-.6-.6H8V16H6zm3 0v-3.4h2V16H9zm6.8 0V9h2v7h-2z" fill="#fff"/></svg> Xiaomi</span><span className="chip">wayne</span></div>
          <div className="text-[1.45rem] font-black mb-2.5">Mi 6X (Mi A2 China)</div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>Display</span><span className="font-extrabold">5.99&quot; FHD+ IPS</span></div>
            <div className="kv-row"><span>Dimensions</span><span className="font-extrabold">158.7 × 75.4 × 7.3 mm</span></div>
            <div className="kv-row"><span>Weight / Build</span><span className="font-extrabold">166 g • Aluminum</span></div>
            <div className="kv-row"><span>OS / LuCI</span><span className="font-extrabold">OpenWrt LuCI 24.10</span></div>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="flex items-center gap-2 text-[15px] font-extrabold"><svg width="24" height="24" viewBox="0 0 24 24" fill="none"><rect width="24" height="24" rx="7" fill="#C8102E"/><path d="M12 4.5c4.1 0 7.5 3.4 7.5 7.5 0 2.9-1.6 5.4-4 6.6-.7-2 .3-4.2 2-5.3-2.5-.6-4.5-2.5-5-5-1.1 1.7-3.3 2.7-5.3 2 1.2-3.4 4.4-5.8 4.8-5.8z" fill="#fff"/></svg> Snapdragon™ 660</span><span className="chip !bg-brandPink/15 !text-brandPink">SDM660</span></div>
          <div className="text-lg font-extrabold mb-2.5">8 Cores • 14 nm LPP</div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>Efficiency (4×)</span><span className="font-extrabold">Kryo A53 633–1843 MHz</span></div>
            <div className="kv-row"><span>Performance (4×)</span><span className="font-extrabold">Kryo A73 1113–2208 MHz</span></div>
            <div className="kv-row"><span>Architecture</span><span className="font-extrabold">ARMv8-A (64-bit)</span></div>
            <div className="kv-row"><span>Governor</span><span className="font-extrabold">schedutil</span></div>
          </div>
        </div>

        <div className="glass-card md:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between mb-3"><span className="flex items-center gap-2 text-[15px] font-extrabold"><svg width="24" height="24" viewBox="0 0 24 24" fill="none"><rect width="24" height="24" rx="7" fill="#2563EB"/><circle cx="12" cy="12" r="5.5" stroke="#fff" strokeWidth="2.4"/><path d="M14.5 14.5 18 18" stroke="#fff" strokeWidth="2.4" strokeLinecap="round"/></svg> Adreno™ 512</span><span className="chip !bg-brandBlue/15 !text-brandBlue">647 MHz</span></div>
          <div className="text-lg font-extrabold mb-2.5">Qualcomm GPU &amp; DSP</div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>Renderer</span><span className="font-extrabold">Adreno 512</span></div>
            <div className="kv-row"><span>API Support</span><span className="font-extrabold">OpenGL ES 3.2 / Vulkan 1.1</span></div>
            <div className="kv-row"><span>DSP / NPU</span><span className="font-extrabold">Hexagon 680 HVX</span></div>
            <div className="kv-row"><span>Kernel</span><span className="font-extrabold">Linux 6.6-sdm660</span></div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Total CPU Load</span><span className="text-[17px] font-black text-brandGreen">{series.cpuLoad.at(-1)}%</span></div><AreaChart data={series.cpuLoad} min={0} max={100} color="#16b864" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Performance Cluster Clock (Kryo A73)</span><span className="text-[17px] font-black text-brandBlue">{series.cpuClock.at(-1)} MHz</span></div><AreaChart data={series.cpuClock} min={600} max={2250} color="#32a8ff" /></div>
      </div>
    </div>
  );
}