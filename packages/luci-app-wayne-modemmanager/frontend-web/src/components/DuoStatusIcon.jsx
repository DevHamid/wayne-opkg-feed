// #### Explanation: ring = battery, the number sits in a slot cut between the
// ring's two top ends, and the four signal dots ride the ring's bottom gap. Geometry is a
// port of the owner's reference (the iPhone-Duo-New-Status-Icon CSS, whose 1em
// coordinate system maps straight onto this 100-unit viewBox): ring R 46.5 with a
// 7-unit stroke over 240° starting at the bottom-left, a 120° gap at the bottom
// for the dots, Wi-Fi arcs of R 30.5 and 17.9 with round caps, and four r-5 dots
// whose outer pair sits 5.5 units higher than the middle pair. A reading the
// backend could not provide draws an empty track and a dash; there is no default
// number.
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
  // #### Explanation: the reference draws the ring as one open arc — 240° of
  // track whose ends meet a 120° gap at the bottom — and the charge grows
  // CLOCKWISE from the bottom-left end (240°). Every reference step the owner
  // sent matches that anchor: a quarter battery lights the 8-to-10 o'clock band,
  // half lights the whole left side, 85 % leaves only a sliver pale on the right.
  // Anchoring the fill anywhere else (at 12 o'clock, or draining symmetrically
  // around the dots) put the pale remainder where the reference never shows it.
  // #### Explanation: the percentage has to sit BETWEEN the two top ends, not
  // inside the ring — the owner's correction against 1.3.26, where the digits
  // floated in the middle of a closed top. So the track is split into a left run
  // (240°→316°) and a right run (44°→120°). The slot is 44° a side, measured off
  // the owner's own 74 % shot: there the digits reach ~10 px above the arc caps
  // and the caps sit a further 20 px out, so the digits read as standing in the
  // opening rather than squeezed between two stubs.
  const cx = 50, cy = 50, R = 46.5, strokeW = 7;
  const ARC = 240, START = 240, GAP_TOP = 44, GAP_BOT = 60;
  const SEGS = [[START, 360 - GAP_TOP], [GAP_TOP, START + ARC - 360]];
  const rad = (d) => (d * Math.PI) / 180;
  // #### Explanation: 0° is 12 o'clock and the angle runs clockwise, so sin
  // drives x and minus-cos drives y.
  const pt = (r, deg, oy = cy) => [cx + r * Math.sin(rad(deg)), oy - r * Math.cos(rad(deg))];
  const arcPath = (r, a, b, oy = cy) => {
    const [x0, y0] = pt(r, a, oy), [x1, y1] = pt(r, b, oy);
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };
  const TRACK = SEGS.map(([a, b]) => arcPath(R, a, b));

  const hasBat = typeof batPct === 'number' && Number.isFinite(batPct);
  const pct = hasBat ? Math.max(0, Math.min(100, batPct)) : 0;

  // #### Explanation: the charge runs from 240° clockwise and is then clipped to
  // the two runs, so it never paints across the slot the digits live in — the
  // step that crossed 12 o'clock simply stops at the slot's left edge and
  // reappears at its right edge. A zero-length arc with a round cap still paints
  // a dot, so an empty ring draws nothing rather than a stub at the gap edge.
  const sweep = (pct / 100) * ARC;
  const end = START + sweep;
  const FILL = [];
  if (sweep > 0.6) {
    FILL.push([START, Math.min(end, 360 - GAP_TOP)]);
    if (end > 360) FILL.push([GAP_TOP, Math.min(end - 360, START + ARC - 360)]);
  }

  const fg = dark ? '#f3f4f6' : '#2b2e34';
  const track = dark ? 'rgba(255,255,255,0.2)' : 'rgba(28,30,34,0.16)';
  const batColor = getTierColor(batPct, dark);
  const sigColor = getTierColor(signalPct, dark);
  const activeBars = airplane ? 0 : signalBars ?? 0;
  // #### Explanation: a lit glyph means the radio is ON, not that a signal was
  // measured — an AP has no station RSSI of its own, so an empty track whenever
  // no client reported one hid the indicator exactly when Wi-Fi was working.
  const wLvl = wifiIndicatorLevel(wifiOn, airplane, wifiStrength);

  // Wi-Fi glyph: both arcs share one centre below the ring's centre, the caps are
  // the round line ends, and the wedge is a rounded diamond sitting under them.
  const wy = 65.3, wStroke = 6.24;
  const OUTER = arcPath(30.5, -39.1, 39.1, wy);
  const INNER = arcPath(17.9, -35, 35, wy);
  const WEDGE = 'M 50 54.4 L 56.3 58.4 Q 55.2 61.2 51.4 63.9 Q 50 64.9 48.6 63.9 Q 44.8 61.2 43.7 58.4 Z';

  // #### Explanation: the dot row is straight in x and steps down by 5.5 units
  // for the middle pair — that shallow arc is what makes the row follow the ring
  // instead of cutting across the gap, and it is listed left to right so the lit
  // bars grow from the left the way a signal meter reads.
  const DOTS = [[26, 92], [42, 97.5], [58, 97.5], [74, 92]];

  return (
    <svg viewBox="0 0 100 104" className={className} role="img"
      aria-label={`Battery ${hasBat ? Math.round(pct) + '%' : DASH}, signal ${activeBars} of 4, Wi-Fi ${wifiOn && !airplane ? 'on' : 'off'}`}>
      {TRACK.map((d, i) => (
        <path key={`t${i}`} d={d} fill="none" stroke={track} strokeWidth={strokeW} strokeLinecap="round" />
      ))}
      {FILL.filter(([a, b]) => b - a > 0.6).map(([a, b], i) => (
        <path key={`f${i}`} d={arcPath(R, a, b)} fill="none" stroke={batColor} strokeWidth={strokeW} strokeLinecap="round" />
      ))}
      <text x={cx} y="27" textAnchor="middle" fontSize="28" fontWeight="800" fill={fg}
        style={{ fontVariantNumeric: 'tabular-nums' }}>{hasBat ? Math.round(pct) : DASH}</text>
      {DOTS.map(([dx, dy], i) => (
        <circle key={i} cx={dx} cy={dy} r="5" fill={i < activeBars ? sigColor : track} />
      ))}
      <path d={WEDGE} fill={wLvl >= 1 ? fg : track} />
      <path d={INNER} fill="none" stroke={wLvl >= 2 ? fg : track} strokeWidth={wStroke} strokeLinecap="round" />
      <path d={OUTER} fill="none" stroke={wLvl >= 3 ? fg : track} strokeWidth={wStroke} strokeLinecap="round" />
    </svg>
  );
}
