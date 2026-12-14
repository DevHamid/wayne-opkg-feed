/* Offline harness: load the shipped page with a stubbed LuCI runtime.
 * Verifies render/update/refresh with a FULL payload (all fields written),
 * an ABSENT modem, and a radio cache miss. Repo-relative so the same command
 * works locally and in CI (`node feed/tools/page-sim.js`). */
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(
  path.join(path.resolve(__dirname, '..'),
    'packages/luci-app-wayne-modemmanager/files/www/luci-static/resources/view/wayne/modem.js'),
  'utf8');

function E(tag, attrs, children) {
  const el = {
    tag, attrs: attrs || {},
    children: children == null ? [] : (Array.isArray(children) ? children : [children]),
    style: {}, classList: { add() {}, remove() {} }, hidden: false, textContent: '',
    value: '', checked: false, attributes: {}, _listeners: {},
    setAttribute(k, v) { this.attributes[k] = v; if (k === 'hidden') this.hidden = v !== 'false'; },
    getAttribute(k) { return this.attributes[k]; },
    hasAttribute(k) { return k in this.attributes; },
    toggleAttribute() {},
    appendChild(c) { this.children.push(c); },
    getBoundingClientRect() { return { left: 0, top: 0, width: 300, height: 100 }; },
    querySelector() { return this._span || (this._span = E('span', {}, [])); },
    addEventListener() {}, focus() {}, blur() {}
  };
  Object.keys(el.attrs).forEach(function (k) { if (typeof el.attrs[k] === 'function') el._listeners[k] = el.attrs[k]; });
  return el;
}

const L = { url: () => '/a/b', resource: (p) => '/luci-static/resources/' + p,
            bind: (f, s) => f.bind(s), hasViewPermission: () => true, env: {} };
const rpc = { declare: () => () => Promise.resolve({ ok: false, detail: 'stub' }) };
const dom = { content: (el, n) => { el.children = [n]; } };
const fsx = { exec: () => Promise.resolve({ code: 0, stdout: '{"present":false}', stderr: '' }) };
const poll = { add: (f) => { poll._f = f; } };
const uci = { _d: {}, load: () => Promise.resolve(), get: () => undefined,
              set(c, s, o, v) { this._d[c] = Object.assign(this._d[c] || {}, {}); this._d[c][o] = v; },
              save: () => Promise.resolve(), apply: () => Promise.resolve() };
const ui = { awaitReconnect() {}, addNotification() {} };
const view = { extend: (o) => o };
const window = { matchMedia: () => ({ matches: false }),
                 location: { href: 'https://192.168.1.1/cgi-bin/luci/admin/modem/wayne-modem', hash: '#connection' },
                 history: { replaceState() {} }, confirm: () => true };

const page = new Function('E', 'document', 'L', 'rpc', 'dom', 'fs', 'poll', 'uci', 'ui', 'view', 'window', '_',
  src)(E, { createElementNS: (ns, tag) => E(tag, {}, []) }, L, rpc, dom, fsx, poll, uci, ui, view, window, (s) => s);

const FULL = {
  status: { ok: true, battery: { present: true, percent: 55, status: 'Discharging', plugged: false },
    lte: { present: true, enabled: true, data: true, state: 'connected', operator: 'Telkomsel',
           signal: { rsrp: -95, rsrq: -11, rssi: -75, snr: 13 }, band: 'eutran-3', sim_slot: 1,
           source: 'ModemManager / Wayne radio cache', cache_stale: false, cache_age_seconds: 20 },
    wifi: { available: true, enabled: true, aps: [{ ssid: 'wayne', up: true, channel: 6, clients: 2 }] },
    bluetooth: { supported: false }, flashlight: { supported: false }, front_flashlight: { supported: false },
    airplane: { enabled: false }, power: { restart: true, poweroff: true } },
  metrics: { ok: true, uptime: 120, boot_id: 'b1', identity: { model: 'MI 6X / wayne', soc: 'Snapdragon 660' },
    cpu: { cores: [{ id: 0, online: true, ticks: { total: 100, idle: 70 } }], online: 4, count: 8,
           ticks: { total: 200, idle: 140 }, temperature_c: 41.5 },
    memory: { total_bytes: 8e9, used_bytes: 4e9 }, storage: { total_bytes: 64e9, used_bytes: 16e9 },
    interfaces: [{ name: 'rmnet_data0', kind: 'network', rx_bytes: 500000, tx_bytes: 200000 }] },
  charge: { ok: true, supported: true, enabled: true, limit: 60, hysteresis: 5, inhibited: false },
  modem: { present: true, iptype: 'ipv4',
    modem: { generic: { state: 'connected', revision: 'MPSS.8994' },
             '3gpp': { 'operator-name': 'Telkomsel', 'registration-state': 'registered',
                       'operator-code': '51010', imei: '123' } },
    bearer: { status: { interface: 'rmnet_data0' }, properties: { apn: 'internet' },
              'ipv4-config': { address: '10.1.2.3', gateway: '10.1.2.1', dns: ['8.8.8.8'] },
              stats: { 'bytes-rx': 123456, 'bytes-tx': 654321, duration: 3600 } } },
  radio: { present: true, cache_stale: false, age_seconds: 12, state: 'registered', operator: 'Telkomsel',
    access: ['lte'], current_modes: '4G preferred',
    serving: { cell_id: 12345678, cell_id_hex: 'bc614e', pci: 123, tac: 9, earfcn: 3050 },
    signal: { lte: { rsrp: -95, rsrq: -11, rssi: -75, snr: 13 } },
    signal_quality: { value: '80%', recent: 'yes' },
    sim: { primary_gw_slot: 1, slots: [{ slot: 1, card_state: 'present',
                                         applications: [{ type: 'usim', state: 'ready' }] }] },
    ca: { available: true, detail: 'CA1+A3' } },
  services: { ok: true, adguardhome: { instances: { adguardhome: { running: false } } } }
};

const _upd = page.update.bind(page);
page.update = function (s) {
  console.error('DBG update: status.ok=', s.status && s.status.ok,
    '| battery=', s.status && s.status.battery && s.status.battery.percent,
    '| lte.present=', s.status && s.status.lte && s.status.lte.present,
    '| modem.present=', s.modem && s.modem.present);
  try { _upd(s); console.error('DBG update returned normally'); }
  catch (e) { console.error('DBG update THREW: ' + (e && e.stack || e)); throw e; }
};
page.render();
const keys = Object.keys(page.fields);

(async () => {
  // render() starts a refresh; let it settle so the next call actually re-fetches.
  await new Promise((r) => setTimeout(r, 10));
  page.fetchStatus = () => Promise.resolve(FULL);
  await page.refresh();
  {
    const vals = {};
    keys.forEach((k) => { vals[k] = page.fields[k].textContent; });
    const unset = keys.filter((k) => vals[k] === 'Reading…');
    console.log('FULL  fields=' + keys.length + ' unset=[' + (unset.join(',') || 'none') + ']');
    console.log('FULL  values: ' + JSON.stringify(vals));
    console.log('FULL  absentNotice.hidden=' + page.absentNotice.hidden +
                ' connection=' + page.connection.textContent);
    console.log('FULL  section=' + page.section + ' (page started from #connection)');
    const sections = { all: ['overview', 'connection', 'cellrf', 'services'] };
    page.showSection('cellrf');
    if (page.section !== 'cellrf') throw new Error('showSection(cellrf) failed');
    console.log('FULL  showSection ok');

    // Nothing dropped: quick actions, power actions, charge policy, notices, tables.
    const want = ['data', 'wifi', 'airplane', 'bluetooth', 'flashlight', 'flashlight_front',
                  'restart', 'poweroff'];
    const missingBtns = want.filter((k) => !page.buttons[k]);
    if (missingBtns.length) throw new Error('missing quick-action buttons: ' + missingBtns.join(','));
    console.log('FULL  quick-action buttons: ' + Object.keys(page.buttons).join(','));
    const missingUi = ['chargeButton', 'chargeEnabled', 'chargeLimit', 'chargeState', 'chargeNotice',
                       'apnButton', 'apnInput', 'apnNotice', 'agButton', 'agNotice',
                       'cellBody', 'cellNotice', 'identityBody', 'bearerNotice', 'notice',
                       'freshness', 'metricNotice', 'motionButton', 'trafficChart', 'signalChart']
      .filter((k) => page[k] == null);
    if (missingUi.length) throw new Error('missing UI nodes: ' + missingUi.join(','));
    if (page.buttons['restart'].disabled !== true) throw new Error('restart must start disabled');
    console.log('FULL  chargeState: ' + String(page.chargeState.textContent).slice(0, 46));
    console.log('FULL  agNotice: ' + String(page.agNotice.textContent).slice(0, 46));
    console.log('FULL  cellNotice: ' + String(page.cellNotice.textContent).slice(0, 46));
    const cellRows = (function walk(n) { return [n].concat((n.children || []).flatMap(walk)); })(page.cellBody)
      .filter((el) => el.tag === 'tr');
    console.log('FULL  Cell & RF table rows: ' + cellRows.length);
    if (cellRows.length < 8) throw new Error('Cell & RF table looks incomplete: ' + cellRows.length);
    sections.all.forEach((s) => {
      if (!page.sectionBodies[s]) throw new Error('missing section ' + s);
    });
    console.log('FULL  sections: ' + Object.keys(page.sectionBodies).join(','));

    const absent = { status: { ok: false, detail: 'no ubus' }, metrics: { ok: false, detail: 'no ubus' },
                     charge: { ok: false }, modem: { present: false, error: 'no-modem' },
                     radio: { present: false, cache_stale: true }, services: { ok: false } };
    page.fetchStatus = () => Promise.resolve(absent);
    await page.refresh();
    const hidden = page.absentNotice.hidden;
    console.log('ABSENT absentNotice.hidden=' + hidden + ' text=' +
                String(page.absentNotice.textContent).slice(0, 60));
    if (hidden !== false) throw new Error('absent-modem banner not shown');
    console.log('RESULT ok');
  }
})();