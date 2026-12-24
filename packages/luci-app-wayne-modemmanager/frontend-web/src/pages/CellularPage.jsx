// #### Explanation: modem detail and band policy. Signal, operator, registration
// and IP come from the live snapshot; bands come from `get_bands` and are only
// changed through the backend, which read-backs the result.
import React, { useEffect, useState } from 'react';
import AreaChart from '../components/AreaChart';
import { getTierLabel } from '../components/DuoStatusIcon';
import { callWayneRpc, isLive } from '../api/ubus';
import { DASH, fmt, fmtDuration, fmtMbps } from '../lib/format';

const NET_PRESETS = [
  { id: 'auto', label: 'Auto (2G/3G/4G)' },
  { id: 'lte_3g', label: '4G + 3G' },
  { id: 'lte_only', label: '4G only (lock LTE)' },
  { id: '3g_2g', label: '3G + 2G' },
  { id: 'gsm_only', label: '2G only' },
];

export default function CellularPage({ v, onSim, onSimSlot, onRestart, busy }) {
  const [bands, setBands] = useState(null);
  const [selected, setSelected] = useState(new Set());
  const [applied, setApplied] = useState(new Set());
  const [prevPolicy, setPrevPolicy] = useState(null);
  const [bandMsg, setBandMsg] = useState('');
  const [bandBusy, setBandBusy] = useState(false);
  const [netBusy, setNetBusy] = useState(false);
  const [netMsg, setNetMsg] = useState('');
  const [bootReapply, setBootReapply] = useState(() => v.cell.reapplyBoot === true);
  const [bootBusy, setBootBusy] = useState(false);
  const [bootMsg, setBootMsg] = useState('');
  const [apnDraft, setApnDraft] = useState(v.apn || '');
  const [apnMsg, setApnMsg] = useState('');
  const [apnBusy, setApnBusy] = useState(false);

  // #### Explanation: the APN is what the modem dials; the old modem.js form
  // wrote wayne-modem.main.apn which netifd never reads. The backend writes
  // network.wwan.apn and wayne_dash.global.apn and reads both back.
  useEffect(() => {
    if (v.apn) setApnDraft(v.apn);
  }, [v.apn]);

  const saveApn = async () => {
    const apn = apnDraft.trim();
    if (!apn) { setApnMsg('Enter an APN first.'); return; }
    setApnBusy(true);
    try {
      const r = await callWayneRpc('set_apn', { apn, confirmation: 'confirm-apn' }).catch(() => null);
      setApnMsg(r?.ok ? (r.detail || 'APN saved.') : `Not saved: ${r?.error || 'RPC failed'}`);
    } finally {
      setApnBusy(false);
    }
  };

  // Keep the toggle in sync with the live snapshot: the backend is the arbiter
  // of the UCI flag, not local optimistic state.
  useEffect(() => {
    setBootReapply(v.cell.reapplyBoot === true);
  }, [v.cell.reapplyBoot]);

  // #### Explanation: the persistence switch writes the UCI flag (the durable
  // source of intent). The boot helper re-applies it after the modem registers;
  // modem NV persistence is unverified and is not claimed.
  const toggleBootReapply = async () => {
    setBootBusy(true);
    try {
      const next = !bootReapply;
      const r = await callWayneRpc('set_radio_policy', { reapply_boot: next, confirmation: 'confirm-radio-policy' }).catch(() => null);
      if (r?.ok) {
        setBootReapply(next);
        setBootMsg(r.detail || 'Saved.');
      } else {
        setBootMsg(`Not saved: ${r?.error || 'RPC failed'}`);
      }
    } finally {
      setBootBusy(false);
    }
  };

  // #### Explanation: network-mode lock. The backend sets allowed modes and
  // reads the result back from the modem; nothing is claimed before that.
  const applyNetMode = async (preset) => {
    setNetBusy(true);
    try {
      const r = await callWayneRpc('set_network_mode', { preset, confirmation: 'confirm-network-mode' }).catch(() => null);
      setNetMsg(r?.ok ? (r.detail || 'Network mode applied.') : `Not applied: ${r?.error || 'RPC failed'}`);
    } finally {
      setNetBusy(false);
    }
  };

  // #### Explanation: only the modem's own list is shown; the backend rejects
  // anything the modem does not advertise.
  const loadBands = () => callWayneRpc('get_bands').then((r) => {
    if (!r?.ok) {
      setBandMsg(`Bands unavailable: ${r?.error || 'no answer'}`);
      return;
    }
    setBands(r.supported);
    setSelected(new Set(r.current));
    setApplied(new Set(r.current));
    setBandMsg(`${r.current.length} of ${r.supported.length} advertised bands are currently allowed.`);
  }).catch(() => setBandMsg('Bands unavailable: RPC failed'));

  useEffect(() => {
    if (isLive()) loadBands();
  }, []);

  const toggleBand = (b) => {
    const next = new Set(selected);
    if (next.has(b)) next.delete(b);
    else next.add(b);
    setSelected(next);
  };

  const applyBands = async () => {
    if (!selected.size) return;
    setBandBusy(true);
    try {
      const arr = [...selected];
      const res = await callWayneRpc('set_allowed_bands', { bands: arr }).catch(() => null);
      if (!res?.ok) {
        setBandMsg(`Not applied: ${res?.error || 'RPC failed'}`);
        return;
      }
      setPrevPolicy(new Set(applied));
      setApplied(new Set(arr));
      setBandMsg(`Applied ${arr.length} allowed bands (${arr.filter((b) => b.startsWith('eutran-')).length} LTE). The modem re-registers with the new set.`);
    } finally {
      setBandBusy(false);
    }
  };

  const lteBands = [...applied].filter((b) => b.startsWith('eutran-'));

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Cellular Modem &amp; Radio</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">
            {v.model || 'wayne'} • ModemManager + QMI NAS reads
          </p>
        </div>
        <span className="chip !bg-brandGreen/15 !text-brandGreen">{v.cell.simSlot === null ? `SIM ${DASH}` : `SIM ${v.cell.simSlot} active`}</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[15px] font-extrabold">📡 Carrier &amp; Registration</span>
            <span className={`chip ${v.cell.data ? '!bg-brandGreen/15 !text-brandGreen' : '!bg-brandAmber/15 !text-amber-700'}`}>
              {v.airplane.requested ? 'Radio disabled' : v.cell.registration || v.cell.state || DASH}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>Operator</span><span className="font-extrabold">{v.cell.operator || DASH}</span></div>
              <div className="kv-row"><span>Active SIM slot</span><span className="font-extrabold">{fmt(v.cell.simSlot, 0)}</span></div>
              <div className="kv-row"><span>Modem state</span><span className="font-extrabold">{v.cell.state || DASH}</span></div>
              <div className="kv-row"><span>Allowed LTE bands</span><span className="font-extrabold">{applied.size ? `${lteBands.length} LTE` : DASH}</span></div>
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>APN</span><span className="font-extrabold">{v.apn || DASH}</span></div>
              <div className="kv-row"><span>Interface / IPv4</span><span className="font-extrabold">{v.net ? `${v.net.device || DASH} • ${v.net.ipv4 || DASH}` : DASH}</span></div>
              <div className="kv-row"><span>Gateway</span><span className="font-extrabold">{v.net?.gateway || DASH}</span></div>
              <div className="kv-row"><span>SIM inventory age</span><span className="font-extrabold">{v.cell.simAgeS === null ? DASH : fmtDuration(v.cell.simAgeS)}</span></div>
            </div>
          </div>
        </div>

        <div className="glass-card">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[15px] font-extrabold">📊 RF Signal Quality</span>
            <span className="chip !bg-brandBlue/15 !text-brandBlue">{v.signal.pct === null ? DASH : `${fmt(v.signal.pct, 0)}% • ${getTierLabel(v.signal.pct)}`}</span>
          </div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>RSRP</span><span className="font-extrabold tabular-nums">{fmt(v.signal.rsrp, 0, 'dBm')}</span></div>
            <div className="kv-row"><span>RSRQ</span><span className="font-extrabold tabular-nums">{fmt(v.signal.rsrq, 0, 'dB')}</span></div>
            <div className="kv-row"><span>RSSI</span><span className="font-extrabold tabular-nums">{fmt(v.signal.rssi, 0, 'dBm')}</span></div>
            <div className="kv-row"><span>SINR / SNR</span><span className="font-extrabold tabular-nums">{fmt(v.signal.snr, 1, 'dB')}</span></div>
            <div className="kv-row"><span>Source</span><span className="font-extrabold">{v.signal.source || DASH}</span></div>
          </div>
        </div>
      </div>

      {/* APN editor — the dashboard only showed the APN; the old modem.js form
          wrote a key netifd never reads. The backend writes network.wwan.apn and
          wayne_dash.global.apn and reads them back. */}
      <div className="glass-card">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[15px] font-extrabold">🌐 APN</span>
          <span className="chip !bg-brandBlue/15 !text-brandBlue">{v.apn || DASH}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={apnDraft}
            onChange={(e) => setApnDraft(e.target.value)}
            maxLength={100}
            placeholder="internet"
            aria-label="APN"
            className="flex-1 min-w-[160px] px-3 py-2 rounded-xl border border-black/10 bg-white/90 dark:bg-[#1e222b] text-[15px] font-extrabold"
          />
          <button
            type="button"
            disabled={apnBusy}
            onClick={saveApn}
            className="px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.055] dark:bg-white/[0.07] text-xs font-extrabold disabled:opacity-50"
          >
            Save APN
          </button>
        </div>
        {apnMsg ? <p role="status" className="mt-2 text-xs font-bold">{apnMsg}</p> : null}
      </div>

      {/* #### Explanation: every slot the modem can read, side by side. The modem
          registers on one slot at a time, so the standby slot carries a card and
          no network; printing bars for it would invent a reading. */}
      <div className="glass-card">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[15px] font-extrabold">📶 SIM slots</span>
          <span className="chip">{v.cell.simBadge || DASH}</span>
        </div>
        <p className="text-[11px] font-bold text-[#8b9098] mb-3">
          this modem registers on one slot at a time; a standby slot has a card but no network of its own
        </p>
        {v.cell.sims.length ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {v.cell.sims.map((s) => (
              <div key={s.slot} className={`rounded-[18px] p-3.5 ${s.active ? 'bg-brandGreen/10' : 'bg-black/[0.045] dark:bg-white/[0.06]'}`}>
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-extrabold">SIM {s.slot}</span>
                  <span className={`chip ${s.active ? '!bg-brandGreen/20 !text-brandGreen' : ''}`}>{s.state}</span>
                </div>
                <div className="mt-2 flex flex-col gap-1.5">
                  <div className="kv-row"><span>Card</span><span className="font-extrabold">{s.present ? 'present' : 'absent'}{s.usimReady ? ' • USIM ready' : ''}</span></div>
                  <div className="kv-row"><span>Operator</span><span className="font-extrabold">{s.operator || DASH}</span></div>
                  <div className="kv-row"><span>RSRP</span><span className="font-extrabold tabular-nums">{s.active ? fmt(s.signal?.rsrp, 0, 'dBm') : DASH}</span></div>
                  <div className="kv-row"><span>SNR</span><span className="font-extrabold tabular-nums">{s.active ? fmt(s.signal?.snr, 1, 'dB') : DASH}</span></div>
                </div>
                <p className="mt-2 text-[10.5px] font-semibold text-[#8b9098] leading-snug">{s.note}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs font-bold text-[#6b7280]">
            No slot inventory: qmicli UIM has not answered since boot (the switch capability is unknown until it does).
          </p>
        )}
      </div>

      {/* SIM slot + network-mode lock — merged in from the old Radio page */}
      <div className="glass-card">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[15px] font-extrabold">📶 SIM slot &amp; network mode</span>
          <span className="chip !bg-brandGreen/15 !text-brandGreen">{v.cell.networkMode || DASH}</span>
        </div>
        <div className="flex flex-wrap gap-2 mb-3">
          {[1, 2].map((s) => (
            <button
              key={s}
              disabled={busy}
              onClick={() => onSimSlot(s)}
              className={`px-3.5 py-2 rounded-xl border text-xs font-extrabold transition disabled:opacity-50 ${
                v.cell.simSlot === s
                  ? 'bg-brandGreen text-white border-brandGreen shadow'
                  : 'bg-black/[0.055] dark:bg-white/[0.07] border-black/10'
              }`}
            >
              {v.cell.simSlot === s ? `SIM ${s} • active` : `Switch to SIM ${s}`}
            </button>
          ))}
          {/* Recovery after a switch is a full reboot: the old "restart
              modem" (modem-boot) also powers down wlan_pd, and the WLAN
              firmware then refuses the WLFW capability request
              (QMI INCOMPATIBLE_STATE) - Wi-Fi stays off the air and IPA mux
              cannot re-enable until the phone reboots. */}
          <button
            disabled={busy}
            onClick={() => onRestart && onRestart()}
            className="px-3.5 py-2 rounded-xl border border-black/10 dark:border-white/10 bg-black/[0.055] dark:bg-white/[0.07] text-xs font-extrabold disabled:opacity-50"
          >
            ⟳ Reboot device
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {NET_PRESETS.map((p) => (
            <button
              key={p.id}
              disabled={netBusy}
              onClick={() => applyNetMode(p.id)}
              className="px-3 py-1.5 rounded-xl border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.055] dark:bg-white/[0.07] text-xs font-bold disabled:opacity-40"
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="text-[13px] text-[#686d76] dark:text-gray-400 mt-3">
          {netMsg || 'Allowed modes are set on the modem and read back; the modem re-registers afterwards. Switching a SIM also re-enables the modem, because ModemManager disables it after a UIM change. If data does not come back, Reboot - a modem-subsystem restart takes Wi-Fi down with it and cannot restore the IPA mux.'}
        </p>

        {/* Keep band/mode after reboot — the persistence control the owner asked
            to restore. The UCI flag is the durable source of intent; the boot
            helper re-applies the saved policy after the modem registers. */}
        <div className="mt-4 flex items-center justify-between gap-3 rounded-[18px] border border-black/[0.08] dark:border-white/[0.08] bg-black/[0.035] dark:bg-white/[0.06] p-3.5">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="text-[14px] font-extrabold">Keep band/mode after reboot</span>
            <span className="text-[12px] text-[#686d76] dark:text-gray-400 leading-snug">
              When on, the last verified band/mode policy is re-applied at boot after the modem registers.
              UCI is the durable source of intent; the modem's own NV persistence is not verified.
            </span>
            {bootMsg && <span className="text-[12px] font-bold text-brandIndigo dark:text-indigo-300">{bootMsg}</span>}
          </div>
          <button
            role="switch"
            aria-checked={bootReapply}
            disabled={bootBusy || busy}
            onClick={toggleBootReapply}
            className={`relative shrink-0 w-[52px] h-[30px] rounded-full transition-colors disabled:opacity-50 ${
              bootReapply ? 'bg-brandGreen' : 'bg-black/20 dark:bg-white/20'
            }`}
          >
            <span className={`absolute top-[3px] left-[3px] size-6 rounded-full bg-white shadow transition-transform ${bootReapply ? 'translate-x-[22px]' : ''}`} />
          </button>
        </div>
      </div>

      {/* Band / frequency-range selection */}
      <div className="glass-card">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[15px] font-extrabold">🎚️ Band / frequency-range selection</span>
          <span className="chip !bg-brandIndigo/15 !text-brandIndigo">{bands ? `${selected.size} selected` : DASH}</span>
        </div>
        <div className="rounded-[18px] border border-black/[0.08] dark:border-white/[0.08] bg-white/90 dark:bg-[#1e222b]/90 p-2.5 max-h-[188px] overflow-y-auto flex flex-wrap gap-1.5">
          {bands ? bands.map((b) => (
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
          )) : <span className="text-xs font-bold text-[#686d76] px-1 py-1">No band list from the modem.</span>}
        </div>
        <div className="flex gap-2.5 flex-wrap mt-3">
          <button disabled={!bands} onClick={() => setSelected(new Set(bands))} className="px-4 py-2 rounded-xl bg-black/[0.055] dark:bg-white/[0.07] border border-black/10 text-xs font-bold disabled:opacity-40">
            Select all supported bands
          </button>
          <button
            disabled={!prevPolicy}
            onClick={() => prevPolicy && setSelected(new Set(prevPolicy))}
            className="px-4 py-2 rounded-xl bg-black/[0.055] dark:bg-white/[0.07] border border-black/10 text-xs font-bold disabled:opacity-40"
          >
            Restore previous selection
          </button>
          <button
            disabled={!bands || selected.size === 0 || bandBusy}
            onClick={applyBands}
            className="px-4 py-2 rounded-xl bg-brandIndigo text-white shadow-[0_6px_14px_rgba(91,107,225,0.28)] text-xs font-bold disabled:opacity-40"
          >
            {bandBusy ? 'Applying…' : 'Set allowed bands'}
          </button>
        </div>
        <p className="text-[13px] text-[#686d76] dark:text-gray-400 mt-3">
          {bandMsg || 'A band set restricts the frequency range; it does not lock an EARFCN, tower or PCI. Keep non-LTE bands if you want fallback.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">RSRP Signal (dBm)</span><span className="text-[17px] font-black text-brandGreen">{fmt(v.signal.rsrp, 0, 'dBm')}</span></div>
          <AreaChart data={v.series.rsrp} min={-120} max={-60} color="#16b864" />
        </div>
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Cellular Throughput (RX / TX)</span><span className="text-[17px] font-black text-brandPink">{fmtMbps(v.latest.cellRxBps)}</span></div>
          <AreaChart data={v.series.cellRxBps} secondData={v.series.cellTxBps} min={0} max={Math.max(1, v.latest.cellRxBps || 0, v.latest.cellTxBps || 0) * 2} color="#ff3b5c" secondColor="#32a8ff" />
        </div>
      </div>
    </div>
  );
}
