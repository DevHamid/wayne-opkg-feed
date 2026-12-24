// #### Explanation: gauge, quick actions, summary cards. Every figure is a live
// reading; a reading the backend could not provide shows an em dash.
import React from 'react';
import HeroArc from '../components/HeroArc';
import { getTierColor, getTierLabel } from '../components/DuoStatusIcon';
import { DASH, fmt, fmtBytes, fmtDuration, fmtKbps, fmtTemp, fmtEta, pctOf } from '../lib/format';
import { htLabel } from '../lib/wifiLabel';

export default function HomePage({ v, dark, onNavigate, onAirplane, onFlash, flash, onSim, onPower, busy }) {
  const { bat, signal, cell, wifi, usage, mem } = v;
  const airplane = v.airplane.requested === true;
  const month = usage?.month || null;
  // #### Explanation: vnstat may have a lifetime total before it has a month
  // bucket (a fresh database, or the /proc/net/dev fallback). The Status page
  // already renders that total; the Home cards must use the same source instead
  // of showing an empty ring. The source chip says "since boot" when that is
  // what the number really is.
  const cellMonth = month?.cellular || usage?.cellular || null;
  const wifiMonth = month?.wifi || usage?.wifi || null;
  const usageSource = usage?.source || null;
  const usageIsSinceBoot = usageSource === 'proc_net_dev';
  const quota = usage?.quota || null;
  const dev = wifi.devices?.[0] || null;

  const statusLabel = airplane
    ? 'Airplane Mode'
    : bat.tempC !== null && bat.tempC >= 45
      ? 'Running Hot'
      : bat.pct !== null && bat.pct < 20
        ? 'Battery Low'
        : bat.pct === null
          ? 'Battery unknown'
          : 'System Optimal';

  const quickActions = [
    {
      id: 'airplane', label: 'Airplane Mode', active: airplane,
      status: airplane ? 'Active' : 'Off',
      accent: 'bg-brandBlue/15 text-brandBlue', iconBg: 'bg-brandBlue text-white',
      icon: 'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2 3 8l6 5-3 3H3l-1 1 3 2 2 3 1-1v-3l3-3 5 6z',
      onClick: onAirplane,
    },
    {
      id: 'frontFlash', label: 'Front Flash', active: flash.front === true,
      status: flash.front === null ? DASH : flash.front ? 'On (90 mA)' : 'Off',
      accent: 'bg-brandAmber/15 text-amber-600', iconBg: 'bg-brandAmber text-white',
      icon: 'M12 2v3m6.36.64-2.12 2.12M22 12h-3M5 12H2m3.64-6.36 2.12 2.12',
      onClick: () => onFlash('front'),
    },
    {
      id: 'backFlash', label: 'Back Flash', active: flash.back === true,
      status: flash.back === null ? DASH : flash.back ? 'On (Max)' : 'Off',
      accent: 'bg-brandAmber/15 text-amber-600', iconBg: 'bg-brandAmber text-white',
      icon: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z',
      onClick: () => onFlash('back'),
    },
    {
      id: 'sim', label: 'Switch SIM', active: cell.simSwitch === true,
      status: cell.simSlot === null ? DASH : `SIM ${cell.simSlot} • ${cell.simSwitch ? 'switchable' : 'only slot'}`,
      accent: 'bg-brandGreen/15 text-brandGreen', iconBg: 'bg-brandGreen text-white',
      icon: 'M5 2h14v20H5zM9 12h6M9 16h6',
      onClick: onSim,
    },
    {
      id: 'reboot', label: 'Reboot', active: false,
      status: 'Restarts the phone',
      accent: 'bg-brandBlue/15 text-brandBlue', iconBg: 'bg-brandBlue text-white',
      icon: 'M12 3a9 9 0 1 0 9 9',
      onClick: () => onPower('reboot'),
    },
    {
      id: 'poweroff', label: 'Power off', active: false,
      status: 'Shuts the phone down',
      accent: 'bg-brandPink/15 text-brandPink', iconBg: 'bg-brandPink text-white',
      icon: 'M12 2v9',
      onClick: () => onPower('poweroff'),
    },
  ];

  const cellUsed = cellMonth ? (cellMonth.rx_bytes || 0) + (cellMonth.tx_bytes || 0) : null;
  const wifiTotal = wifiMonth ? (wifiMonth.rx_bytes || 0) + (wifiMonth.tx_bytes || 0) : null;
  // #### Explanation: both rings measure against the SAME monthly quota — the
  // outer ring is cellular, the inner ring is Wi-Fi — instead of the inner arc
  // being a fixed 62% of the outer one (which was decoration, not a reading).
  const quotaBytes = typeof quota?.monthly_gb === 'number' && quota.monthly_gb > 0 ? quota.monthly_gb * 1e9 : null;
  // A vnstat fallback total has no quota figure of its own; derive the used
  // share from the same bytes the card prints rather than leaving the ring empty.
  const quotaUsedGb = typeof quota?.used_gb === 'number'
    ? quota.used_gb
    : quotaBytes !== null && cellUsed !== null ? cellUsed / 1e9 : null;
  const quotaPct = typeof quota?.pct === 'number'
    ? quota.pct
    : quotaBytes !== null && quotaUsedGb !== null ? (quotaUsedGb * 1e9 / quotaBytes) * 100 : null;
  const quotaFrac = typeof quotaPct === 'number' ? Math.max(0, Math.min(100, quotaPct)) : 0;
  const cellShare = quotaPct !== null ? quotaFrac : pctOf(cellUsed, quotaBytes);
  const wifiShareOfQuota = pctOf(wifiTotal, quotaBytes);
  const arcLen = (share, radius) => (share === null ? 0 : (Math.max(0, Math.min(100, share)) / 100) * 2 * Math.PI * radius);
  const cellArc = arcLen(cellShare, 46);
  const wifiArc = arcLen(wifiShareOfQuota, 31);
  const wifiShare = pctOf(wifiMonth?.rx_bytes, (wifiMonth?.rx_bytes || 0) + (wifiMonth?.tx_bytes || 0));
  // #### Explanation: a 0-length dash with strokeLinecap="round" still paints a
  // dot, so an empty month drew two stray bullets inside the ring.
  const ARC_MIN = 1.5;
  const monthUnknown = cellMonth === null && wifiMonth === null;
  const quotaLabel = quotaPct === null
    ? usageIsSinceBoot ? 'since boot' : DASH
    : `${fmt(quotaPct, 0)}% Quota`;

  return (
    <div className="flex flex-col gap-5">
      {/* Hero Card */}
      <div className="glass-card flex flex-col items-center text-center py-6 px-5 relative">
        <div className="relative w-[410px] max-w-full aspect-[400/232] [container-type:inline-size]">
          <div className="absolute inset-x-0 top-0 aspect-[400/220]">
            <HeroArc signalPct={signal.pct} batPct={bat.pct} airplane={airplane} dark={dark}
              onSelectCellular={() => onNavigate('cellular')} onSelectBattery={() => onNavigate('battery')} />
          </div>
          <button onClick={() => onNavigate('usage')} className="absolute left-1/2 top-[22.75cqw] -translate-x-1/2 -translate-y-1/2 h-[14.5cqw] px-[4.5cqw] inline-flex items-center gap-[3.6cqw] whitespace-nowrap rounded-full bg-white/90 dark:bg-[#1e222b]/90 shadow-md">
            <svg viewBox="0 0 100 100" className="size-[7.8cqw]" fill="none" strokeLinecap="round">
              <path d="M24.7 82.8A40 40 0 1 1 75.3 82.8" stroke="var(--duo-track)" strokeWidth="9" />
              {/* #### Explanation: a 0-length dash with a round cap still paints a
                  dot, which reads as a stray bullet inside the ring. Draw the
                  battery arc only when there is a percentage to show. */}
              {bat.pct !== null && bat.pct > 0 && (
                <path d="M24.7 82.8A40 40 0 1 1 75.3 82.8" stroke={getTierColor(bat.pct, dark)} strokeWidth="9" pathLength="100" strokeDasharray={`${Math.max(0, Math.min(100, bat.pct))} 110`} />
              )}
              <g stroke={wifi.enabled ? 'var(--duo-fg)' : 'var(--duo-track)'} strokeWidth="7">
                <path d="M50 65h.1" strokeWidth="10" /><path d="M39 54Q50 44 61 54" /><path d="M29 43Q50 24 71 43" />
              </g>
            </svg>
            <span className="flex gap-[1cqw]">
              {[0, 1, 2, 3].map((i) => <span key={i} className={`size-[2cqw] rounded-full ${!airplane && signal.bars !== null && i < signal.bars ? 'bg-[var(--duo-fg)]' : 'bg-[var(--duo-track)]'}`} />)}
            </span>
            <span className="text-[4.1cqw] font-extrabold text-brandGreen">
              {airplane ? 'Airplane Mode' : `${cell.data === null ? DASH : cell.data ? '4G Data' : 'No Data'} • ${wifi.enabled === null ? 'Wi-Fi ' + DASH : wifi.enabled ? 'Wi-Fi On' : 'Wi-Fi Off'}`}
            </span>
          </button>
          <div className="absolute inset-x-0 top-[40.25cqw] -translate-y-1/2 text-[20cqw] leading-none font-black tracking-tighter tabular-nums pointer-events-none">{bat.pct === null ? DASH : `${bat.pct}%`}</div>
          <div className="absolute inset-x-0 top-[54.5cqw] -translate-y-1/2 whitespace-nowrap text-[3.9cqw] font-extrabold tracking-[0.11em] uppercase text-[#686d76] dark:text-gray-400">
            {airplane ? 'Airplane Mode' : statusLabel} • {fmtTemp(bat.tempC)} • {fmt(bat.currentMa, 0, 'mA')}
          </div>
        </div>

        <div className="mt-3 flex items-center justify-center flex-wrap gap-2">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-brandAmber/15 text-amber-700 dark:text-yellow-400 text-xs font-extrabold">
            ⚡ {fmt(bat.chargeCounterMah, 0)} / {fmt(bat.fullMah, 0, 'mAh')}
            {bat.charging ? ` • full in ${fmtEta(bat.timeToFullS)}` : ` • est. ${fmtEta(bat.etaDischargeS)} left`}
          </div>
          <button onClick={() => onNavigate('battery')} className="chip cursor-pointer">
            Battery tier: {getTierLabel(bat.pct)}
          </button>
          <span className="chip">Poll: 1.4 s • window {v.samples.length}/60</span>
        </div>
        <p className="text-[11.5px] font-semibold text-[#989da6] mt-2">
          Tip: Click left dots for <b>Cellular</b> • center status pill for <b>Status/Usage</b> • right dots for <b>Battery</b>
        </p>
      </div>

      {/* Today's Summary */}
      <div className="flex items-end justify-between gap-3 px-0.5 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Today&apos;s Summary</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">Quick actions, cellular radio &amp; data telemetry</p>
        </div>
        <span className="chip !bg-brandGreen/15 !text-brandGreen">
          {airplane ? 'Airplane Mode' : cell.simSlot === null ? DASH : `SIM ${cell.simSlot} Active`}
        </span>
      </div>

      {/* Quick Action Card */}
      <div className="glass-card">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[15px] font-extrabold"><span className="text-brandPurple">⚡</span> Quick Action</span>
          <span className="chip">{busy ? 'Applying…' : 'Hardware & Radio Controls'}</span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {quickActions.map((qa) => (
            <button
              key={qa.id}
              disabled={busy}
              onClick={qa.onClick}
              className={`rounded-[20px] p-3.5 border border-black/[0.08] dark:border-white/[0.08] flex flex-col items-center gap-2 transition hover:-translate-y-0.5 active:scale-95 disabled:opacity-60 ${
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
            <span className="text-[15px] font-extrabold"><span className="text-brandGreen">📡</span> Cellular Network</span>
            <span className="chip !bg-brandGreen/15 !text-brandGreen">{airplane ? 'Offline' : signal.source === 'qmicli_nas' ? 'QMI NAS read' : signal.source || DASH}</span>
          </div>
          <div className="flex items-center justify-between flex-wrap gap-3.5">
            <div>
              <div className="text-[1.75rem] font-black tracking-tight">{airplane ? 'Radio Off (Airplane)' : cell.operator || DASH}</div>
              <div className="text-[13.5px] text-[#686d76] dark:text-gray-400 font-semibold mt-1">
                {cell.state || DASH} • RSRP {fmt(signal.rsrp, 0, 'dBm')} • SNR {fmt(signal.snr, 1, 'dB')} • {cell.simBadge || `SIM ${DASH}`}
              </div>
            </div>
            {/* #### Explanation: one tile per SIM slot the modem reports. Only the
                active slot is registered, so only it gets bars and a dBm value; a
                standby slot shows its card state and "no signal" instead of a
                second set of bars the radio cannot produce. */}
            <div className="flex flex-col gap-2 min-w-[212px]">
              {(cell.sims.length ? cell.sims : [{ slot: cell.simSlot, active: true, state: 'active', signal, operator: cell.operator }]).map((s) => (
                <div
                  key={s.slot ?? 'sim'}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-[16px] ${s.active ? 'bg-brandGreen/10' : 'bg-black/[0.045] dark:bg-white/[0.06]'}`}
                >
                  <span className="text-[12px] font-extrabold leading-tight">
                    SIM {s.slot ?? DASH}
                    <span className={`block text-[10.5px] font-bold ${s.active ? 'text-brandGreen' : 'text-[#8b9098]'}`}>
                      {s.active ? (s.operator || 'registered') : s.state === 'empty' ? 'no card' : 'standby'}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {s.active ? (
                      <span className="flex items-end gap-1">
                        {[12, 18, 25, 32].map((h, i) => (
                          <span key={h} className={`w-[6px] rounded ${!airplane && signal.bars !== null && i < signal.bars ? 'bg-brandGreen' : 'bg-black/15 dark:bg-white/15'}`} style={{ height: h }} />
                        ))}
                      </span>
                    ) : (
                      <span className="text-[10.5px] font-bold text-[#8b9098]">no signal</span>
                    )}
                    <span className="text-[13px] font-black tabular-nums w-[58px] text-right">
                      {s.active && !airplane ? fmt(signal.rsrp, 0, 'dBm') : DASH}
                    </span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="glass-card cursor-pointer" onClick={() => onNavigate('usage')}>
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold"><span className="text-brandPink">📱</span> Mobile Data (month)</span><span className="chip !bg-brandPink/15 !text-brandPink">{quotaLabel}</span></div>
          <div className="relative flex items-center justify-center h-[124px]">
            <svg width="116" height="116" viewBox="0 0 120 120">
              <circle cx="60" cy="60" r="46" fill="none" className="stroke-black/[0.06] dark:stroke-white/[0.08]" strokeWidth="14" />
              <circle cx="60" cy="60" r="31" fill="none" className="stroke-black/[0.06] dark:stroke-white/[0.08]" strokeWidth="10" />
              {cellArc >= ARC_MIN && (
                <circle cx="60" cy="60" r="46" fill="none" stroke="#ff3b5c" strokeWidth="14" strokeDasharray={`${cellArc.toFixed(1)} 289`} strokeLinecap="round" transform="rotate(-90 60 60)" />
              )}
              {wifiArc >= ARC_MIN && (
                <circle cx="60" cy="60" r="31" fill="none" stroke="#32a8ff" strokeWidth="10" strokeDasharray={`${wifiArc.toFixed(1)} 195`} strokeLinecap="round" transform="rotate(-90 60 60)" />
              )}
            </svg>
            <div className="absolute text-center">
              <div className="text-xl font-black">{quotaUsedGb === null ? DASH : fmt(quotaUsedGb, 2)}</div>
              <div className="text-[11px] font-bold text-[#686d76]">GB / {fmt(quota?.monthly_gb, 0)} GB</div>
            </div>
          </div>
          {monthUnknown ? (
            <p className="text-[11.5px] font-bold text-[#989da6] text-center mt-1.5">
              {usageIsSinceBoot ? 'since boot — vnstat has no month bucket yet' : 'vnstat has no month total yet — nothing counted this month'}
            </p>
          ) : (
            <div className="flex justify-between text-xs font-bold mt-1.5"><span className="text-brandPink">↓ {fmtBytes(cellMonth?.rx_bytes)}</span><span className="text-brandBlue">↑ {fmtBytes(cellMonth?.tx_bytes)}</span></div>
          )}
        </div>

        <div className="glass-card cursor-pointer" onClick={() => onNavigate('wifi')}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-[15px] font-extrabold"><span className="text-brandBlue">📶</span> Wi-Fi (month)</span>
            <span className="chip !bg-brandBlue/15 !text-brandBlue">{dev?.htmode ? (htLabel(dev.htmode) || DASH) : (wifi.enabled === null ? DASH : wifi.enabled ? 'on' : 'off')}</span>
          </div>
          <div className="flex items-center justify-around gap-3 h-[124px]">
            {wifiShare === null ? (
              <div className="w-[78px] h-[108px] rounded-[18px] border-2 border-dashed border-black/10 dark:border-white/10 grid place-items-center text-[10px] font-bold text-center text-[#989da6] px-2 leading-tight">
                no month traffic yet
              </div>
            ) : (
              <div className="w-[78px] h-[108px] rounded-t-[14px] rounded-b-[22px] border-2 border-black/10 dark:border-white/10 bg-black/[0.055] dark:bg-white/[0.07] overflow-hidden flex items-end">
                <div className="w-full bg-gradient-to-b from-brandBlue/80 to-brandGreen/85 rounded-t-lg rounded-b-[18px]" style={{ height: `${Math.max(2, Math.min(100, wifiShare))}%` }} />
              </div>
            )}
            <div className="flex flex-col gap-2">
              <div>
                <div className="text-2xl font-black">{fmtBytes(wifiTotal)}</div>
                <div className="text-xs font-bold text-[#686d76]">
                  {dev?.band || DASH} • {fmtKbps(dev?.bitrateKbps ?? wifi.linkKbps)}
                </div>
              </div>
              <div className="chip w-fit">SSID: {dev?.ssid || DASH}</div>
            </div>
          </div>
        </div>

        <div className="glass-card cursor-pointer md:col-span-2 lg:col-span-1" onClick={() => onNavigate('battery')}>
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold"><span className="text-brandGreen">🔋</span> Battery Health</span><span className="chip !bg-brandGreen/15 !text-brandGreen">{bat.healthPct === null ? DASH : `${fmt(bat.healthPct, 0)}% of design`}</span></div>
          <div className="flex items-baseline justify-between">
            <span className="text-[2rem] font-black text-brandGreen tabular-nums">{bat.pct === null ? DASH : `${bat.pct}%`}</span>
            <span className="text-[13px] font-extrabold text-[#686d76] tabular-nums">{fmt(bat.currentMa, 0, 'mA')}</span>
          </div>
          <div className="w-full h-[11px] rounded-full bg-black/[0.06] dark:bg-white/[0.08] overflow-hidden my-2">
            <div className="h-full transition-all duration-300" style={{ width: `${bat.pct === null ? 0 : Math.max(0, Math.min(100, bat.pct))}%`, background: getTierColor(bat.pct, dark) }} />
          </div>
          <div className="flex justify-between text-xs font-bold text-[#686d76]"><span>{fmt(bat.voltV, 3, 'V')} • {fmtTemp(bat.tempC)}</span><span>{fmt(bat.cycles, 0, 'cycles')}</span></div>
          <div className="flex justify-between text-xs font-bold text-[#686d76] mt-1"><span>RAM {fmtBytes(mem.usedB)} / {fmtBytes(mem.totalB)}</span><span>up {fmtDuration(v.uptimeS)}</span></div>
        </div>
      </div>
    </div>
  );
}
