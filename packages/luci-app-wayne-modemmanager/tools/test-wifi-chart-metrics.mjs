import assert from 'node:assert/strict';
import { wifiChartMetrics } from '../frontend-web/src/lib/wifiMetrics.js';

const ap = { mode: 'Master', signal: null, bitrateKbps: null, clients: [
  { authorized: false, signal: 0, thrKbps: 0 },
  { authorized: true, signal: -51, thrKbps: 54000 },
] };
assert.deepEqual(wifiChartMetrics([ap]), { signalDbm: -51, expectedThroughputKbps: 54000 });

const noMetrics = { mode: 'Master', signal: 0, bitrateKbps: 0, clients: [
  { authorized: false, signal: 0, thrKbps: 0 },
] };
assert.deepEqual(wifiChartMetrics([noMetrics]), { signalDbm: null, expectedThroughputKbps: null });

const sta = { mode: 'Client', signal: -63, bitrateKbps: 72000, clients: [] };
assert.deepEqual(wifiChartMetrics([sta]), { signalDbm: -63, expectedThroughputKbps: 72000 });
console.log('wifi chart metric mapping: 3 tests OK');
