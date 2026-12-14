// #### Explanation: reusable SVG line/area chart.
import React, { useId } from 'react';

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
}) {
  const uid = useId().replace(/:/g, '');
  const padY = 10;

  const makePath = (arr) => {
    if (!arr.length) return '';
    return arr
      .map((val, idx) => {
        const x = arr.length === 1 ? width : (idx / (arr.length - 1)) * width;
        const norm = Math.max(0, Math.min(1, (val - min) / (max - min || 1)));
        const y = height - padY - norm * (height - padY * 2);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const linePath = makePath(data);
  const areaPath = linePath ? `${linePath} L${width},${height} L0,${height} Z` : '';
  const secondPath = secondData ? makePath(secondData) : '';
  const thresholdY =
    threshold !== undefined
      ? height - padY - ((threshold - min) / (max - min || 1)) * (height - padY * 2)
      : null;

  return (
    <svg className={className} viewBox={`0 0 ${width} ${height}`}>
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
      {areaPath && <path d={areaPath} fill={`url(#grad-${uid})`} />}
      {linePath && (
        <path
          d={linePath}
          fill="none"
          stroke={color}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={dashed ? '6 4' : undefined}
        />
      )}
      {secondPath && (
        <path d={secondPath} fill="none" stroke={secondColor} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}