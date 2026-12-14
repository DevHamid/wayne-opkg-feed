// #### Explanation: modem info and band selection.
import React, { useEffect, useState } from 'react';
import AreaChart from '../components/AreaChart';
import { getTierLabel } from '../components/DuoStatusIcon';
import { callWayneRpc, isLive } from '../api/ubus';

// Preview list only; on the device the modem reports its own.
const PREVIEW_BANDS = [
  'egsm', 'dcs', 'pcs', 'g850',
  'utran-1', 'utran-6', 'utran-5', 'utran-8', 'utran-2',
  'eutran-1', 'eutran-3', 'eutran-5', 'eutran-7', 'eutran-8', 'eutran-34', 'eutran-38', 'eutran-39', 'eutran-40', 'eutran-41',
];

export default function CellularPage({ state, series, onToggleSim, onBandsApplied }) {
  const [bandList, setBandList] = useState(PREVIEW_BANDS);
  const [techMode, setTechMode] = useState('LTE-A (CA B3 + B1)');
  const [selected, setSelected] = useState(new Set(PREVIEW_BANDS.filter((b) => b !== 'utran-6')));
  const [applied, setApplied] = useState(new Set(PREVIEW_BANDS.filter((b) => b !== 'utran-6')));
  const [prevPolicy, setPrevPolicy] = useState(null);
  const [bandMsg, setBandMsg] = useState(
    'A single LTE band restricts the frequency range; it does not lock an EARFCN, tower or PCI. Preserve non-LTE bands if you want fallback.'
  );

  // #### Explanation: on the device, show the modem's real supported and current bands.
  useEffect(() => {
    if (!isLive()) return;
    callWayneRpc('get_bands').then((r) => {
      if (!r.ok) return setBandMsg(`Bands unavailable: ${r.error}`);
      setBandList(r.supported); setSelected(new Set(r.current)); setApplied(new Set(r.current));
    }).catch(() => setBandMsg('Bands unavailable: RPC failed'));
  }, []);

  const toggleBand = (b) => {
    const next = new Set(selected);
    next.has(b) ? next.delete(b) : next.add(b);
    setSelected(next);
  };

  const applyBands = async () => {
    if (!selected.size) return;
    const arr = [...selected];
    const res = await callWayneRpc('set_allowed_bands', { bands: arr }).catch(() => null);
    if (!res?.ok) return setBandMsg(`Not applied: ${res?.error || 'RPC failed'}`);
    setPrevPolicy(new Set(applied));
    setApplied(new Set(arr));
    const lte = arr.filter((b) => b.startsWith('eutran-'));
    const nonLte = arr.filter((b) => !b.startsWith('eutran-'));
    onBandsApplied(lte.length === 1 ? `Locked: ${lte[0].toUpperCase()}` : `LTE-A • ${lte.length} LTE Bands`);
    setBandMsg(`Applied ${arr.length} allowed bands (${lte.length} LTE, ${nonLte.length} GSM/3G). Preserve non-LTE bands if you want fallback.`);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Cellular Modem &amp; Radio</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">Qualcomm Snapdragon X12 LTE Modem (`wayne` rmnet_ipa0)</p>
        </div>
        <div className="flex gap-2">
          <select
            onChange={(e) => setTechMode(e.target.value === 'WCDMA/GSM' ? 'HSPA+ (3G)' : 'LTE-A (CA B3 + B1)')}
            className="px-3 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-white/90 dark:bg-[#1e222b] text-xs font-bold"
          >
            <option value="LTE/WCDMA/GSM">Preferred: 4G LTE-A</option>
            <option value="LTE Only">LTE Only (Band Lock)</option>
            <option value="WCDMA/GSM">3G / 2G Fallback</option>
          </select>
          <button onClick={onToggleSim} className="px-4 py-2 rounded-xl bg-black/[0.055] dark:bg-white/[0.07] border border-black/10 text-xs font-bold">
            Switch SIM
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card lg:col-span-2">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">📡 Active Base Station &amp; Carrier</span><span className="chip !bg-brandGreen/15 !text-brandGreen">{state.airplane ? 'Radio Disabled' : 'Registered • Home'}</span></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>Operator</span><span className="font-extrabold">{state.sim === 1 ? 'Telkomsel (510-10)' : 'XL Axiata (510-11)'}</span></div>
              <div className="kv-row"><span>Active SIM</span><span className="font-extrabold">SIM {state.sim} • Nano-SIM</span></div>
              <div className="kv-row"><span>Radio Tech</span><span className="font-extrabold">{techMode}</span></div>
              <div className="kv-row"><span>Allowed Bands</span><span className="font-extrabold">{applied.size} bands active</span></div>
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>Cell ID / PCI</span><span className="font-extrabold">41928412 • PCI 214</span></div>
              <div className="kv-row"><span>APN</span><span className="font-extrabold">internet (IPv4v6)</span></div>
              <div className="kv-row"><span>Interface IP</span><span className="font-extrabold">10.142.88.19</span></div>
              <div className="kv-row"><span>Data Roaming</span><span className="font-extrabold">Disabled</span></div>
            </div>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">📊 RF Signal Quality</span><span className="chip !bg-brandBlue/15 !text-brandBlue">{state.airplane ? '0% • Off' : `${state.signalPct}% • ${getTierLabel(state.signalPct)}`}</span></div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>RSRP</span><span className="font-extrabold tabular-nums">{state.rsrp} dBm</span></div>
            <div className="kv-row"><span>RSRQ</span><span className="font-extrabold">-9 dB</span></div>
            <div className="kv-row"><span>RSSI</span><span className="font-extrabold">-61 dBm</span></div>
            <div className="kv-row"><span>SINR / SNR</span><span className="font-extrabold">18.4 dB</span></div>
          </div>
        </div>
      </div>

      {/* Band / frequency-range selection */}
      <div className="glass-card">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[15px] font-extrabold">🎚️ Band / frequency-range selection</span>
          <span className="chip !bg-brandIndigo/15 !text-brandIndigo">{selected.size} selected</span>
        </div>
        <div className="rounded-[18px] border border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#1e222b]/90 p-2.5 max-h-[188px] overflow-y-auto flex flex-wrap gap-1.5">
          {bandList.map((b) => (
            <button
              key={b}
              onClick={() => toggleBand(b)}
              className={`px-3 py-1.5 rounded-xl border text-xs transition ${
                selected.has(b)
                  ? 'bg-brandIndigo/15 text-brandIndigo dark:text-indigo-300 border-brandIndigo/45 font-extrabold'
                  : 'bg-black/[0.055] dark:bg-white/[0.07] text-[#686d76] border-black/[0.08] font-bold'
              }`}
            >
              {b}
            </button>
          ))}
        </div>
        <div className="flex gap-2.5 flex-wrap mt-3">
          <button onClick={() => setSelected(new Set(bandList))} className="px-4 py-2 rounded-xl bg-black/[0.055] dark:bg-white/[0.07] border border-black/10 text-xs font-bold">
            Select all supported bands
          </button>
          <button
            disabled={!prevPolicy}
            onClick={() => prevPolicy && setSelected(new Set(prevPolicy))}
            className="px-4 py-2 rounded-xl bg-black/[0.055] dark:bg-white/[0.07] border border-black/10 text-xs font-bold disabled:opacity-40"
          >
            Select previous policy (then apply each control)
          </button>
          <button
            disabled={selected.size === 0}
            onClick={applyBands}
            className="px-4 py-2 rounded-xl bg-brandIndigo text-white shadow-[0_6px_14px_rgba(91,107,225,0.28)] text-xs font-bold disabled:opacity-40"
          >
            Set allowed bands
          </button>
        </div>
        <p className="text-[13px] text-[#686d76] dark:text-gray-400 mt-3">{bandMsg}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">RSRP Signal Stability (dBm)</span><span className="text-[17px] font-black text-brandGreen">{state.rsrp} dBm</span></div><AreaChart data={series.cellSig} min={-110} max={-70} color="#16b864" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Cellular Throughput (DL / UL)</span><span className="text-[17px] font-black text-brandPink">{series.cellSpeed.at(-1)} Mbps</span></div><AreaChart data={series.cellSpeed} min={0} max={80} color="#ff3b5c" /></div>
      </div>
    </div>
  );
}