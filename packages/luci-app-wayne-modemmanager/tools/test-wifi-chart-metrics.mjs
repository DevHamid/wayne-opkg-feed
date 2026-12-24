import assert from 'node:assert/strict';
import { wifiChartMetrics } from '../frontend-web/src/lib/wifiMetrics.js';

// AP mode: the rate is the sum of the associated clients' expected throughput,
// and the payload says where it came from so the card can label it honestly.
const ap = { mode: 'Master', signal: null, bitrateKbps: null, clients: [
  { authorized: false, signal: 0, thrKbps: 0 },
  { authorized: true, signal: -51, thrKbps: 54000 },
] };
assert.deepEqual(wifiChartMetrics([ap]),
  { signalDbm: -51, expectedThroughputKbps: 54000, rateSource: 'expected_throughput' });

// qcacld does not always set the AUTHORIZED flag, so an empty authorized set is
// not "no clients": measured stations are used, and the PHY rate stands in when
// the driver omits expected throughput.
const unauthorized = { mode: 'Master', signal: null, bitrateKbps: null, clients: [
  { authorized: false, signal: -70, thrKbps: null, rateKbps: 433300 },
] };
assert.deepEqual(wifiChartMetrics([unauthorized]),
  { signalDbm: -70, expectedThroughputKbps: 433300, rateSource: 'client_rate' });

const noMetrics = { mode: 'Master', signal: 0, bitrateKbps: 0, clients: [
  { authorized: false, signal: 0, thrKbps: 0 },
] };
assert.deepEqual(wifiChartMetrics([noMetrics]),
  { signalDbm: null, expectedThroughputKbps: null, rateSource: null });

// STA mode: iwinfo info() describes this device's own upstream link.
const sta = { mode: 'Client', signal: -63, bitrateKbps: 72000, clients: [] };
assert.deepEqual(wifiChartMetrics([sta]),
  { signalDbm: -63, expectedThroughputKbps: 72000, rateSource: 'sta_bitrate' });

assert.deepEqual(wifiChartMetrics([]),
  { signalDbm: null, expectedThroughputKbps: null, rateSource: null });

console.log('wifi chart metric mapping: 5 tests OK');
