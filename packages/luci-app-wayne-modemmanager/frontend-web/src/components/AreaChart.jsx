// #### Explanation: reusable SVG line/area chart. It draws only measured points:
// a null in the data breaks the line instead of being replaced by a value, and a
// window with fewer than two real samples says so instead of drawing a flat line.
import React, { useId } from 'react';

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

export default function AreaChart({
  data = [],
  min = 0,
  max = 100,
  color = '#16b864',
  secondData = null,
  secondColor = '#32a8ff',
  threshold = undefined,
  dashed = false,
  width = 360,
  height = 110,
  className = 'w-full h-[118px] block overflow-visible',
  emptyLabel = 'collecting samples…',
}) {
  const uid = useId().replace(/:/g, '');
  const padY = 10;
  const lo = isNum(min) ? min : 0;
  const hi = isNum(max) && max !== min ? max : lo + 1;

  const segments = (arr) => {
    const out = [];
    let cur = [];
    arr.forEach((val, idx) => {
      if (isNum(val)) {
        cur.push([idx, val]);
      } else if (cur.length) {
        out.push(cur);
        cur = [];
      }
    });
    if (cur.length) out.push(cur);
    return out;
  };

  const pathOf = (seg) => seg
    .map(([idx, val], k) => {
      const x = data.length <= 1 ? width : (idx / (data.length - 1)) * width;
      const norm = Math.max(0, Math.min(1, (val - lo) / (hi - lo || 1)));
      const y = height - padY - norm * (height - padY * 2);
      return `${k === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const segs = segments(data);
  const points = segs.reduce((n, s) => n + s.length, 0);
  const secondSegs = secondData ? segments(secondData) : [];
  const thresholdY = threshold !== undefined && isNum(threshold)
    ? height - padY - ((threshold - lo) / (hi - lo || 1)) * (height - padY * 2)
    : null;

  return (
    <svg className={className} viewBox={`0 0 ${width} ${height}`} role="img">
      <defs>
        <linearGradient id={`grad-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.34" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <line x1="0" y1={height * 0.25} x2={width} y2={height * 0.25} stroke="var(--glass-stroke)" strokeWidth="1" />
      <line x1="0" y1={height * 0.56} x2={width} y2={height * 0.56} stroke="var(--glass-stroke)" strokeWidth="1" />
      <line x1="0" y1={height * 0.87} x2={width} y2={height * 0.87} stroke="var(--glass-stroke)" strokeWidth="1" />
      {thresholdY !== null && (
        <line x1="0" y1={thresholdY.toFixed(1)} x2={width} y2={thresholdY.toFixed(1)} stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="5 4" opacity="0.85" />
      )}
      {segs.map((seg, i) => {
        const d = pathOf(seg);
        return (
          <g key={i}>
            {seg.length === 1 && (() => {
              const [idx, value] = seg[0];
              const x = data.length <= 1 ? width : (idx / (data.length - 1)) * width;
              const norm = Math.max(0, Math.min(1, (value - lo) / (hi - lo || 1)));
              const y = height - padY - norm * (height - padY * 2);
              return <circle cx={x} cy={y} r="3" fill={color} />;
            })()}
            {seg.length > 1 && <path d={`${d} L${width},${height} L0,${height} Z`} fill={`url(#grad-${uid})`} opacity={1} />}
            <path d={d} fill="none" stroke={color} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={dashed ? '6 4' : undefined} />
          </g>
        );
      })}
      {secondSegs.map((seg, i) => (
        <path key={`s${i}`} d={pathOf(seg)} fill="none" stroke={secondColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {points === 0 && (
        <text x={width / 2} y={height / 2 + 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor" opacity="0.45">
          {emptyLabel}
        </text>
      )}
    </svg>
  );
}
