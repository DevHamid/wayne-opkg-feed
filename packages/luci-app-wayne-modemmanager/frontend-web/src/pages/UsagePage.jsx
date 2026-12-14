// #### Explanation: data usage. PLACEHOLDER values (needs get_usage).
import React, { useState } from 'react';
import AreaChart from '../components/AreaChart';

const DATASETS = {
  Day: { cellTotal: '1.84 GB', cellDonut: '1.84', cellDl: '1.52 GB', cellUl: '320 MB', wifiTotal: '12.4 GB', wifiBig: '12.4 GB', wifiDl: '10.8 GB', wifiUl: '1.60 GB', wifiFill: '72%', combined: '14.24 GB', peak: 'Peak: 218 Mbps', split: '88% / 12%', labels: ['00h', '04h', '08h', '12h', '16h', '20h'], wifiBars: [1.1, 0.6, 2.1, 3.2, 2.8, 2.6], cellBars: [0.1, 0.1, 0.4, 0.5, 0.4, 0.34] },
  Week: { cellTotal: '9.62 GB', cellDonut: '9.62', cellDl: '8.14 GB', cellUl: '1.48 GB', wifiTotal: '68.4 GB', wifiBig: '68.4 GB', wifiDl: '59.2 GB', wifiUl: '9.20 GB', wifiFill: '81%', combined: '78.02 GB', peak: 'Peak: 264 Mbps', split: '84% / 16%', labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], wifiBars: [8.2, 9.4, 7.6, 11.2, 10.4, 12.1, 9.5], cellBars: [1.2, 1.4, 1.1, 1.6, 1.5, 1.8, 1.02] },
  Month: { cellTotal: '18.4 GB', cellDonut: '18.4', cellDl: '14.8 GB', cellUl: '3.60 GB', wifiTotal: '246 GB', wifiBig: '246 GB', wifiDl: '214 GB', wifiUl: '32.0 GB', wifiFill: '90%', combined: '264.4 GB', peak: 'Peak: 312 Mbps', split: '86% / 14%', labels: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'], wifiBars: [54, 62, 68, 62], cellBars: [4.2, 4.9, 5.1, 4.2] },
};

export default function UsagePage({ state, series }) {
  const [period, setPeriod] = useState('Day');
  const d = DATASETS[period];
  const maxBar = Math.max(...d.wifiBars.map((w, i) => w + d.cellBars[i]));
  const slotW = 300 / d.labels.length;
  const barW = Math.min(26, slotW * 0.56);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Status &amp; Data Usage</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">Real-time cellular &amp; Wi-Fi throughput, totals, and historical usage (`wayne`)</p>
        </div>
        <div className="inline-flex p-1 rounded-full bg-black/[0.055] dark:bg-white/[0.07] border border-black/[0.08] gap-1">
          {['Day', 'Week', 'Month'].map((p) => (
            <button key={p} onClick={() => setPeriod(p)} className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${period === p ? 'bg-brandGreen text-white shadow' : 'text-[#686d76] dark:text-gray-400'}`}>
              {p}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex items-center justify-between"><span className="text-[15px] font-extrabold"><span className="text-brandPink">📡</span> Cellular Real-Time</span><span className="chip !bg-brandPink/15 !text-brandPink">SIM {state.sim} • rmnet_ipa0</span></div>
          <div className="flex gap-5">
            <div><div className="text-[11px] font-bold text-[#686d76]">DOWNLOAD</div><div className="text-2xl font-black text-brandPink tabular-nums">{series.usageCellDl.at(-1)} Mbps</div></div>
            <div><div className="text-[11px] font-bold text-[#686d76]">UPLOAD</div><div className="text-2xl font-black text-brandBlue tabular-nums">{series.usageCellUl.at(-1)} Mbps</div></div>
          </div>
          <AreaChart data={series.usageCellDl} secondData={series.usageCellUl} min={0} max={60} color="#ff3b5c" secondColor="#32a8ff" />
        </div>

        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex items-center justify-between"><span className="text-[15px] font-extrabold"><span className="text-brandBlue">📶</span> Wi-Fi Traffic Real-Time</span><span className="chip !bg-brandBlue/15 !text-brandBlue">wlan0 • {state.wifiBand}</span></div>
          <div className="flex gap-5">
            <div><div className="text-[11px] font-bold text-[#686d76]">DOWNLOAD</div><div className="text-2xl font-black text-brandGreen tabular-nums">{series.usageWifiDl.at(-1)} Mbps</div></div>
            <div><div className="text-[11px] font-bold text-[#686d76]">UPLOAD</div><div className="text-2xl font-black text-brandPurple tabular-nums">{series.usageWifiUl.at(-1)} Mbps</div></div>
          </div>
          <AreaChart data={series.usageWifiDl} secondData={series.usageWifiUl} min={0} max={220} color="#16b864" secondColor="#8b5cf6" />
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">📊 Total Cellular ({period})</span><span className="chip !bg-brandPink/15 !text-brandPink">{d.cellTotal}</span></div>
          <div className="relative flex items-center justify-center h-[120px]">
            <svg width="116" height="116" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="46" fill="none" className="stroke-black/[0.06] dark:stroke-white/[0.08]" strokeWidth="14" />
              <circle cx="60" cy="60" r="46" fill="none" stroke="#ff3b5c" strokeWidth="14" strokeDasharray="210 289" strokeLinecap="round" transform="rotate(-90 60 60)" />
              <circle cx="60" cy="60" r="31" fill="none" stroke="#32a8ff" strokeWidth="10" strokeDasharray="68 195" strokeLinecap="round" transform="rotate(-90 60 60)" />
            </svg>
            <div className="absolute text-center"><div className="text-xl font-black">{d.cellDonut}</div><div className="text-[11px] font-bold text-[#686d76]">GB Total</div></div>
          </div>
          <div className="flex flex-col gap-2 mt-2">
            <div className="kv-row"><span>↓ Total Download</span><span className="font-extrabold text-brandPink">{d.cellDl}</span></div>
            <div className="kv-row"><span>↑ Total Upload</span><span className="font-extrabold text-brandBlue">{d.cellUl}</span></div>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🌐 Total Wi-Fi ({period})</span><span className="chip !bg-brandBlue/15 !text-brandBlue">{d.wifiTotal}</span></div>
          <div className="flex items-center justify-around gap-3 h-[116px]">
            <div className="w-[78px] h-[108px] rounded-t-[14px] rounded-b-[22px] border-2 border-black/10 dark:border-white/10 bg-black/[0.055] overflow-hidden flex items-end">
              <div className="w-full bg-gradient-to-b from-brandBlue/80 to-brandGreen/85 rounded-t-lg rounded-b-[18px] transition-all duration-500" style={{ height: d.wifiFill }} />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="text-[1.7rem] font-black">{d.wifiBig}</div>
              <div className="text-xs font-bold text-[#686d76]">{d.peak}</div>
              <span className="chip !bg-brandGreen/15 !text-brandGreen w-fit">Zero Packet Loss</span>
            </div>
          </div>
          <div className="flex flex-col gap-2 mt-2">
            <div className="kv-row"><span>↓ Wi-Fi Download</span><span className="font-extrabold text-brandGreen">{d.wifiDl}</span></div>
            <div className="kv-row"><span>↑ Wi-Fi Upload</span><span className="font-extrabold text-brandPurple">{d.wifiUl}</span></div>
          </div>
        </div>

        <div className="glass-card md:col-span-2 lg:col-span-1 flex flex-col gap-2">
          <div className="flex items-center justify-between"><span className="text-[15px] font-extrabold">📅 {period}ly Breakdown</span><span className="chip !bg-brandGreen/15 !text-brandGreen">{d.combined}</span></div>
          <p className="text-xs text-[#686d76] font-semibold">Wi-Fi (Blue) vs Cellular (Pink)</p>
          <svg viewBox="0 0 320 150" className="w-full h-[150px]">
            <line x1="10" y1="126" x2="310" y2="126" stroke="var(--glass-stroke)" strokeWidth="1" />
            {d.labels.map((lbl, idx) => {
              const cx = 10 + idx * slotW + slotW / 2;
              const wH = (d.wifiBars[idx] / maxBar) * 102;
              const cH = (d.cellBars[idx] / maxBar) * 102;
              const wY = 124 - wH;
              const cY = Math.max(4, wY - cH - 2);
              return (
                <g key={lbl}>
                  <rect x={cx - barW / 2} y={wY} width={barW} height={wH} rx="5" fill="#32a8ff" />
                  <rect x={cx - barW / 2} y={cY} width={barW} height={Math.max(3, cH)} rx="4" fill="#ff3b5c" />
                  <text x={cx} y="142" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor" opacity="0.6">{lbl}</text>
                </g>
              );
            })}
          </svg>
          <div className="kv-row"><span>SIM 1 / SIM 2 Split</span><span className="font-extrabold">{d.split}</span></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">📦 More • Top Traffic Consumers</span><span className="chip">vnStat / nl80211</span></div>
          <div className="flex flex-col gap-2.5">
            <div className="partition-item"><div className="flex justify-between font-extrabold text-sm"><span>Video &amp; Streaming</span><span className="chip !bg-brandBlue/15 !text-brandBlue">6.9 GB</span></div><div className="w-full h-2.5 rounded-full bg-black/5 overflow-hidden flex"><div className="h-full bg-brandBlue" style={{ width: '74%' }} /><div className="h-full bg-brandPink" style={{ width: '12%' }} /></div><div className="flex gap-3 text-xs font-semibold text-[#686d76]"><span>Wi-Fi: 6.1 GB</span><span>Cellular: 820 MB</span></div></div>
            <div className="partition-item"><div className="flex justify-between font-extrabold text-sm"><span>Hotspot / LAN Clients</span><span className="chip !bg-brandGreen/15 !text-brandGreen">4.1 GB</span></div><div className="w-full h-2.5 rounded-full bg-black/5 overflow-hidden flex"><div className="h-full bg-brandGreen" style={{ width: '58%' }} /><div className="h-full bg-brandPink" style={{ width: '18%' }} /></div><div className="flex gap-3 text-xs font-semibold text-[#686d76]"><span>3 Connected Devices</span><span>Peak 64 Mbps</span></div></div>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🧾 More • Interface Counters &amp; Sockets</span><span className="chip !bg-brandGreen/15 !text-brandGreen">Active</span></div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>`rmnet_ipa0` Rx / Tx</span><span className="font-extrabold">1,482,910 / 412,330 pkts</span></div>
            <div className="kv-row"><span>`wlan0` Rx / Tx</span><span className="font-extrabold">9,840,120 / 2,115,400 pkts</span></div>
            <div className="kv-row"><span>Active Conntrack Flows</span><span className="font-extrabold tabular-nums">{state.conntrackActive} TCP/UDP</span></div>
            <div className="kv-row"><span>Monthly Cycle Reset</span><span className="font-extrabold">18 Days Left (30 GB Cap)</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}