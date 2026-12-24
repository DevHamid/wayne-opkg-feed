// #### Explanation: the modem is registered on one slot at a time, so only that
// slot may carry numbers. These cases pin: the live signal stays with the active
// slot, a standby slot reports its card but no signal, an empty slot says so,
// and the ordering/badge never depend on the order the backend sends.
import assert from 'node:assert/strict';
import { simRows, simBadge, activeSim } from '../frontend-web/src/lib/sims.js';

const cell = {
  operator: 'Telkomsel',
  signal: { rsrp: -89, rsrq: -11, rssi: -63, snr: 17.8, pct: 68 },
};

const twoSlots = [
  { slot: 2, card_state: 'present', present: true, usim_ready: true, active: false, state: 'standby' },
  { slot: 1, card_state: 'present', present: true, usim_ready: true, active: true, state: 'active' },
];
let rows = simRows(twoSlots, cell);
assert.equal(rows.length, 2);
assert.deepEqual(rows.map((r) => r.slot), [1, 2], 'sorted by slot, not by input order');
assert.equal(rows[0].active, true);
assert.equal(rows[0].operator, 'Telkomsel');
assert.equal(rows[0].signal.rsrp, -89);
assert.equal(rows[0].signal.pct, 68);
assert.equal(rows[1].active, false);
assert.equal(rows[1].state, 'standby');
assert.equal(rows[1].operator, null, 'a standby slot has no carrier');
assert.equal(rows[1].signal, null, 'a standby slot has no signal, not zeros');
assert.match(rows[1].note, /standby/);

// after switching, the numbers move to the other slot and the old one goes quiet
rows = simRows([
  { slot: 1, card_state: 'present', present: true, usim_ready: true, active: false, state: 'standby' },
  { slot: 2, card_state: 'present', present: true, usim_ready: true, active: true, state: 'active' },
], cell);
assert.equal(rows[1].active, true);
assert.equal(rows[1].signal.rsrp, -89);
assert.equal(rows[0].signal, null);

// an empty slot keeps its slot number and says there is no card
rows = simRows([
  { slot: 1, card_state: 'present', present: true, usim_ready: true, active: true, state: 'active' },
  { slot: 2, card_state: 'absent', present: false, usim_ready: false, active: false, state: 'empty' },
], cell);
assert.equal(rows[1].state, 'empty');
assert.match(rows[1].note, /no card/);
assert.equal(rows[1].signal, null);

// single slot, and nothing at all
assert.equal(simRows([{ slot: 1, present: true, active: true, state: 'active' }], cell).length, 1);
assert.deepEqual(simRows(), []);
assert.deepEqual(simRows([], cell), []);
assert.equal(simBadge([]), null);
assert.equal(simBadge(rows), 'SIM 1 active • SIM 2 empty');
assert.equal(simBadge(simRows(twoSlots, cell)), 'SIM 1 active • SIM 2 standby');
assert.equal(activeSim(simRows(twoSlots, cell)).slot, 1);
assert.equal(activeSim([]), null);

// a modem with no operator yet must not print an empty string
rows = simRows([{ slot: 1, present: true, active: true }], { operator: '', signal: {} });
assert.equal(rows[0].operator, null);
assert.equal(rows[0].signal.rsrp, null);

console.log('test-sims: ok');
