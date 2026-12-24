// #### Explanation: iwinfo reports the raw htmode token (NOHT, HT40, VHT80).
// A badge that prints "NOHT" reads like an error code, so the token is turned
// into the standard name plus its channel width. Unknown tokens return null and
// the caller renders the em dash, never a guess.
const WIDTHS = { 20: 20, 40: 40, 80: 80, 160: 160 };

export function htLabel(htmode) {
  if (typeof htmode !== 'string') return null;
  const s = htmode.trim().toUpperCase();
  if (!s) return null;
  if (s === 'NOHT' || s === 'LEGACY') return '802.11g';
  const m = /^(HT|VHT|HE|EHT)(\d{0,3})$/.exec(s);
  if (!m) return null;
  const std = { HT: '802.11n', VHT: '802.11ac', HE: '802.11ax', EHT: '802.11be' }[m[1]];
  const w = WIDTHS[Number(m[2])];
  return w ? `${std} · ${w} MHz` : std;
}

// #### Explanation: a Wi-Fi card that has no month counter yet (vnstat has not
// rolled a month) must say so; an empty 0% bar looks like a rendering fault.
export function monthTrafficNote(totalBytes, share) {
  if (typeof totalBytes === 'number' && Number.isFinite(totalBytes)) return null;
  return share === null ? 'no month traffic yet' : null;
}
