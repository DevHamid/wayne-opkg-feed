const validSignal = (value) => typeof value === 'number' && Number.isFinite(value) && value < 0;
const validRate = (value) => typeof value === 'number' && Number.isFinite(value) && value > 0;

// Three Wi-Fi arcs for the navigation-rail indicator: 3 strong, 2 medium,
// 1 weak-but-linked, null when no link has a measured signal. 0 is reserved
// for "Wi-Fi off", so any measured link lights at least one arc.
export function wifiStrength(dbm) {
  if (!validSignal(dbm)) return null;
  if (dbm >= -55) return 3;
  if (dbm >= -67) return 2;
  return 1;
}

// The rail glyph is an on/off lamp with an optional strength reading. An AP has
// no station signal of its own, so "on with nothing measured" must still draw a
// full glyph: the radio is broadcasting, and an empty track would read as
// "Wi-Fi off" while the dashboard says it is up.
export function wifiIndicatorLevel(on, airplane, strength) {
  if (!on || airplane) return 0;
  if (typeof strength === 'number' && Number.isFinite(strength) && strength >= 1) {
    return Math.min(3, Math.floor(strength));
  }
  return 3;
}

// AP signal/rate are per associated client, not properties of the AP itself.
// In STA mode iwinfo info() describes this device's upstream link directly.
// The vendor qcacld driver does not always set NL80211_STA_FLAG_AUTHORIZED in
// its station dump, so an empty authorized set is not proof of no clients:
// fall back to every measured station instead of blanking the chart.
export function wifiChartMetrics(devices = []) {
  const dev = devices[0];
  if (!dev) return { signalDbm: null, expectedThroughputKbps: null, rateSource: null };
  const mode = String(dev.mode || '').toLowerCase();
  if (mode.includes('client') || mode.includes('managed') || mode.includes('station')) {
    return {
      signalDbm: validSignal(dev.signal) ? dev.signal : null,
      expectedThroughputKbps: validRate(dev.bitrateKbps) ? dev.bitrateKbps : null,
      rateSource: validRate(dev.bitrateKbps) ? 'sta_bitrate' : null,
    };
  }
  const all = Array.isArray(dev.clients) ? dev.clients : [];
  const measured = all.filter((client) =>
    validSignal(client.signal) || validRate(client.thrKbps) || validRate(client.rateKbps));
  const authorized = measured.filter((client) => client.authorized === true);
  const source = authorized.length ? authorized : measured;
  const signals = source.map((client) => client.signal).filter(validSignal);
  const expected = source.map((client) => client.thrKbps).filter(validRate);
  const links = source.map((client) => client.rateKbps).filter(validRate);
  const throughput = expected.length ? expected.reduce((sum, value) => sum + value, 0) : null;
  const link = links.length ? links.reduce((sum, value) => sum + value, 0) : null;
  return {
    signalDbm: signals.length ? signals.reduce((sum, value) => sum + value, 0) / signals.length : null,
    expectedThroughputKbps: throughput ?? link,
    rateSource: throughput !== null ? 'expected_throughput' : link !== null ? 'client_rate' : null,
  };
}
