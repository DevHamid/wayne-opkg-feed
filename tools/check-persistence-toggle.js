#!/usr/bin/env node
/*
 * Offline harness: the "Keep band/mode after reboot" persistence toggle.
 *
 * The React source is read (not executed) to prove the toggle renders and calls
 * the right backend endpoint, and — when the bundle exists — the compiled
 * bundle is checked for the same strings, so a stale/dist build cannot silently
 * drop the control. This is the same grep-gate style as the other offline
 * gates in this repo.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PKG = 'packages/luci-app-wayne-modemmanager';
const CELL = path.join(ROOT, PKG, 'frontend-web/src/pages/CellularPage.jsx');
const VIEW = path.join(ROOT, PKG, 'frontend-web/src/lib/view.js');
const BUNDLE = path.join(ROOT, PKG, 'files/www/luci-static/resources/wayne-dash/app.js');

let failed = false;
function fail(msg) { console.error('  - FAIL ' + msg); failed = true; }
function check(name, ok) { if (!ok) fail(name); else console.log('  - ok: ' + name); }

const cell = fs.readFileSync(CELL, 'utf8');
check('CellularPage calls set_radio_policy', cell.includes("set_radio_policy"));
check('CellularPage sends confirm-radio-policy token', cell.includes("'confirm-radio-policy'"));
check('CellularPage renders the toggle label', cell.includes('Keep band/mode after reboot'));
check('CellularPage renders a switch control', cell.includes('role="switch"'));
check('CellularPage explains UCI vs NV persistence', cell.includes('NV persistence is not verified'));

const view = fs.readFileSync(VIEW, 'utf8');
check('view maps cellular.reapply_boot', view.includes('reapply_boot'));

if (fs.existsSync(BUNDLE)) {
  const bundle = fs.readFileSync(BUNDLE, 'utf8');
  check('bundle ships set_radio_policy', bundle.includes('set_radio_policy'));
  check('bundle ships confirm-radio-policy', bundle.includes('confirm-radio-policy'));
  check('bundle ships Keep band/mode after reboot', bundle.includes('Keep band/mode after reboot'));
  check('bundle ships the switch role', /role:\s*"switch"/.test(bundle));
} else {
  console.log('  - note: bundle not built yet; source-only check');
}

if (failed) { console.error('PERSISTENCE TOGGLE GATE FAILED'); process.exit(1); }
console.log('Persistence-toggle gate OK');
