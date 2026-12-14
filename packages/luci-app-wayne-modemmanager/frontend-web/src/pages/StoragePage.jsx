// #### Explanation: storage and memory from `df -Pk` (via the backend) and
// /proc/meminfo + procd swap. Only mounts the backend actually reported are
// listed; there is no invented capacity.
import React from 'react';
import AreaChart from '../components/AreaChart';
import { DASH, fmt, fmtBytes, pctOf } from '../lib/format';

const colorFor = (pct) => {
  if (pct === null) return 'bg-brandGreen';
  if (pct >= 90) return 'bg-brandPink';
  if (pct >= 75) return 'bg-brandAmber';
  return 'bg-brandGreen';
};

export default function StoragePage({ v }) {
  const { storage, mem, series, latest } = v;
  // #### Explanation: sums only real numbers; with no mount the total is unknown, so
  // the header shows a dash instead of "0 B / 0 B".
  const sumOf = (key) => {
    let s = null;
    for (const m of storage) if (typeof m[key] === 'number') s = (s ?? 0) + m[key];
    return s;
  };
  const totalB = sumOf('total_bytes');
  const usedB = sumOf('used_bytes');
  const usedPct = pctOf(usedB, totalB);
  const memPct = pctOf(mem.usedB, mem.totalB);
  const swapPct = pctOf(mem.swapUsedB, mem.swapTotalB);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Storage, RAM &amp; Partitions</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">
            df -Pk for every mount the backend reports • /proc/meminfo • procd swap
          </p>
        </div>
        <span className="chip !bg-brandBlue/15 !text-brandBlue">{storage.length ? `${storage.length} mount${storage.length === 1 ? '' : 's'}` : DASH}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[15px] font-extrabold">💾 Filesystem Usage</span>
            <span className="chip !bg-brandGreen/15 !text-brandGreen">{fmtBytes(usedB)} / {fmtBytes(totalB)}</span>
          </div>
          <div className="w-full h-4 rounded-full bg-black/[0.06] overflow-hidden flex my-2">
            <div className={`h-full ${colorFor(usedPct)}`} style={{ width: `${usedPct === null ? 0 : Math.min(100, usedPct)}%` }} />
          </div>
          <div className="flex flex-col gap-2.5 mt-3">
            {storage.length ? storage.map((s) => {
              const pct = pctOf(s.used_bytes, s.total_bytes);
              return (
                <div className="partition-item" key={s.mount}>
                  <div className="flex justify-between font-extrabold text-sm"><span>{s.mount}</span><span>{pct === null ? DASH : `${fmt(pct, 0)}%`}</span></div>
                  <div className="w-full h-2.5 rounded-full bg-black/5 overflow-hidden"><div className={`h-full ${colorFor(pct)}`} style={{ width: `${pct === null ? 0 : Math.min(100, pct)}%` }} /></div>
                  <div className="flex flex-wrap gap-2.5 text-xs font-semibold text-[#686d76]"><span>{fmtBytes(s.used_bytes)} used</span><span>{fmtBytes(s.available_bytes)} free</span><span>of {fmtBytes(s.total_bytes)}</span></div>
                </div>
              );
            }) : <p className="text-xs font-bold text-[#686d76]">No mount reported by df.</p>}
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[15px] font-extrabold">🧠 Memory &amp; Swap (zram)</span>
            <span className="chip !bg-brandAmber/15 !text-amber-700">{fmtBytes(mem.usedB)} / {fmtBytes(mem.totalB)}</span>
          </div>
          <div className="w-full h-4 rounded-full bg-black/[0.06] overflow-hidden flex my-2">
            <div className="h-full bg-brandPurple" style={{ width: `${memPct === null ? 0 : Math.min(100, memPct)}%` }} />
            <div className="h-full bg-brandAmber" style={{ width: `${swapPct === null ? 0 : Math.min(100, swapPct)}%` }} />
          </div>
          <div className="flex flex-col gap-2.5 mt-3">
            <div className="kv-row"><span>Physical RAM total</span><span className="font-extrabold">{fmtBytes(mem.totalB)}</span></div>
            <div className="kv-row"><span>Available</span><span className="font-extrabold text-brandGreen">{fmtBytes(mem.availableB)}</span></div>
            <div className="kv-row"><span>Cache (page cache)</span><span className="font-extrabold">{fmtBytes(mem.cachedB)}</span></div>
            <div className="kv-row"><span>Swap (zram) used</span><span className="font-extrabold">{fmtBytes(mem.swapUsedB)} / {fmtBytes(mem.swapTotalB)}</span></div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Memory Used</span><span className="text-[17px] font-black text-brandPurple">{fmtBytes(latest.memUsedB)}</span></div>
          <AreaChart data={series.memUsedB} min={0} max={Math.max(1, mem.totalB || 0)} color="#8b5cf6" />
        </div>
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Swap Used (zram)</span><span className="text-[17px] font-black text-brandAmber">{fmtBytes(mem.swapUsedB)}</span></div>
          <AreaChart data={series.swapUsedB} min={0} max={Math.max(1, mem.swapTotalB || 0)} color="#f59e0b" />
        </div>
      </div>

      <div className="glass-card">
        <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🗂️ Mounted Filesystems</span><span className="chip">{storage.length ? `${storage.length} active` : DASH}</span></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {storage.map((s) => (
            <div key={s.mount} className="partition-item">
              <div className="flex justify-between font-extrabold text-sm"><span>{s.mount}</span><span className="chip">{pctOf(s.used_bytes, s.total_bytes) === null ? DASH : `${fmt(pctOf(s.used_bytes, s.total_bytes), 1)}% used`}</span></div>
              <div className="w-full h-2.5 rounded-full bg-black/5 overflow-hidden"><div className={`h-full ${colorFor(pctOf(s.used_bytes, s.total_bytes))}`} style={{ width: `${Math.min(100, pctOf(s.used_bytes, s.total_bytes) ?? 0)}%` }} /></div>
              <div className="flex flex-wrap gap-2.5 text-xs font-semibold text-[#686d76]"><span>{fmtBytes(s.used_bytes)}</span><span>{fmtBytes(s.available_bytes)} free</span><span>{fmtBytes(s.total_bytes)} total</span></div>
            </div>
          ))}
          {!storage.length && <p className="text-xs font-bold text-[#686d76]">—</p>}
        </div>
      </div>
    </div>
  );
}
