import React from 'react';
import { createRoot } from 'react-dom/client';
import Icon from './src/components/DuoStatusIcon.jsx';
const q = new URLSearchParams(location.search);
const num = (k, d) => (q.get(k) === null ? d : Number(q.get(k)));
createRoot(document.getElementById('root')).render(
  <div style={{ background: '#e7e7e9', padding: 40 }}>
    <Icon batPct={num('bat', 85)} signalPct={num('sig', 62)} signalBars={num('bars', 3)}
      wifiOn wifiStrength={null} dark={false} className="one" />
  </div>,
);
