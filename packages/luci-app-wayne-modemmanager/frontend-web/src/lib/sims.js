// #### Explanation: the modem registers on one SIM slot at a time, so exactly one
// slot has a carrier and a signal. The backend reports every slot it can read
// (card state, USIM readiness, which one is primary) and nothing else; this file
// turns that into rows, merging the live signal into the active slot only.
//
// A standby slot gets no numbers at all -- not zeros, not a copy of the active
// slot's bars. The row says what is true: the card is there, the modem is
// registered elsewhere.

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/**
 * @param sims backend `cellular.sims`: [{slot, card_state, present, usim_ready, active, state}]
 * @param cell the rest of `cellular`: {operator, signal:{rsrp,rsrq,rssi,snr,pct}, state, registration}
 * @returns [{slot, state, active, present, usimReady, operator, signal:{...}|null, note}]
 */
export function simRows(sims = [], cell = {}) {
  const list = Array.isArray(sims) ? sims : [];
  const signal = cell?.signal || {};
  const live = {
    rsrp: num(signal.rsrp),
    rsrq: num(signal.rsrq),
    rssi: num(signal.rssi),
    snr: num(signal.snr),
    pct: num(signal.pct),
  };
  return list
    .filter((s) => s && typeof s.slot === 'number')
    .map((s) => {
      const active = s.active === true;
      const present = s.present === true;
      const state = active ? 'active' : present ? 'standby' : 'empty';
      return {
        slot: s.slot,
        state,
        active,
        present,
        usimReady: s.usim_ready === true,
        operator: active ? (typeof cell?.operator === 'string' && cell.operator ? cell.operator : null) : null,
        signal: active ? live : null,
        note: active
          ? 'registered, carrying data'
          : present
            ? 'card present, standby: the modem is registered on another slot, so there is no signal to read'
            : 'no card in this slot',
      };
    })
    .sort((a, b) => a.slot - b.slot);
}

/** "SIM 1 active • SIM 2 standby" for a chip, or null when nothing is known. */
export function simBadge(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length) return null;
  const parts = list.map((r) => `SIM ${r.slot} ${r.state === 'empty' ? 'empty' : r.state}`);
  return parts.join(' • ');
}

/** The row that carries the live signal, or null. */
export function activeSim(rows = []) {
  return (Array.isArray(rows) ? rows : []).find((r) => r.active) || null;
}
