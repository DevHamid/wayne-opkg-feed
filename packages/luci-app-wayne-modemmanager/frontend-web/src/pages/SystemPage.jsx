// #### Explanation: board identity from `system.board`, load/memory/swap from
// `system.info` (procd) and the backend. The hardware spec cards were static text
// with no backend source, so they are replaced by live readings.
import React from 'react';
import AreaChart from '../components/AreaChart';
import { DASH, fmt, fmtBytes, fmtDuration, pctOf } from '../lib/format';

export default function SystemPage({ v }) {
  const { load, mem, boardName, model, kernel, release, series, latest } = v;
  const rel = release || {};
  const memPct = pctOf(mem.usedB, mem.totalB);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">System &amp; Hardware</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">{model || DASH} • {boardName || DASH}</p>
        </div>
        <span className="chip !bg-brandGreen/15 !text-brandGreen">kernel {kernel || DASH}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🪪 Identity</span><span className="chip">system.board</span></div>
          <div className="text-[1.45rem] font-black mb-2.5">{v.hostname || DASH}</div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>Hostname</span><span className="font-extrabold">{v.hostname || DASH}</span></div>
            <div className="kv-row"><span>Model</span><span className="font-extrabold">{model || DASH}</span></div>
            <div className="kv-row"><span>Board</span><span className="font-extrabold">{boardName || DASH}</span></div>
            <div className="kv-row"><span>Kernel</span><span className="font-extrabold">{kernel || DASH}</span></div>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🧩 Release</span><span className="chip">{rel.distribution || DASH}</span></div>
          <div className="text-lg font-extrabold mb-2.5">{rel.description || rel.version || DASH}</div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>Version</span><span className="font-extrabold">{rel.version || DASH}</span></div>
            <div className="kv-row"><span>Target</span><span className="font-extrabold">{rel.target || DASH}</span></div>
            <div className="kv-row"><span>Revision</span><span className="font-extrabold">{rel.revision || DASH}</span></div>
            <div className="kv-row"><span>Build date</span><span className="font-extrabold">{rel.builddate || DASH}</span></div>
          </div>
        </div>

        <div className="glass-card md:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">⏱️ Uptime &amp; Load</span><span className="chip !bg-brandBlue/15 !text-brandBlue">{fmtDuration(v.uptimeS)}</span></div>
          <div className="text-lg font-extrabold mb-2.5">Load {fmt(load.l1, 2)} / {fmt(load.l5, 2)} / {fmt(load.l15, 2)}</div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>Uptime</span><span className="font-extrabold">{fmtDuration(v.uptimeS)}</span></div>
            <div className="kv-row"><span>1 min average</span><span className="font-extrabold tabular-nums">{fmt(load.l1, 2)}</span></div>
            <div className="kv-row"><span>5 min average</span><span className="font-extrabold tabular-nums">{fmt(load.l5, 2)}</span></div>
            <div className="kv-row"><span>15 min average</span><span className="font-extrabold tabular-nums">{fmt(load.l15, 2)}</span></div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🧠 Memory</span><span className="chip">{memPct === null ? DASH : `${fmt(memPct, 0)}% used`}</span></div>
          <div className="w-full h-3.5 rounded-full bg-black/[0.06] overflow-hidden my-2"><div className="h-full bg-brandPurple" style={{ width: `${memPct === null ? 0 : Math.min(100, memPct)}%` }} /></div>
          <div className="flex flex-col gap-2.5 mt-2">
            <div className="kv-row"><span>Total</span><span className="font-extrabold">{fmtBytes(mem.totalB)}</span></div>
            <div className="kv-row"><span>Used</span><span className="font-extrabold">{fmtBytes(mem.usedB)}</span></div>
            <div className="kv-row"><span>Available</span><span className="font-extrabold text-brandGreen">{fmtBytes(mem.availableB)}</span></div>
            <div className="kv-row"><span>Cached / buffered</span><span className="font-extrabold">{fmtBytes(mem.cachedB)} / {fmtBytes(mem.bufferedB)}</span></div>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🔁 Swap (zram)</span><span className="chip !bg-brandAmber/15 !text-amber-700">{pctOf(mem.swapUsedB, mem.swapTotalB) === null ? DASH : `${fmt(pctOf(mem.swapUsedB, mem.swapTotalB), 0)}%`}</span></div>
          <div className="w-full h-3.5 rounded-full bg-black/[0.06] overflow-hidden my-2"><div className="h-full bg-brandAmber" style={{ width: `${Math.min(100, pctOf(mem.swapUsedB, mem.swapTotalB) ?? 0)}%` }} /></div>
          <div className="flex flex-col gap-2.5 mt-2">
            <div className="kv-row"><span>Swap total</span><span className="font-extrabold">{fmtBytes(mem.swapTotalB)}</span></div>
            <div className="kv-row"><span>Swap used</span><span className="font-extrabold">{fmtBytes(mem.swapUsedB)}</span></div>
            <div className="kv-row"><span>Swap free</span><span className="font-extrabold">{fmtBytes(mem.swapFreeB)}</span></div>
          </div>
        </div>

        <div className="glass-card md:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🌐 Interfaces</span><span className="chip">{v.ifaces.length ? `${v.ifaces.length} netdev` : DASH}</span></div>
          <div className="flex flex-col gap-2.5">
            {v.ifaces.length ? v.ifaces.map((i) => (
              <div className="kv-row" key={i.name}>
                <span>`{i.name}` ({i.class})</span>
                <span className="font-extrabold tabular-nums">{fmtBytes(i.rx_bytes)} ↓ / {fmtBytes(i.tx_bytes)} ↑</span>
              </div>
            )) : <div className="kv-row"><span>netdev</span><span className="font-extrabold">{DASH}</span></div>}
            <div className="kv-row"><span>Conntrack flows</span><span className="font-extrabold tabular-nums">{fmt(v.traffic.conntrack, 0)}</span></div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Load average (1 min)</span><span className="text-[17px] font-black text-brandGreen">{fmt(latest.load, 2)}</span></div>
          <AreaChart data={series.load} min={0} max={Math.max(1, (latest.load || 0) * 2)} color="#16b864" />
          <div className="text-[11px] font-bold text-[#686d76]">procd reports sysinfo.loads[] scaled by 65536; the chart shows the unscaled average.</div>
        </div>
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Memory used</span><span className="text-[17px] font-black text-brandBlue">{fmtBytes(latest.memUsedB)}</span></div>
          <AreaChart data={series.memUsedB} min={0} max={Math.max(1, mem.totalB || 0)} color="#32a8ff" />
          <div className="text-[11px] font-bold text-[#686d76]">window: {v.samples.length} real samples • memory from procd system.info</div>
        </div>
      </div>
    </div>
  );
}
