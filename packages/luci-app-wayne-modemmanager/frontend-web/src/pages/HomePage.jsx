// #### Explanation: gauge, quick actions, summary cards.
import React from 'react';
import HeroArc from '../components/HeroArc';
import { getTierColor, getTierLabel } from '../components/DuoStatusIcon';

export default function HomePage({ state, onNavigate, onToggleQuickAction, onCycleTier, onToggleLowPower }) {
  const carrierName = state.sim === 1 ? 'Telkomsel 4G+' : 'XL Axiata 4G';

  const quickActions = [
    { id: 'data', label: 'Mobile Data', active: state.mobileData && !state.airplane, status: state.airplane ? 'Blocked' : state.mobileData ? 'Connected' : 'Paused', accent: 'bg-brandGreen/15 text-brandGreen', iconBg: 'bg-brandGreen text-white', icon: 'M7 16V4m0 0L3 8m4-4 4 4M17 8v12m0 0 4-4m-4 4-4-4' },
    { id: 'frontFlash', label: 'Front Flash', active: state.frontFlash, status: state.frontFlash ? 'On (Warm)' : 'Off', accent: 'bg-brandAmber/15 text-amber-600', iconBg: 'bg-brandAmber text-white', icon: 'M12 2v3m6.36.64-2.12 2.12M22 12h-3M5 12H2m3.64-6.36 2.12 2.12' },
    { id: 'backFlash', label: 'Back Flash', active: state.backFlash, status: state.backFlash ? 'On (Dual LED)' : 'Off', accent: 'bg-brandAmber/15 text-amber-600', iconBg: 'bg-brandAmber text-white', icon: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z' },
    { id: 'airplane', label: 'Airplane Mode', active: state.airplane, status: state.airplane ? 'Active' : 'Off', accent: 'bg-brandBlue/15 text-brandBlue', iconBg: 'bg-brandBlue text-white', icon: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2 3 8l6 5-3 3H3l-1 1 3 2 2 3 1-1v-3l3-3 5 6z' },
    { id: 'sim', label: 'Switch SIM', active: true, status: `SIM ${state.sim} • ${state.sim === 1 ? 'Telkomsel' : 'XL'}`, accent: 'bg-brandGreen/15 text-brandGreen', iconBg: 'bg-brandGreen text-white', icon: 'M5 2h14v20H5zM9 12h6M9 16h6' },
  ];

  return (
    <div className="flex flex-col gap-5">
      {/* Hero Card */}
      <div className="glass-card flex flex-col items-center text-center py-6 px-5 relative">
        {/* #### Explanation: gauge centre. Sizes use cqw so they scale with the arc. */}
        <div className="relative w-[410px] max-w-full aspect-[400/232] [container-type:inline-size]">
          <div className="absolute inset-x-0 top-0 aspect-[400/220]">
            <HeroArc signalPct={state.signalPct} batPct={state.batPct} airplane={state.airplane} dark={state.dark}
              onSelectCellular={() => onNavigate('cellular')} onSelectBattery={() => onNavigate('battery')} />
          </div>
          <button onClick={() => onNavigate('usage')} className="absolute left-1/2 top-[22.75cqw] -translate-x-1/2 -translate-y-1/2 h-[14.5cqw] px-[4.5cqw] inline-flex items-center gap-[3.6cqw] whitespace-nowrap rounded-full bg-white/90 dark:bg-[#1e222b]/90 shadow-md">
            <svg viewBox="0 0 100 100" className="size-[7.8cqw]" fill="none" strokeLinecap="round">
              <path d="M24.7 82.8A40 40 0 1 1 75.3 82.8" stroke="var(--duo-track)" strokeWidth="9" />
              <path d="M24.7 82.8A40 40 0 1 1 75.3 82.8" stroke={getTierColor(state.batPct, state.dark)} strokeWidth="9" pathLength="100" strokeDasharray={`${Number(state.batPct) || 0} 110`} />
              <g stroke={state.wifiEnabled && !state.airplane ? 'var(--duo-fg)' : 'var(--duo-track)'} strokeWidth="7">
                <path d="M50 65h.1" strokeWidth="10" /><path d="M39 54Q50 44 61 54" /><path d="M29 43Q50 24 71 43" />
              </g>
            </svg>
            <span className="flex gap-[1cqw]">
              {[0, 1, 2, 3].map((i) => <span key={i} className={`size-[2cqw] rounded-full ${!state.airplane && i < state.signalBars ? 'bg-[var(--duo-fg)]' : 'bg-[var(--duo-track)]'}`} />)}
            </span>
            <span className="text-[4.1cqw] font-extrabold text-brandGreen">
              {state.airplane ? 'Airplane Mode' : `${state.mobileData ? '4G+' : 'No Data'} • ${state.wifiEnabled ? 'Wi-Fi 5' : 'Wi-Fi Off'}`}
            </span>
          </button>
          <div className="absolute inset-x-0 top-[40.25cqw] -translate-y-1/2 text-[20cqw] leading-none font-black tracking-tighter tabular-nums pointer-events-none">{state.batPct}%</div>
          <div className="absolute inset-x-0 top-[54.5cqw] -translate-y-1/2 whitespace-nowrap text-[3.9cqw] font-extrabold tracking-[0.11em] uppercase text-[#686d76] dark:text-gray-400">
            {state.airplane ? 'Airplane Mode' : state.batTemp >= 45 ? 'Running Hot' : state.batPct < 20 ? 'Battery Low' : 'System Optimal'} • {state.batTemp}°C • {state.batCurr} MA
          </div>
        </div>

        <div className="mt-3 flex items-center justify-center flex-wrap gap-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brandAmber/15 text-amber-700 dark:text-yellow-400 text-xs font-extrabold">
            ⚡ {state.chargeCounterMah.toLocaleString()} / 3,010 mAh • Est. 11h 45m remaining
          </div>
          <button onClick={onCycleTier} className="chip cursor-pointer">
            Preview Tiers: {state.batPct}% ({getTierLabel(state.batPct)})
          </button>
          <button onClick={onToggleLowPower} className="chip cursor-pointer">
            Low Power: {state.lowPower ? 'On' : 'Off'}
          </button>
        </div>
        <p className="text-[11.5px] font-semibold text-[#989da6] mt-2">
          Tip: Click left dots for <b>Cellular</b> • center status pill for <b>Status/Usage</b> • right dots for <b>Battery</b>
        </p>
      </div>

      {/* Today's Summary */}
      <div className="flex items-end justify-between gap-3 px-0.5 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Today&apos;s Summary</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">Quick actions, cellular radio &amp; daily data telemetry</p>
        </div>
        <span className="chip !bg-brandGreen/15 !text-brandGreen">
          {state.airplane ? 'Airplane Mode' : `SIM ${state.sim} Active`}
        </span>
      </div>

      {/* Quick Action Card */}
      <div className="glass-card">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[15px] font-extrabold"><span className="text-brandPurple">⚡</span> Quick Action</span>
          <span className="chip">Hardware &amp; Radio Controls</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {quickActions.map((qa) => (
            <button
              key={qa.id}
              onClick={() => onToggleQuickAction(qa.id)}
              className={`rounded-[20px] p-3.5 border border-black/[0.08] dark:border-white/[0.08] flex flex-col items-center gap-2 transition hover:-translate-y-0.5 active:scale-95 ${
                qa.active ? qa.accent : 'bg-black/[0.055] dark:bg-white/[0.07]'
              }`}
            >
              <div className={`w-10 h-10 rounded-[14px] grid place-items-center transition ${qa.active ? qa.iconBg : 'bg-white/90 dark:bg-[#1e222b] text-[#686d76]'}`}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <path d={qa.icon} />
                </svg>
              </div>
              <div className="text-xs font-bold">{qa.label}</div>
              <div className="text-[11px] font-semibold opacity-75">{qa.status}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Bento Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="glass-card md:col-span-2 lg:col-span-3 cursor-pointer" onClick={() => onNavigate('cellular')}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <span className="text-[15px] font-extrabold"><span className="text-brandGreen">📶</span> Cellular Network</span>
            <span className="chip !bg-brandGreen/15 !text-brandGreen">{state.airplane ? 'Offline' : state.bandSummaryChip}</span>
          </div>
          <div className="flex items-center justify-between flex-wrap gap-3.5">
            <div>
              <div className="text-[1.75rem] font-black tracking-tight">{state.airplane ? 'Radio Off (Airplane)' : carrierName}</div>
              <div className="text-[13.5px] text-[#686d76] dark:text-gray-400 font-semibold mt-1">
                Snapdragon X12 Modem • RSRP {state.rsrp} dBm • SINR 18.4 dB • SIM {state.sim}
              </div>
            </div>
            <div className="flex items-end gap-1.5 px-4 py-3 rounded-[18px] bg-black/[0.055] dark:bg-white/[0.07]">
              {[12, 18, 25, 32].map((h, i) => (
                <span key={h} className={`w-[7px] rounded ${!state.airplane && i < state.signalBars ? 'bg-brandGreen' : 'bg-black/15 dark:bg-white/15'}`} style={{ height: h }} />
              ))}
            </div>
          </div>
        </div>

        <div className="glass-card cursor-pointer" onClick={() => onNavigate('usage')}>
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold"><span className="text-brandPink">📱</span> Mobile Data Today</span><span className="chip !bg-brandPink/15 !text-brandPink">61% Quota</span></div>
          <div className="relative flex items-center justify-center h-[124px]">
            <svg width="116" height="116" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="46" fill="none" className="stroke-black/[0.06] dark:stroke-white/[0.08]" strokeWidth="14" />
              <circle cx="60" cy="60" r="46" fill="none" stroke="#ff3b5c" strokeWidth="14" strokeDasharray="176 289" strokeLinecap="round" transform="rotate(-90 60 60)" />
              <circle cx="60" cy="60" r="31" fill="none" stroke="#32a8ff" strokeWidth="10" strokeDasharray="110 195" strokeLinecap="round" transform="rotate(-90 60 60)" />
            </svg>
            <div className="absolute text-center"><div className="text-xl font-black">1.84</div><div className="text-[11px] font-bold text-[#686d76]">GB / 3 GB</div></div>
          </div>
          <div className="flex justify-between text-xs font-bold mt-1.5"><span className="text-brandPink">↓ 1.52 GB</span><span className="text-brandBlue">↑ 320 MB</span></div>
        </div>

        <div className="glass-card cursor-pointer" onClick={() => onNavigate('usage')}>
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold"><span className="text-brandBlue">💧</span> Wi-Fi Usage Today</span><span className="chip !bg-brandBlue/15 !text-brandBlue">802.11ac</span></div>
          <div className="flex items-center justify-around gap-3 h-[124px]">
            <div className="w-[78px] h-[108px] rounded-t-[14px] rounded-b-[22px] border-2 border-black/10 dark:border-white/10 bg-black/[0.055] dark:bg-white/[0.07] overflow-hidden flex items-end">
              <div className="w-full bg-gradient-to-b from-brandBlue/80 to-brandGreen/85 rounded-t-lg rounded-b-[18px]" style={{ height: '68%' }} />
            </div>
            <div className="flex flex-col gap-2">
              <div><div className="text-2xl font-black">12.4 GB</div><div className="text-xs font-bold text-[#686d76]">5 GHz • 390 Mbps</div></div>
              <div className="chip w-fit">SSID: wayne_5G</div>
            </div>
          </div>
        </div>

        <div className="glass-card cursor-pointer md:col-span-2 lg:col-span-1" onClick={() => onNavigate('battery')}>
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold"><span className="text-brandGreen">🔋</span> Battery Health</span><span className="chip !bg-brandGreen/15 !text-brandGreen">93% Est.</span></div>
          <div className="flex items-baseline justify-between">
            <span className="text-[2rem] font-black text-brandGreen tabular-nums">{state.batPct}%</span>
            <span className="text-[13px] font-extrabold text-[#686d76] tabular-nums">{state.batCurr} mA</span>
          </div>
          <div className="w-full h-[11px] rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden my-2">
            <div className="h-full transition-all duration-300" style={{ width: `${state.batPct}%`, background: getTierColor(state.batPct, state.dark) }} />
          </div>
          <div className="flex justify-between text-xs font-bold text-[#686d76]"><span>{state.batVolt} V • {state.batTemp}°C</span><span>13 Cycles</span></div>
        </div>
      </div>
    </div>
  );
}