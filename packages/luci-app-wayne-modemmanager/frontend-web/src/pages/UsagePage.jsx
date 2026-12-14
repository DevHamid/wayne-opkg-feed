// #### Explanation: data usage from vnstat through `wayne.telemetry get_usage`,
// plus live throughput measured from the interface counters. Nothing on this page
// is a stored constant: totals come from vnstat, rates from Δbytes/Δt.
import React, { useMemo, useState } from 'react';
import AreaChart from '../components/AreaChart';
import { DASH, fmt, fmtBytes, fmtMbps, fmtRate } from '../lib/format';

const PERIODS = { Day: 'day', Week: 'week', Month: 'month' };
const sum = (a, b) => (typeof a === 'number' && typeof b === 'number' ? a + b : null);
// #### Explanation: null when the window holds no real sample — a peak of an empty
// window is unknown, not zero.
const maxOf = (arr) => {
  if (!Array.isArray(arr)) return null;
  let m = null;
  for (const x of arr) if (typeof x === 'number') m = m === null ? x : Math.max(m, x);
  return m;
};
const max2 = (a, b) => (a === null ? b : b === null ? a : Math.max(a, b));

export default function UsagePage({ v, onPeriod }) {
  const [period, setPeriod] = useState('Month');
  const [own, setOwn] = useState(null);
  const [pending, setPending] = useState(false);

  const data = period === 'Month' ? v.usage : own;
  const d = data || null;

  const pick = async (p) => {
    setPeriod(p);
    if (p === 'Month') return;
    setPending(true);
    try {
      const r = await onPeriod(PERIODS[p]);
      setOwn(r || null);
    } finally {
      setPending(false);
    }
  };

  const chart = useMemo(() => {
    const s = d?.series || {};
    const rx = s.cellular_rx || [];
    const tx = s.cellular_tx || [];
    const wrx = s.wifi_rx || [];
    const wtx = s.wifi_tx || [];
    const cellMax = max2(maxOf(rx), maxOf(tx));
    const wifiMax = max2(maxOf(wrx), maxOf(wtx));
    return { rx, tx, wrx, wtx, cellMax, wifiMax };
  }, [d]);

  const cell = d?.cellular || null;
  const wifi = d?.wifi || null;
  const quota = d?.quota || null;
  const monthCell = d?.month?.cellular || null;
  const cellTotal = cell ? sum(cell.rx_bytes, cell.tx_bytes) : null;
  const wifiTotal = wifi ? sum(wifi.rx_bytes, wifi.tx_bytes) : null;
  const combined = sum(cellTotal, wifiTotal);
  const quotaPct = typeof quota?.pct === 'number' ? Math.max(0, Math.min(100, quota.pct)) : null;
  const cellArc = quotaPct === null ? 0 : (quotaPct / 100) * 289;
  const wifiArc = quotaPct === null ? 0 : Math.max(0, Math.min(289, cellArc * 0.62));

  const labels = Array.isArray(d?.labels) ? d.labels : [];
  const slotW = labels.length ? 300 / labels.length : 300;
  const barW = Math.min(26, slotW * 0.56);
  const barsMax = Math.max(maxOf(chart.wrx), maxOf(chart.rx)) || 1;
  const cellRxNow = v.latest.cellRxBps;
  const cellTxNow = v.latest.cellTxBps;
  const wifiRxNow = v.latest.wifiRxBps;
  const wifiTxNow = v.latest.wifiTxBps;
  const cellPeak = maxOf(v.series.cellRxBps);
  const wifiPeak = maxOf(v.series.wifiRxBps);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Status &amp; Data Usage</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">
            vnStat totals ({d?.source || DASH}) and live interface throughput (Δbytes/Δt)
          </p>
        </div>
        <div className="inline-flex p-1 rounded-full bg-black/[0.055] dark:bg-white/[0.07] border border-black/[0.08] gap-1">
          {Object.keys(PERIODS).map((p) => (
            <button key={p} onClick={() => pick(p)} className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition ${period === p ? 'bg-brandGreen text-white shadow' : 'text-[#686d76] dark:text-gray-400'}`}>
              {p}
            </button>
          ))}
        </div>
      </div>

      {pending && <p className="px-1 text-xs font-bold text-brandAmber">Reading vnStat…</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex items-center justify-between"><span className="text-[15px] font-extrabold"><span className="text-brandPink">📡</span> Cellular Real-Time</span><span className="chip !bg-brandPink/15 !text-brandPink">SIM {fmt(v.cell.simSlot, 0)} • rmnet*</span></div>
          <div className="flex gap-5">
            <div><div className="text-[11px] font-bold text-[#686d76]">DOWNLOAD</div><div className="text-2xl font-black text-brandPink tabular-nums">{fmtMbps(cellRxNow)}</div></div>
            <div><div className="text-[11px] font-bold text-[#686d76]">UPLOAD</div><div className="text-2xl font-black text-brandBlue tabular-nums">{fmtMbps(cellTxNow)}</div></div>
          </div>
          <AreaChart data={v.series.cellRxBps} secondData={v.series.cellTxBps} min={0} max={Math.max(cellPeak, 1) * 1.25} color="#ff3b5c" secondColor="#32a8ff" />
          <div className="text-[11px] font-bold text-[#686d76]">peak in window: {fmtMbps(cellPeak)}</div>
        </div>

        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex items-center justify-between"><span className="text-[15px] font-extrabold"><span className="text-brandBlue">📶</span> Wi-Fi Traffic Real-Time</span><span className="chip !bg-brandBlue/15 !text-brandBlue">{v.wifi.devices?.[0]?.name || DASH} • {v.wifi.devices?.[0]?.band || DASH}</span></div>
          <div className="flex gap-5">
            <div><div className="text-[11px] font-bold text-[#686d76]">DOWNLOAD</div><div className="text-2xl font-black text-brandGreen tabular-nums">{fmtMbps(wifiRxNow)}</div></div>
            <div><div className="text-[11px] font-bold text-[#686d76]">UPLOAD</div><div className="text-2xl font-black text-brandPurple tabular-nums">{fmtMbps(wifiTxNow)}</div></div>
          </div>
          <AreaChart data={v.series.wifiRxBps} secondData={v.series.wifiTxBps} min={0} max={Math.max(wifiPeak, 1) * 1.25} color="#16b864" secondColor="#8b5cf6" />
          <div className="text-[11px] font-bold text-[#686d76]">peak in window: {fmtMbps(wifiPeak)}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">📊 Total Cellular ({period})</span><span className="chip !bg-brandPink/15 !text-brandPink">{fmtBytes(cellTotal)}</span></div>
          <div className="relative flex items-center justify-center h-[120px]">
            <svg width="116" height="116" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="46" fill="none" className="stroke-black/[0.06] dark:stroke-white/[0.08]" strokeWidth="14" />
              <circle cx="60" cy="60" r="46" fill="none" stroke="#ff3b5c" strokeWidth="14" strokeDasharray={`${cellArc} 289`} strokeLinecap="round" transform="rotate(-90 60 60)" />
              <circle cx="60" cy="60" r="31" fill="none" stroke="#32a8ff" strokeWidth="10" strokeDasharray={`${wifiArc} 195`} strokeLinecap="round" transform="rotate(-90 60 60)" />
            </svg>
            <div className="absolute text-center"><div className="text-xl font-black">{fmtBytes(cellTotal, 2)}</div><div className="text-[11px] font-bold text-[#686d76]">{quota?.monthly_gb === undefined || quota?.monthly_gb === null ? DASH : `of ${fmt(quota.monthly_gb, 0)} GB cap`}</div></div>
          </div>
          <div className="flex flex-col gap-2 mt-2">
            <div className="kv-row"><span>↓ Total Download</span><span className="font-extrabold text-brandPink">{fmtBytes(cell?.rx_bytes)}</span></div>
            <div className="kv-row"><span>↑ Total Upload</span><span className="font-extrabold text-brandBlue">{fmtBytes(cell?.tx_bytes)}</span></div>
            <div className="kv-row"><span>Quota source</span><span className="font-extrabold">{quota?.source || DASH}</span></div>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🌐 Total Wi-Fi ({period})</span><span className="chip !bg-brandBlue/15 !text-brandBlue">{fmtBytes(wifiTotal)}</span></div>
          <div className="flex items-center justify-around gap-3 h-[116px]">
            <div className="w-[78px] h-[108px] rounded-t-[14px] rounded-b-[22px] border-2 border-black/10 dark:border-white/10 bg-black/[0.055] overflow-hidden flex items-end">
              <div className="w-full bg-gradient-to-b from-brandBlue/80 to-brandGreen/85 rounded-t-lg rounded-b-[18px] transition-all duration-500" style={{ height: `${wifiTotal === null ? 0 : Math.max(2, Math.min(100, (wifiTotal / (Math.max(cellTotal || 0, wifiTotal) || 1)) * 100))}%` }} />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="text-[1.7rem] font-black">{fmtBytes(wifiTotal, 2)}</div>
              <div className="text-xs font-bold text-[#686d76]">interfaces: {Array.isArray(wifi?.interfaces) && wifi.interfaces.length ? wifi.interfaces.join(', ') : DASH}</div>
              <span className="chip !bg-brandGreen/15 !text-brandGreen w-fit">peak {fmtMbps(wifiPeak)}</span>
            </div>
          </div>
          <div className="flex flex-col gap-2 mt-2">
            <div className="kv-row"><span>↓ Wi-Fi Download</span><span className="font-extrabold text-brandGreen">{fmtBytes(wifi?.rx_bytes)}</span></div>
            <div className="kv-row"><span>↑ Wi-Fi Upload</span><span className="font-extrabold text-brandPurple">{fmtBytes(wifi?.tx_bytes)}</span></div>
          </div>
        </div>

        <div className="glass-card md:col-span-2 lg:col-span-1 flex flex-col gap-2">
          <div className="flex items-center justify-between"><span className="text-[15px] font-extrabold">📅 {period}ly Breakdown</span><span className="chip !bg-brandGreen/15 !text-brandGreen">{fmtBytes(combined)}</span></div>
          <p className="text-xs text-[#686d76] font-semibold">Wi-Fi (Blue) vs Cellular (Pink) — vnStat buckets</p>
          {labels.length ? (
            <svg viewBox="0 0 320 150" className="w-full h-[150px]">
              <line x1="10" y1="126" x2="310" y2="126" stroke="var(--glass-stroke)" strokeWidth="1" />
              {labels.map((lbl, idx) => {
                const cx = 10 + idx * slotW + slotW / 2;
                const wv = sum(chart.wrx[idx], chart.wtx[idx]);
                const cv = sum(chart.rx[idx], chart.tx[idx]);
                const wH = wv === null ? 0 : (wv / barsMax) * 102;
                const cH = cv === null ? 0 : (cv / barsMax) * 102;
                const wY = 124 - wH;
                const cY = Math.max(4, wY - cH - 2);
                return (
                  <g key={`${lbl}-${idx}`}>
                    <rect x={cx - barW / 2} y={wY} width={barW} height={Math.max(0, wH)} rx="5" fill="#32a8ff" />
                    <rect x={cx - barW / 2} y={cY} width={barW} height={Math.max(0, cH)} rx="4" fill="#ff3b5c" />
                    <text x={cx} y="142" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor" opacity="0.6">{lbl}</text>
                  </g>
                );
              })}
            </svg>
          ) : (
            <p className="text-xs font-bold text-[#686d76] py-8 text-center">vnStat has no buckets for this period yet.</p>
          )}
          <div className="kv-row"><span>This month (cellular)</span><span className="font-extrabold">{fmtBytes(sum(monthCell?.rx_bytes, monthCell?.tx_bytes))}</span></div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🧾 Interface Counters (since boot)</span><span className="chip !bg-brandGreen/15 !text-brandGreen">{v.ifaces.length ? 'live' : DASH}</span></div>
          <div className="flex flex-col gap-2.5">
            {v.ifaces.length ? v.ifaces.map((i) => (
              <div className="kv-row" key={i.name}>
                <span>`{i.name}` ({i.class})</span>
                <span className="font-extrabold tabular-nums">{fmtBytes(i.rx_bytes)} ↓ / {fmtBytes(i.tx_bytes)} ↑</span>
              </div>
            )) : <div className="kv-row"><span>interfaces</span><span className="font-extrabold">{DASH}</span></div>}
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🔗 Flows &amp; Session</span><span className="chip !bg-brandBlue/15 !text-brandBlue">{v.cell.data === null ? DASH : v.cell.data ? 'Data up' : 'No data'}</span></div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>Active Conntrack Flows</span><span className="font-extrabold tabular-nums">{fmt(v.traffic.conntrack, 0)}</span></div>
            <div className="kv-row"><span>Cellular state</span><span className="font-extrabold">{v.cell.state || DASH}</span></div>
            <div className="kv-row"><span>Operator</span><span className="font-extrabold">{v.cell.operator || DASH}</span></div>
            <div className="kv-row"><span>APN (uci wayne_dash)</span><span className="font-extrabold">{v.apn || DASH}</span></div>
            <div className="kv-row"><span>Download now</span><span className="font-extrabold tabular-nums">{fmtRate(cellRxNow)} / {fmtRate(wifiRxNow)}</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
