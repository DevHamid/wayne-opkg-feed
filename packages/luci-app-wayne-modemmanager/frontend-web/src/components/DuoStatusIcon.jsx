// #### Explanation: ring = battery, number in the ring's top gap = that battery
// percentage, dots below the ring = cellular bars, arcs = Wi-Fi. A reading the
// backend could not provide draws as an empty track and a dash; no defaults.
import React from 'react';
import { DASH } from '../lib/format';
import { wifiIndicatorLevel } from '../lib/wifiMetrics';

export const getTierColor = (pct, dark) => {
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return dark ? 'rgba(255,255,255,0.2)' : 'rgba(28,30,34,0.16)';
  if (pct >= 80) return '#16b864';
  if (pct >= 35) return dark ? '#d4d4d8' : '#181a1f';
  if (pct >= 20) return '#eab308';
  return '#ff3b5c';
};

export const getTierLabel = (pct) => {
  if (typeof pct !== 'number' || !Number.isFinite(pct)) return DASH;
  if (pct >= 80) return 'Green';
  if (pct >= 35) return 'Black';
  if (pct >= 20) return 'Yellow';
  return 'Red';
};

export default function DuoStatusIcon({
  batPct = null,
  signalPct = null,
  signalBars = null,
  wifiOn = false,
  wifiStrength = 0,
  airplane = false,
  dark = false,
  className = 'w-12 h-12',
}) {
  // #### Explanation: the ring is the battery gauge and its top gap carries the
  // number, so the ring is smaller than the canvas and shifted up to leave room
  // for the dot row underneath — the reference complication the device owner
  // asked for (number in the gap, four dots outside the ring).
  const cx = 50, cy = 44, R = 33, strokeW = 7;
  const rad = (d) => (d * Math.PI) / 180;
  const pt = (r, d, oy = cy) => [cx + r * Math.cos(rad(d)), oy + r * Math.sin(rad(d))];

  const [sx, sy] = pt(R, 138), [ex, ey] = pt(R, 42);
  const arc = `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${R} ${R} 0 1 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
  const maxLen = 2 * Math.PI * R * (264 / 360);
  const hasBat = typeof batPct === 'number' && Number.isFinite(batPct);
  const pct = hasBat ? Math.max(0, Math.min(100, batPct)) : 0;
  const fillLen = Math.max(0.1, (pct / 100) * maxLen);

  const fg = dark ? '#f3f4f6' : '#2b2e34';
  const track = dark ? 'rgba(255,255,255,0.2)' : 'rgba(28,30,34,0.16)';
  const batColor = getTierColor(batPct, dark);
  const sigColor = getTierColor(signalPct, dark);
  const activeBars = airplane ? 0 : signalBars ?? 0;
  // #### Explanation: a lit glyph means the radio is ON, not that a signal was
  // measured — an AP has no station RSSI of its own, and an empty track whenever
  // no client reported one hid the indicator exactly when Wi-Fi was working.
  const wLvl = wifiIndicatorLevel(wifiOn, airplane, wifiStrength);

  // #### Explanation: glyph sits on the ring centre, its two arcs and the solid
  // wedge are scaled to the smaller ring (inner radius 29.5); the four signal
  // dots sit OUTSIDE the ring, in a straight row centred on x=50.
  const wy = 48;
  const dotY = 88;
  const [w1sX, w1sY] = pt(11.5, -135, wy), [w1eX, w1eY] = pt(11.5, -45, wy);
  const [w2sX, w2sY] = pt(18.5, -135, wy), [w2eX, w2eY] = pt(18.5, -45, wy);
  const [q1X, q1Y] = pt(5.9, -135, wy), [q2X, q2Y] = pt(5.9, -45, wy);

  return (
    <svg viewBox="0 0 100 100" className={className} role="img"
      aria-label={`Battery ${hasBat ? Math.round(pct) + '%' : DASH}, signal ${activeBars} of 4, Wi-Fi ${wifiOn && !airplane ? 'on' : 'off'}`}>
      <path d={arc} fill="none" stroke={track} strokeWidth={strokeW} strokeLinecap="round" />
      <path d={arc} fill="none" stroke={batColor} strokeWidth={strokeW} strokeLinecap="round" strokeDasharray={`${fillLen.toFixed(2)} ${maxLen + 10}`} />
      <text x={cx} y={29} textAnchor="middle" fontSize="15" fontWeight="800" fill={fg}
        style={{ fontVariantNumeric: 'tabular-nums' }}>{hasBat ? Math.round(pct) : DASH}</text>
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={(cx + (i - 1.5) * 8.4).toFixed(2)} cy={dotY} r="3.1" fill={i < activeBars ? sigColor : track} />
      ))}
      <path d={`M ${cx} ${wy} L ${q1X.toFixed(2)} ${q1Y.toFixed(2)} A 5.9 5.9 0 0 1 ${q2X.toFixed(2)} ${q2Y.toFixed(2)} Z`} fill={wLvl >= 1 ? fg : track} />
      <path d={`M ${w1sX.toFixed(2)} ${w1sY.toFixed(2)} A 11.5 11.5 0 0 1 ${w1eX.toFixed(2)} ${w1eY.toFixed(2)}`} fill="none" stroke={wLvl >= 2 ? fg : track} strokeWidth="4.6" strokeLinecap="round" />
      <path d={`M ${w2sX.toFixed(2)} ${w2sY.toFixed(2)} A 18.5 18.5 0 0 1 ${w2eX.toFixed(2)} ${w2eY.toFixed(2)}`} fill="none" stroke={wLvl >= 3 ? fg : track} strokeWidth="4.6" strokeLinecap="round" />
    </svg>
  );
}
