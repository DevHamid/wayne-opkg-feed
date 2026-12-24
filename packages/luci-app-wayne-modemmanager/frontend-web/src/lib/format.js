// #### Explanation: every value that reaches the screen is formatted here, and a
// value the backend could not read stays null all the way through. A null renders
// as an em dash: never 0, never a plausible-looking number.
export const DASH = '—';

/** Number or null. Accepts numeric strings because ubus/uci can return either. */
export function num(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v.trim())) return Number(v);
  return null;
}

/** A value that is already a string (operator name, status, zone type). */
export function text(v) {
  return typeof v === 'string' && v.length > 0 ? v : DASH;
}

/** Number with fixed decimals; em dash when unreadable. */
export function fmt(v, digits = 0, unit = '') {
  const n = num(v);
  if (n === null) return DASH;
  const s = n.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return unit ? `${s} ${unit}` : s;
}

/** df -h style binary units (KiB/MiB/GiB, labelled KB/MB/GB like df does). */
export function fmtBytes(v, digits = 1) {
  const n = num(v);
  if (n === null) return DASH;
  const sign = n < 0 ? '-' : '';
  let x = Math.abs(n);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (x >= 1024 && i < units.length - 1) {
    x /= 1024;
    i += 1;
  }
  const d = i === 0 ? 0 : digits;
  return `${sign}${x.toFixed(d)} ${units[i]}`;
}

/** Percent of a total, or null when either side is unknown/zero. */
export function pctOf(part, whole) {
  const p = num(part);
  const w = num(whole);
  if (p === null || w === null || w <= 0) return null;
  return (p / w) * 100;
}

/** "4d 12h" / "3h 12m" / "12m 30s" */
export function fmtDuration(seconds) {
  const s = num(seconds);
  if (s === null || s < 0) return DASH;
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${Math.floor(s % 60)}s`;
  return `${Math.floor(s)}s`;
}

/** Seconds -> "11h 45m" for a remaining-time estimate. */
export const fmtEta = (seconds) => (seconds === null ? DASH : fmtDuration(seconds));

/** Bytes/s -> "12.4 kB/s" (bytes) or "4.82 Mbps" (bits). */
export function fmtRate(bytesPerSecond) {
  const n = num(bytesPerSecond);
  if (n === null) return DASH;
  if (n < 1024) return `${n.toFixed(0)} B/s`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} kB/s`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function fmtMbps(bytesPerSecond, digits = 2) {
  const n = num(bytesPerSecond);
  if (n === null) return DASH;
  return (n * 8) / 1e6 >= 1 ? `${((n * 8) / 1e6).toFixed(digits)} Mbps` : `${((n * 8) / 1e3).toFixed(0)} kbps`;
}

/** iwinfo reports bitrates in kbit/s. Below 1000 it stays kbit/s: a 540 kbit/s
 *  link printed as "540 Mbps" (the pre-1.3.16 behaviour) overstates it 1000x. */
export function fmtKbps(kbps, digits = 0) {
  const n = num(kbps);
  if (n === null) return DASH;
  if (n >= 1000) return `${(n / 1000).toFixed(digits === 0 ? 0 : digits)} Mbps`;
  return `${n.toFixed(0)} kbps`;
}

export const fmtTemp = (c, digits = 1) => fmt(c, digits, '°C');
export const fmtVolt = (v) => fmt(v, 3, 'V');
export const fmtMa = (ma) => fmt(ma, 0, 'mA');
export const fmtMhz = (mhz) => fmt(mhz, 0, 'MHz');
export const fmtPct = (p, digits = 0) => fmt(p, digits, '%');
