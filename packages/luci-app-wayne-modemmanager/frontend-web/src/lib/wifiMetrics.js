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

// AP signal/rate are per associated client, not properties of the AP itself.
// In STA mode iwinfo info() describes this device's upstream link directly.
export function wifiChartMetrics(devices = []) {
  const dev = devices[0];
  if (!dev) return { signalDbm: null, expectedThroughputKbps: null };
  const mode = String(dev.mode || '').toLowerCase();
  if (mode.includes('client') || mode.includes('managed') || mode.includes('station')) {
    return {
      signalDbm: validSignal(dev.signal) ? dev.signal : null,
      expectedThroughputKbps: validRate(dev.bitrateKbps) ? dev.bitrateKbps : null,
    };
  }
  const clients = (dev.clients || []).filter((client) => client.authorized !== false);
  const signals = clients.map((client) => client.signal).filter(validSignal);
  const rates = clients.map((client) => client.thrKbps).filter(validRate);
  return {
    signalDbm: signals.length ? signals.reduce((sum, value) => sum + value, 0) / signals.length : null,
    expectedThroughputKbps: rates.length ? rates.reduce((sum, value) => sum + value, 0) : null,
  };
}
