// #### Explanation: the Wi-Fi client list is the union of the radio view
// (iwinfo assoclist) and the dhcp lease table the backend parses from
// /tmp/dhcp.leases. These cases pin the join, the lease-only row (a station that
// is asleep but still holds an address), the null-not-zero rule and the lease
// countdown.
import assert from 'node:assert/strict';
import { mergeWifiClients, leaseRemainingS } from '../frontend-web/src/lib/wifiClients.js';

const NOW = 1_800_000_000;
const client = (over = {}) => ({
  mac: 'A4:50:46:11:22:33', authorized: true, signal: -48, inactiveS: 20, connectedS: 8421,
  thrKbps: 288000, rateKbps: 390000, rxBytes: 120582144, txBytes: 88473600, ...over,
});
const lease = (over = {}) => ({
  expires: NOW + 3600, mac: 'a4:50:46:11:22:33', ip: '192.168.1.138', hostname: 'devhamid', ...over,
});

// joined on the MAC, case-insensitively
let rows = mergeWifiClients([client()], [lease()]);
assert.equal(rows.length, 1);
assert.equal(rows[0].hostname, 'devhamid');
assert.equal(rows[0].ip, '192.168.1.138');
assert.equal(rows[0].associated, true);
assert.equal(rows[0].signal, -48);
assert.equal(rows[0].thrKbps, 288000);
assert.equal(rows[0].rateKbps, 390000);

// a station with no lease: radio data only, address null (never 0)
rows = mergeWifiClients([client({ mac: '3c:5a:b4:44:55:66', signal: -61, thrKbps: null, rateKbps: 144000 })], []);
assert.equal(rows[0].hostname, null);
assert.equal(rows[0].ip, null);
assert.equal(rows[0].thrKbps, null);
assert.equal(rows[0].rateKbps, 144000);

// a lease without an associated station stays listed, marked not associated
rows = mergeWifiClients([], [lease({ mac: 'de:ad:be:ef:00:11', ip: '192.168.1.190', hostname: 'wired-nas' })]);
assert.equal(rows.length, 1);
assert.equal(rows[0].associated, false);
assert.equal(rows[0].signal, null, 'no radio reading is null, never 0');
assert.equal(rows[0].ip, '192.168.1.190');

// associated rows first, lease-only rows after
rows = mergeWifiClients(
  [client()],
  [lease(), lease({ mac: 'de:ad:be:ef:00:11', ip: '192.168.1.190', hostname: 'wired-nas' })],
);
assert.equal(rows.length, 2);
assert.equal(rows[0].associated, true);
assert.equal(rows[1].associated, false);

// an unnamed client keeps a null hostname so the row shows the address
rows = mergeWifiClients([client({ mac: '3c:5a:b4:44:55:66' })], [lease({ mac: '3c:5a:b4:44:55:66', hostname: null })]);
assert.equal(rows[0].hostname, null);

// the same mac twice in the lease file must not duplicate the row
rows = mergeWifiClients([client()], [lease(), lease({ ip: '192.168.1.139' })]);
assert.equal(rows.length, 1);
assert.equal(rows[0].ip, '192.168.1.138');

// countdown
assert.equal(leaseRemainingS(NOW + 90, NOW), 90);
assert.equal(leaseRemainingS(NOW - 90, NOW), 0, 'an expired lease counts to zero, not negative');
assert.equal(leaseRemainingS(0, NOW), null, 'expires 0 is a permanent lease, not an expired one');
assert.equal(leaseRemainingS(null, NOW), null);
assert.equal(leaseRemainingS(undefined, NOW), null);

// nothing at all
assert.deepEqual(mergeWifiClients(), []);
assert.deepEqual(mergeWifiClients([], []), []);

console.log('test-clients: ok');
