import React from 'react';
import { DASH } from '../lib/format';

// #### Explanation: blue dots = signal (left), red dots = battery (right). A null
// reading lights no dots and its tooltip says so.
export default function HeroArc({ signalPct, batPct, airplane, dark, onSelectCellular, onSelectBattery }) {
  const cx = 200, cy = 198, radii = [174, 152], count = 25;
  const muted = dark ? 'rgba(255,255,255,0.12)' : 'rgba(23,25,28,0.1)';
  const cellColor = '#5cadf7';
  const batColor = '#ea4a5e';
  const sig = typeof signalPct === 'number' && Number.isFinite(signalPct) ? signalPct : null;
  const bat = typeof batPct === 'number' && Number.isFinite(batPct) ? batPct : null;
  const sigRatio = airplane || sig === null ? 0 : sig / 100;
  const batRatio = bat === null ? 0 : bat / 100;

  const cellDots = [];
  const batDots = [];
  const centerDots = [];

  radii.forEach((r, rowIdx) => {
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const angle = Math.PI + t * Math.PI;
      const dotProps = {
        key: `${rowIdx}-${i}`,
        cx: (cx + r * Math.cos(angle)).toFixed(1),
        cy: (cy + r * Math.sin(angle)).toFixed(1),
        r: rowIdx === 0 ? 5.6 : 4.8,
      };
      if (t < 0.48) {
        cellDots.push(<circle {...dotProps} fill={t / 0.48 > sigRatio ? muted : t / 0.48 > sigRatio - 0.12 ? '#bfe0f8' : cellColor} />);
      } else if (t > 0.52) {
        batDots.push(<circle {...dotProps} fill={(t - 0.52) / 0.48 <= batRatio ? batColor : muted} />);
      } else {
        centerDots.push(<circle {...dotProps} fill={muted} />);
      }
    }
  });

  return (
    <svg className="absolute inset-0 w-full h-full overflow-visible" viewBox="0 0 400 220">
      <g className="cursor-pointer hover:opacity-80 transition-opacity" onClick={onSelectCellular}>
        <title>Cellular Signal: {airplane ? 'airplane mode' : sig === null ? DASH : `${sig}%`} (Click for Cellular)</title>
        {cellDots}
      </g>
      {centerDots}
      <g className="cursor-pointer hover:opacity-80 transition-opacity" onClick={onSelectBattery}>
        <title>Battery: {bat === null ? DASH : `${bat}%`} (Click for Battery)</title>
        {batDots}
      </g>
    </svg>
  );
}
