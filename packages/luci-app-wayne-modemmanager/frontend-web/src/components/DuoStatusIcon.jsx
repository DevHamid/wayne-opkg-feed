// #### Explanation: ring = battery, dots = signal, arcs = Wi-Fi. A reading the
// backend could not provide draws as an empty track; no default percentage.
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
  const cx = 50, cy = 50, R = 40;
  const rad = (d) => (d * Math.PI) / 180;
  const pt = (r, d, oy = cy) => [cx + r * Math.cos(rad(d)), oy + r * Math.sin(rad(d))];

  const [sx, sy] = pt(R, 138), [ex, ey] = pt(R, 42);
  const arc = `M ${sx.toFixed(2)} ${sy.toFixed(2)} A ${R} ${R} 0 1 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`;
  const maxLen = 2 * Math.PI * R * (264 / 360);
  const pct = typeof batPct === 'number' && Number.isFinite(batPct) ? Math.max(0, Math.min(100, batPct)) : 0;
  const fillLen = Math.max(0.1, (pct / 100) * maxLen);

  const fg = dark ? '#f3f4f6' : '#2b2e34';
  const track = dark ? 'rgba(255,255,255,0.2)' : 'rgba(28,30,34,0.16)';
  const batColor = getTierColor(batPct, dark);
  const sigColor = getTierColor(signalPct, dark);
  const activeBars = airplane ? 0 : signalBars ?? 0;
  // #### Explanation: a lit glyph means the radio is ON, not that a signal was
  // measured — an AP has no station RSSI of its own, and the previous rule drew
  // an empty track whenever no client reported one, so the indicator vanished
  // exactly when Wi-Fi was working.
  const wLvl = wifiIndicatorLevel(wifiOn, airplane, wifiStrength);

  // #### Explanation: glyph origin 55 and dot row 69 centre the glyph+row block
  // (28.0..71.8) inside the ring's inner circle (13.9..86.1); at wy=66 the block
  // sat 4.9 below centre.
  const wy = 55;
  const dotY = 69;
  const [w1sX, w1sY] = pt(17, -135, wy), [w1eX, w1eY] = pt(17, -45, wy);
  const [w2sX, w2sY] = pt(27, -135, wy), [w2eX, w2eY] = pt(27, -45, wy);
  const [q1X, q1Y] = pt(8.4, -135, wy), [q2X, q2Y] = pt(8.4, -45, wy);

  return (
    <svg viewBox="0 0 100 100" className={className}>
      <path d={arc} fill="none" stroke={track} strokeWidth="7.8" strokeLinecap="round" />
      <path d={arc} fill="none" stroke={batColor} strokeWidth="7.8" strokeLinecap="round" strokeDasharray={`${fillLen.toFixed(2)} ${maxLen + 10}`} />
      {/* #### Explanation: the four signal dots are a straight row centred on the
          ring's vertical axis, not points on an arc. On radius 31 the angles
          126..72 were not symmetric about 90 either (offsets -36,-18,0,+18), so
          the row sat low-left and hugged the ring instead of reading as a meter.
          Row y and the glyph origin are picked so the glyph+row block is centred
          inside the ring's inner edge (radius 36.1). */}
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={(cx + (i - 1.5) * 8.6).toFixed(2)} cy={dotY} r="2.8" fill={i < activeBars ? sigColor : track} />
      ))}
      <path d={`M ${cx} ${wy} L ${q1X.toFixed(2)} ${q1Y.toFixed(2)} A 8.4 8.4 0 0 1 ${q2X.toFixed(2)} ${q2Y.toFixed(2)} Z`} fill={wLvl >= 1 ? fg : track} />
      <path d={`M ${w1sX.toFixed(2)} ${w1sY.toFixed(2)} A 17 17 0 0 1 ${w1eX.toFixed(2)} ${w1eY.toFixed(2)}`} fill="none" stroke={wLvl >= 2 ? fg : track} strokeWidth="6.2" strokeLinecap="round" />
      <path d={`M ${w2sX.toFixed(2)} ${w2sY.toFixed(2)} A 27 27 0 0 1 ${w2eX.toFixed(2)} ${w2eY.toFixed(2)}`} fill="none" stroke={wLvl >= 3 ? fg : track} strokeWidth="6.2" strokeLinecap="round" />
    </svg>
  );
}
