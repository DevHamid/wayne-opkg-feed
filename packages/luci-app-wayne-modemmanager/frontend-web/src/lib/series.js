// #### Explanation: the rolling window. App.jsx appends one sample per poll; the
// pages only ever read what was actually measured. Nothing here invents a value:
// a field the backend did not return stays null in the sample and is skipped by
// the chart.
export const WINDOW = 60;

export function pushSample(list, sample, max = WINDOW) {
  const next = list.concat([sample]);
  return next.length > max ? next.slice(next.length - max) : next;
}

/** One series for a chart: nulls are kept so a gap stays a gap. */
export function series(samples, key) {
  return samples.map((s) => (typeof s[key] === 'number' && Number.isFinite(s[key]) ? s[key] : null));
}

/** Most recent non-null reading of a field. */
export function latest(samples, key) {
  for (let i = samples.length - 1; i >= 0; i -= 1) {
    const v = samples[i][key];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

/** Byte delta between two cumulative counter reads -> bytes per second. */
export function rate(prevBytes, curBytes, dtMs) {
  if (typeof prevBytes !== 'number' || typeof curBytes !== 'number') return null;
  if (!(dtMs > 0)) return null;
  const delta = curBytes - prevBytes;
  // A counter that went backwards means the interface was recreated; no rate.
  if (delta < 0) return null;
  return (delta * 1000) / dtMs;
}

/** Sum of one field over an interface list. */
export function sumBy(list, cls, field) {
  if (!Array.isArray(list)) return null;
  const rows = list.filter((i) => i && i.class === cls);
  if (!rows.length) return null;
  let total = 0;
  let seen = false;
  rows.forEach((r) => {
    if (typeof r[field] === 'number') {
      total += r[field];
      seen = true;
    }
  });
  return seen ? total : null;
}

/** Drain rate from the window: % per minute, over at least two real samples. */
export function pctPerMinute(samples, key = 'batPct') {
  const pts = samples.filter((s) => typeof s[key] === 'number' && typeof s.t === 'number');
  if (pts.length < 3) return null;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const minutes = (last.t - first.t) / 60000;
  if (!(minutes > 0.05)) return null;
  return (first[key] - last[key]) / minutes;
}
