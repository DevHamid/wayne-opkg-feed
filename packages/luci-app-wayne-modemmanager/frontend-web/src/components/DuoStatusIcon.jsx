// #### Explanation: ring = battery, the number sits in the ring's top gap, the
// Wi-Fi glyph sits on the ring centre, and the four signal dots ride the ring's
// bottom arc just outside it. Proportions are measured off the owner's reference
// complication (256 px canvas): ring R 28.5 %, stroke 4.3 %, number cap height
// 14.5 %, glyph height 20 %, dots 5.9 % wide at 32.4 % from the centre, ±9° and
// ±27° off straight down. A reading the backend could not provide draws an empty
// track and a dash; there is no default number.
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
  // Proportions measured off the owner's reference complication (256 px canvas,
  // converted to a 0-100 viewBox): ring centre 50/51, R 28.9, stroke 5.5, number
  // cap height 14.5 with its baseline at 34.4, glyph origin y 61.3 with arcs of
  // 10 and 17.4 units, four dots of r 2.95 at ±10° and ±31° off straight down.
  const cx = 50, cy = 51, R = 28.9, strokeW = 5.5;
  const rad = (d) => (d * Math.PI) / 180;
  const pt = (r, d, oy = cy) => [cx + r * Math.cos(rad(d)), oy + r * Math.sin(rad(d))];

  // #### Explanation: the ring is TWO arcs, not one, because the reference leaves
  // a gap at the top for the percentage and a gap at the bottom for the dots. A
  // single 264° arc put the dots on top of the stroke, where they read as merged
  // with the ring — the exact complaint this layout answers. Angles below are
  // degrees clockwise from 12 o'clock; -90° converts them to cos/sin space.
  const GAP_TOP = 32, GAP_BOT = 46;
  const SEGS = [[GAP_TOP, 180 - GAP_BOT], [180 + GAP_BOT, 360 - GAP_TOP]];
  const toSvg = (deg) => deg - 90;
  const segPath = (a, b) => {
    const [x0, y0] = pt(R, toSvg(a)), [x1, y1] = pt(R, toSvg(b));
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  const TRACK = SEGS.map(([a, b]) => segPath(a, b));

  const hasBat = typeof batPct === 'number' && Number.isFinite(batPct);
  const pct = hasBat ? Math.max(0, Math.min(100, batPct)) : 0;

  // #### Explanation: the ring drains from the BOTTOM, symmetrically around the
  // dot row — the owner's pick ("B for sure"). At 100 % the whole track is lit,
  // and every lost percent widens the bottom gap by the same amount on both
  // sides, so the top of the ring is solid at any level. Anchoring the fill at
  // 12 o'clock instead forced the leftover percent to sit beside the number, and
  // an 85 % battery then showed a pale notch at the top that read as a broken
  // ring (circled twice on the phone, once on each side).
  const gapHalf = GAP_BOT + ((1 - pct / 100) * (360 - 2 * GAP_TOP - 2 * GAP_BOT)) / 2;
  const fillEnds = [[GAP_TOP, 180 - gapHalf], [180 + gapHalf, 360 - GAP_TOP]];
  const fillSegs = [];
  SEGS.forEach(([a, b], i) => {
    const s = Math.max(a, fillEnds[i][0]);
    const e = Math.min(b, fillEnds[i][1]);
    // #### Explanation: a zero-length arc with a round cap still paints a dot,
    // so an empty ring has to draw nothing rather than a stub at the gap edge.
    if (e - s > 0.6) fillSegs.push(segPath(s, e));
  });

  const fg = dark ? '#f3f4f6' : '#2b2e34';
  const track = dark ? 'rgba(255,255,255,0.2)' : 'rgba(28,30,34,0.16)';
  const batColor = getTierColor(batPct, dark);
  const sigColor = getTierColor(signalPct, dark);
  const activeBars = airplane ? 0 : signalBars ?? 0;
  // #### Explanation: a lit glyph means the radio is ON, not that a signal was
  // measured — an AP has no station RSSI of its own, so an empty track whenever
  // no client reported one hid the indicator exactly when Wi-Fi was working.
  const wLvl = wifiIndicatorLevel(wifiOn, airplane, wifiStrength);

  // Glyph origin below the ring centre, arcs 10 / 17.4, wedge 5.9 tall.
  const wy = 61.3;
  const [w1sX, w1sY] = pt(10, -135, wy), [w1eX, w1eY] = pt(10, -45, wy);
  const [w2sX, w2sY] = pt(17.4, -135, wy), [w2eX, w2eY] = pt(17.4, -45, wy);
  const [q1X, q1Y] = pt(5.9, -135, wy), [q2X, q2Y] = pt(5.9, -45, wy);

  // #### Explanation: the dots sit IN the bottom gap on the ring's radius, so
  // their angle is 180° (straight down) ± 10° and ± 31° — writing 90° there put
  // the row down the right-hand side, which is what "the dots are not right"
  // looked like on the device.
  // #### Explanation: listed left to right (+31° lands on the left of the arc)
  // so the lit bars grow from the left the way a signal meter reads. Listing
  // them the other way round lit the row from the right and left the first bar
  // pale at three of four.
  const dots = [31, 10, -10, -31].map((a) => pt(R, toSvg(180 + a)));

  return (
    <svg viewBox="0 0 100 100" className={className} role="img"
      aria-label={`Battery ${hasBat ? Math.round(pct) + '%' : DASH}, signal ${activeBars} of 4, Wi-Fi ${wifiOn && !airplane ? 'on' : 'off'}`}>
      {TRACK.map((d, i) => (
        <path key={`t${i}`} d={d} fill="none" stroke={track} strokeWidth={strokeW} strokeLinecap="round" />
      ))}
      {fillSegs.map((d, i) => (
        <path key={`f${i}`} d={d} fill="none" stroke={batColor} strokeWidth={strokeW} strokeLinecap="round" />
      ))}
      <text x={cx} y="34.4" textAnchor="middle" fontSize="20" fontWeight="800" fill={fg}
        style={{ fontVariantNumeric: 'tabular-nums' }}>{hasBat ? Math.round(pct) : DASH}</text>
      {dots.map(([dx, dy], i) => (
        <circle key={i} cx={dx.toFixed(2)} cy={dy.toFixed(2)} r="2.8" fill={i < activeBars ? sigColor : track} />
      ))}
      <path d={`M ${cx} ${wy} L ${q1X.toFixed(2)} ${q1Y.toFixed(2)} A 5.9 5.9 0 0 1 ${q2X.toFixed(2)} ${q2Y.toFixed(2)} Z`} fill={wLvl >= 1 ? fg : track} />
      <path d={`M ${w1sX.toFixed(2)} ${w1sY.toFixed(2)} A 10 10 0 0 1 ${w1eX.toFixed(2)} ${w1eY.toFixed(2)}`} fill="none" stroke={wLvl >= 2 ? fg : track} strokeWidth="3.5" strokeLinecap="round" />
      <path d={`M ${w2sX.toFixed(2)} ${w2sY.toFixed(2)} A 17.4 17.4 0 0 1 ${w2eX.toFixed(2)} ${w2eY.toFixed(2)}`} fill="none" stroke={wLvl >= 3 ? fg : track} strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}
