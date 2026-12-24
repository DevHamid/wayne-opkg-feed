// #### Explanation: the htmode badge must never print a raw iwinfo token, and an
// unknown token must stay null so the UI shows the em dash.
import assert from 'node:assert/strict';
import { htLabel } from '../frontend-web/src/lib/wifiLabel.js';

assert.equal(htLabel('NOHT'), '802.11g');
assert.equal(htLabel('legacy'), '802.11g');
assert.equal(htLabel('HT20'), '802.11n · 20 MHz');
assert.equal(htLabel('HT40'), '802.11n · 40 MHz');
assert.equal(htLabel('VHT80'), '802.11ac · 80 MHz');
assert.equal(htLabel('VHT160'), '802.11ac · 160 MHz');
assert.equal(htLabel('HE20'), '802.11ax · 20 MHz');
assert.equal(htLabel('EHT80'), '802.11be · 80 MHz');
assert.equal(htLabel('HT'), '802.11n');
assert.equal(htLabel(''), null);
assert.equal(htLabel(null), null);
assert.equal(htLabel(undefined), null);
assert.equal(htLabel('garbage'), null);
assert.ok(!/NOHT/.test(htLabel('NOHT')), 'raw token must not reach the badge');
console.log('test-wifi-labels: ok');
