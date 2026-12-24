// #### Explanation: one client row per device seen by either iwinfo or dnsmasq.
// The Wi-Fi page needs a name and an IPv4 address, which only the DHCP lease has;
// iwinfo supplies the live signal, rate and counters. Neither source is invented:
// a field missing from both stays null and renders as an em dash.

const normMac = (value) => (typeof value === 'string' ? value.toLowerCase() : null);
const numberOrNull = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const emptyLink = {
  associated: false,
  signal: null,
  thrKbps: null,
  rateKbps: null,
  inactiveS: null,
  connectedS: null,
  rxBytes: null,
  txBytes: null,
};

export function mergeWifiClients(clients = [], leases = []) {
  const byMac = new Map();
  for (const lease of leases) {
    const mac = normMac(lease?.mac);
    if (mac && !byMac.has(mac)) byMac.set(mac, lease);
  }

  const seen = new Set();
  const rows = [];

  for (const client of Array.isArray(clients) ? clients : []) {
    const mac = normMac(client?.mac);
    if (!mac || seen.has(mac)) continue;
    seen.add(mac);
    const lease = byMac.get(mac) || null;
    rows.push({
      mac: client.mac || mac,
      hostname: lease?.hostname ?? null,
      ip: lease?.ip ?? null,
      expires: numberOrNull(lease?.expires),
      associated: true,
      signal: numberOrNull(client.signal),
      thrKbps: numberOrNull(client.thrKbps),
      rateKbps: numberOrNull(client.rateKbps),
      inactiveS: numberOrNull(client.inactiveS),
      connectedS: numberOrNull(client.connectedS),
      rxBytes: numberOrNull(client.rxBytes),
      txBytes: numberOrNull(client.txBytes),
    });
  }

  // A lease whose station is asleep or roamed away is still a real client on
  // this LAN; show it after the associated rows rather than dropping it.
  for (const lease of Array.isArray(leases) ? leases : []) {
    const mac = normMac(lease?.mac);
    if (!mac || seen.has(mac)) continue;
    seen.add(mac);
    rows.push({
      ...emptyLink,
      mac: lease.mac || mac,
      hostname: lease.hostname ?? null,
      ip: lease.ip ?? null,
      expires: numberOrNull(lease.expires),
    });
  }

  return rows;
}

/** Remaining lease time in seconds, or null for an unreadable/infinite lease. */
export function leaseRemainingS(expires, nowSeconds = Math.floor(Date.now() / 1000)) {
  const n = numberOrNull(expires);
  if (n === null || n <= 0) return null;
  return Math.max(0, n - nowSeconds);
}
