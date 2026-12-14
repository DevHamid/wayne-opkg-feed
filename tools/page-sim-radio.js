/* Offline harness for the vendored radio view (view/wayne/radio.js).
 *
 * The radio page is owned by the debug-wayne-openwrt board and shipped here
 * byte-identical, so this harness deliberately does not re-test radio logic: it
 * proves the file still loads and renders inside THIS package with a stubbed
 * LuCI runtime — the arm gate, the band/mode/SIM gating and the stale-cache
 * refusal — and that a missing/stale cache degrades instead of throwing.
 *
 * Usage: node tools/page-sim-radio.js   (repo-relative, same in CI)
 */
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(
  path.join(path.resolve(__dirname, '..'),
    'packages/luci-app-wayne-modemmanager/files/www/luci-static/resources/view/wayne/radio.js'),
  'utf8');

function E(tag, attrs, children) {
  const el = {
    tag, attrs: attrs || {},
    children: children == null ? [] : (Array.isArray(children) ? children : [children]),
    style: {}, hidden: false, textContent: '', value: '', disabled: false,
    attributes: {}, options: [],
    setAttribute(k, v) { this.attributes[k] = v; if (k === 'disabled') this.disabled = v != null; },
    getAttribute(k) { return this.attributes[k]; },
    hasAttribute(k) { return k in this.attributes; },
    appendChild(c) { this.children.push(c); },
    getBoundingClientRect() { return { left: 0, top: 0, width: 300, height: 100 }; },
    querySelector() { return E('span', {}, []); },
    addEventListener() {}, focus() {}, blur() {}
  };
  return el;
}

const POLL = { add() {} };
const DOM = { content(node, child) { node.children = [child]; } };
const L = { bind: (f, s) => f.bind(s), hasViewPermission: () => true };
const window = { confirm: () => true, matchMedia: () => ({ matches: false }) };
const ui = { addNotification() {} };
const uci = { get: () => 'wayne' };
const _ = (s) => s;

const STATUS = {
  present: true, cache_stale: false, age_seconds: 12, ts: 1797240000,
  state: 'registered', operator: 'Telkomsel', operator_code: '51010',
  access: ['lte'], current_modes: '4G preferred',
  current_bands: ['eutran-3', 'eutran-1'], supported_bands: ['eutran-1', 'eutran-3', 'eutran-40'],
  modes: [{ value: '4g-only', label: '4G preferred' }, { value: 'lte-only', label: 'LTE only' }],
  write_enabled: true, state_settable: true, reapply_boot: true,
  saved_policy: { bands: 'eutran-3', mode: '4g-only', ts: 1797239000 },
  previous: { bands: ['eutran-1', 'eutran-3'], modes: '4G preferred' },
  boot_apply: { ts: 1797239000, detail: 'restored eutran-3' },
  capabilities: { sim_switch: true, bands: true, modes: true, lte_only: true },
  rf: { band: 'B3', channel: 1300, frequency: { downlink_mhz: 1842.5, uplink_mhz: 1747.5 } },
  serving: { cell_id: 12345678, cell_id_hex: 'bc614e', pci: 123, tac: 9, earfcn: 1300 },
  signal: { lte: { rsrp: -95, rsrq: -11, rssi: -75, snr: 13 } },
  signal_quality: { value: 80, recent: 'yes' },
  sim: { primary_gw_slot: 1, slots: [{ slot: 1, card_state: 'present',
                                      applications: [{ type: 'usim', state: 'ready' }] }] },
  ca: { detail: 'CA1+A3' },
  cells: [{ serving: true, technology: 'lte', cell_id: 12345678, pci: 123, earfcn: 1300, rsrp: -95, rsrq: -11 }],
};

function load(payload) {
  const fsx = { exec: () => Promise.resolve({ code: 0, stdout: JSON.stringify(payload), stderr: '' }) };
  return new Function('E', 'document', 'L', 'fs', 'poll', 'uci', 'ui', 'view', 'window', '_',
    src)(E, { createElementNS: (ns, tag) => E(tag, {}, []) }, L, fsx, POLL, uci, ui,
           { extend: (o) => o }, window, _);
}

function buttons(page) {
  const found = {};
  const walk = (n) => {
    if (n.tag === 'button') found[n.textContent || (n.children[0] && n.children[0].textContent) || 'unnamed'] = n;
    (n.children || []).forEach(walk);
  };
  walk(page.controlNode);
  return found;
}

(async () => {
  // 1. Fresh, armed, settled modem: every control is live.
  const page = load(STATUS);
  const data = await page.load();
  const root = page.render(data);
  if (root.tag !== 'div' || root.children.length < 3) throw new Error('render() did not return the page shell');
  const state = { arm: !page.armButton.disabled, band: !page.bandButton.disabled,
                  mode: !page.modeButton.disabled, sim: !page.simButton.disabled,
                  persist: !page.persistButton.disabled, clear: !page.clearButton.disabled };
  const off = Object.keys(state).filter((k) => !state[k]);
  if (off.length) throw new Error('armed+fresh sample should enable ' + off.join(','));
  console.log('FRESH controls enabled: ' + Object.keys(state).join(','));
  console.log('FRESH saved policy: ' + page.savedPolicyText(data).slice(0, 60));

  // 2. Stale cache: band/mode/SIM lock, arming stays available (arm is a UCI latch).
  const stale = load(Object.assign({}, STATUS, { cache_stale: true, age_seconds: 400 }));
  const staleData = await stale.load();
  stale.render(staleData);
  if (stale.armButton.disabled) throw new Error('arm must stay available on a stale sample');
  const live = ['bandButton', 'modeButton', 'simButton'].filter((k) => !stale[k].disabled);
  if (live.length) throw new Error('stale cache must disable ' + live.join(','));
  console.log('STALE: arm available, band/mode/SIM disabled');

  // 3. Disarmed: only arming (and persistence/clear) are live.
  const disarmed = load(Object.assign({}, STATUS, { write_enabled: false }));
  disarmed.render(await disarmed.load());
  if (!disarmed.bandButton.disabled || !disarmed.simButton.disabled) throw new Error('disarmed must lock band/SIM');
  console.log('DISARMED: band/SIM locked, arm button reads "' + disarmed.armButton.textContent + '"');

  // 4. Modem absent: readable notice, no throw, controls built but inert.
  const absent = load({ present: false, errors: ['Radio cache not ready'] });
  absent.render(await absent.load());
  const text = JSON.stringify(absent.statusNode);
  if (!text.includes('Radio cache not ready')) throw new Error('absent modem notice missing');
  console.log('ABSENT: notice rendered, no exception');
  console.log('RESULT ok');
})().catch((e) => { console.error('RADIO SIM FAILED: ' + (e && e.stack || e)); process.exit(1); });
