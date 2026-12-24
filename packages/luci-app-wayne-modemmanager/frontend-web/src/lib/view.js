// #### Explanation: one pure mapping from raw backend replies to what the pages
// show. Everything here is a read of a real reply or null — the pages never see
// the raw JSON, and they never see a default that looks like a measurement.
import { num, pctOf } from './format';
import { series, latest, pctPerMinute } from './series';
import { wifiChartMetrics, wifiStrength } from './wifiMetrics';
import { mergeWifiClients } from './wifiClients';
import { simBadge, simRows } from './sims';

const bandOf = (mhz) => {
  const f = num(mhz);
  if (f === null) return null;
  if (f >= 2400 && f < 2500) return '2.4 GHz';
  if (f >= 4900 && f < 5925) return '5 GHz';
  if (f >= 5925) return '6 GHz';
  return null;
};

export const wifiDevice = (info, assoc, device) => ({
  name: device,
  phy: info?.phy || null,
  ssid: info?.ssid || null,
  bssid: info?.bssid || null,
  mode: info?.mode || null,
  channel: num(info?.channel),
  freqMhz: num(info?.frequency),
  band: bandOf(info?.frequency),
  signal: num(info?.signal),
  noise: num(info?.noise),
  quality: num(info?.quality),
  qualityMax: num(info?.quality_max),
  bitrateKbps: num(info?.bitrate),
  txpower: num(info?.txpower),
  hwmode: info?.hwmode || null,
  htmode: info?.htmode || null,
  encryption: info?.encryption || null,
  clients: Array.isArray(assoc?.results)
    ? assoc.results.map((c) => ({
        mac: c.mac || null,
        authorized: typeof c.authorized === 'boolean' ? c.authorized : null,
        signal: num(c.signal),
        inactiveS: num(c.inactive),
        connectedS: num(c.connected_time),
        thrKbps: num(c.thr),
        // iwinfo reports the negotiated PHY rate in rx/tx.rate (kbit/s). It is a
        // real measured rate and the fallback when the driver omits expected
        // throughput (thr).
        rateKbps: num(c.tx?.rate) ?? num(c.rx?.rate),
        rxBytes: num(c.rx?.bytes),
        txBytes: num(c.tx?.bytes),
      }))
    : null,
});

export function buildView(t) {
  const d = t.data || null;
  const b = d?.battery || null;
  const sig = d?.cellular?.signal || null;
  const s = t.system || null;
  const mem = d?.memory || null;

  const sigPct = num(sig?.pct);
  const load1 = Array.isArray(s?.load) ? num(s.load[0]) : null;

  const batCurrentMa = num(b?.current_ma);
  const batVoltV = num(b?.voltage_mv) === null ? null : num(b.voltage_mv) / 1000;
  const batPowerW =
    batCurrentMa !== null && batVoltV !== null ? Math.abs(batCurrentMa * batVoltV) / 1000 : null;

  const drainPctPerMin = pctPerMinute(t.samples, 'batPct');
  const batPct = num(b?.capacity);
  const chargeCounterMah = num(b?.charge_counter_mah);
  const currentAbsMa = batCurrentMa === null ? null : Math.abs(batCurrentMa);
  // #### Explanation: capacity only moves in 1 % steps, so a 60-sample window at 1.4 s
  // almost never sees a change and the percentage slope stays null. The fuel gauge's
  // charge counter divided by the instantaneous draw is the honest estimate; the
  // window slope is only a fallback.
  const etaFromCounter =
    chargeCounterMah !== null && chargeCounterMah > 0 && currentAbsMa !== null && currentAbsMa > 1
      ? (chargeCounterMah / currentAbsMa) * 3600
      : null;
  const etaFromWindow =
    drainPctPerMin !== null && drainPctPerMin > 0.01 && batPct !== null
      ? (batPct / drainPctPerMin) * 60
      : null;
  const etaDischargeS = etaFromCounter ?? etaFromWindow;
  const etaSource = etaFromCounter !== null ? 'charge_counter' : etaFromWindow !== null ? 'window' : null;

  const fullMah = num(b?.charge_full_mah);
  const designMah = num(b?.charge_full_design_mah);

  const swapTotalB = num(s?.swap?.total);
  const swapFreeB = num(s?.swap?.free);
  const wifiMetrics = wifiChartMetrics(t.wifi?.devices || []);
  // #### Explanation: every slot the backend could read, with the live signal on
  // the active one only (the modem registers on a single slot at a time).
  const simsList = simRows(d?.cellular?.sims, {
    operator: d?.cellular?.operator || null,
    state: d?.cellular?.state || null,
    registration: d?.cellular?.registration || null,
    signal: { rsrp: num(sig?.rsrp), rsrq: num(sig?.rsrq), rssi: num(sig?.rssi), snr: num(sig?.snr), pct: sigPct },
  });

  const net = (() => {
    const list = Array.isArray(t.ifaces?.interface) ? t.ifaces.interface : [];
    if (!list.length) return null;
    const dev = t.wifi?.devices?.[0]?.name;
    const up = list.find((i) => i.up && dev && (i.l3_device === dev || i.device === dev)) ||
      list.find((i) => i.up && i.proto !== 'static');
    if (!up) return null;
    const v4 = Array.isArray(up['ipv4-address']) ? up['ipv4-address'][0] : null;
    const route = Array.isArray(up.route) ? up.route.find((r) => num(r.mask) === 0) : null;
    const dns = Array.isArray(up['dns-server']) ? up['dns-server'] : null;
    return {
      name: up.interface || null,
      device: up.l3_device || up.device || null,
      proto: up.proto || null,
      uptimeS: num(up.uptime),
      ipv4: v4?.address || null,
      mask: num(v4?.mask),
      gateway: route?.nexthop || null,
      dns,
    };
  })();

  return {
    live: t.live,
    hostname: typeof d?.hostname === 'string' && d.hostname ? d.hostname : typeof t.board?.hostname === 'string' && t.board.hostname ? t.board.hostname : null,
    model: t.board?.model || null,
    boardName: t.board?.board_name || null,
    kernel: t.board?.kernel || null,
    release: t.board?.release || null,
    uptimeS: num(d?.uptime_s) ?? num(s?.uptime),

    bat: {
      pct: batPct,
      status: b?.status || null,
      charging: b?.status === 'Charging' || b?.status === 'Full',
      currentMa: batCurrentMa,
      voltV: batVoltV,
      tempC: num(b?.temp_c),
      powerW: batPowerW,
      chargeCounterMah: num(b?.charge_counter_mah),
      fullMah,
      designMah,
      health: b?.health || null,
      technology: b?.technology || null,
      present: typeof b?.present === 'boolean' ? b.present : null,
      cycles: num(b?.cycle_count),
      timeToFullS: num(b?.time_to_full_s),
      chargerTempC: num(b?.charger_temp_c),
      etaDischargeS,
      etaSource,
      drainPctPerMin,
      healthPct: pctOf(fullMah, designMah),
      counterPct: pctOf(chargeCounterMah, fullMah),
    },

    usb: {
      present: typeof d?.usb?.present === 'boolean' ? d.usb.present : null,
      online: typeof d?.usb?.online === 'boolean' ? d.usb.online : null,
      currentMa: num(d?.usb?.current_ma),
      voltV: num(d?.usb?.voltage_mv) === null ? null : num(d.usb.voltage_mv) / 1000,
      type: d?.usb?.type || null,
    },

    signal: {
      rsrp: num(sig?.rsrp),
      rsrq: num(sig?.rsrq),
      rssi: num(sig?.rssi),
      snr: num(sig?.snr),
      pct: sigPct,
      bars: sigPct === null ? null : Math.max(0, Math.min(4, Math.ceil(sigPct / 25))),
      source: sig?.source || null,
    },

    cell: {
      state: d?.cellular?.state || null,
      operator: d?.cellular?.operator || null,
      registration: d?.cellular?.registration || null,
      data: typeof d?.cellular?.data === 'boolean' ? d.cellular.data : null,
      simSlot: num(d?.cellular?.sim_slot),
      simSwitch: typeof d?.cellular?.sim_switch === 'boolean' ? d.cellular.sim_switch : null,
      simAgeS: num(d?.cellular?.sim_cache_age_s),
      sims: simsList,
      simBadge: simBadge(simsList),
      networkMode: typeof d?.cellular?.network_mode === 'string' ? d.cellular.network_mode : null,
      reapplyBoot: typeof d?.cellular?.reapply_boot === 'boolean' ? d.cellular.reapply_boot : null,
    },

    wifi: {
      available: typeof d?.wifi?.available === 'boolean' ? d.wifi.available : null,
      enabled: typeof d?.wifi?.enabled === 'boolean' ? d.wifi.enabled : null,
      radios: Array.isArray(d?.wifi?.radios) ? d.wifi.radios : [],
      devices: Array.isArray(t.wifi?.devices) ? t.wifi.devices : [],
      scan: Array.isArray(t.wifi?.scan) ? t.wifi.scan : null,
      // #### Explanation: join the radio view with the dnsmasq lease table. The
      // backend reads /tmp/dhcp.leases into get_all.wifi.leases; iwinfo supplies
      // the live signal/rate. A MAC known by only one side is still listed.
      leases: Array.isArray(d?.wifi?.leases) ? d.wifi.leases : [],
      clients: mergeWifiClients(
        t.wifi?.devices?.[0]?.clients || [],
        Array.isArray(d?.wifi?.leases) ? d.wifi.leases : [],
      ),
      // #### Explanation: bars from the real link. A Master interface has no
      // signal of its own, so AP mode uses the average associated-client RSSI;
      // STA mode uses the station RSSI. The thresholds live in lib/wifiMetrics
      // so the rail and the charts cannot drift apart; 0 is reserved for Wi-Fi off.
      strength: wifiStrength(wifiMetrics.signalDbm),
      linkKbps: wifiMetrics.expectedThroughputKbps,
      rateSource: wifiMetrics.rateSource,
    },

    bt: {
      supported: typeof d?.bluetooth?.supported === 'boolean' ? d.bluetooth.supported : null,
      enabled: typeof d?.bluetooth?.enabled === 'boolean' ? d.bluetooth.enabled : null,
    },

    airplane: {
      requested: typeof d?.airplane?.requested === 'boolean' ? d.airplane.requested : null,
      verified: typeof d?.airplane?.verified === 'boolean' ? d.airplane.verified : null,
    },

    thermal: {
      cpuC: num(d?.thermal?.cpu_c),
      batC: num(d?.thermal?.bat_c),
      sensors: Array.isArray(d?.thermal?.sensors) ? d.thermal.sensors : [],
    },

    mem: {
      totalB: num(mem?.total_bytes) ?? num(s?.memory?.total),
      usedB: num(mem?.used_bytes) ?? (num(s?.memory?.total) !== null && num(s?.memory?.available) !== null ? num(s.memory.total) - num(s.memory.available) : null),
      availableB: num(mem?.available_bytes) ?? num(s?.memory?.available),
      cachedB: num(s?.memory?.cached),
      bufferedB: num(s?.memory?.buffered),
      swapTotalB,
      swapFreeB,
      swapUsedB: swapTotalB !== null && swapFreeB !== null ? swapTotalB - swapFreeB : null,
    },

    load: {
      l1: load1 === null ? null : load1 / 65536,
      l5: Array.isArray(s?.load) && num(s.load[1]) !== null ? num(s.load[1]) / 65536 : null,
      l15: Array.isArray(s?.load) && num(s.load[2]) !== null ? num(s.load[2]) / 65536 : null,
    },

    storage: Array.isArray(d?.storage) ? d.storage : [],

    traffic: { conntrack: num(d?.traffic?.conntrack_active) },

    ifaces: Array.isArray(d?.interfaces) ? d.interfaces : [],

    usage: t.usage || null,
    apn: t.apn || null,
    net,

    samples: t.samples,
    series: {
      rsrp: series(t.samples, 'rsrp'),
      snr: series(t.samples, 'snr'),
      sigPct: series(t.samples, 'sigPct'),
      batPct: series(t.samples, 'batPct'),
      batCurr: series(t.samples, 'batCurr'),
      batVolt: series(t.samples, 'batVolt'),
      batTemp: series(t.samples, 'batTemp'),
      batPower: series(t.samples, 'batPower'),
      chargeCounter: series(t.samples, 'chargeCounter'),
      load: series(t.samples, 'load'),
      memUsedB: series(t.samples, 'memUsedB'),
      swapUsedB: series(t.samples, 'swapUsedB'),
      cpuC: series(t.samples, 'cpuC'),
      batC: series(t.samples, 'batC'),
      cellRxBps: series(t.samples, 'cellRxBps'),
      cellTxBps: series(t.samples, 'cellTxBps'),
      wifiRxBps: series(t.samples, 'wifiRxBps'),
      wifiTxBps: series(t.samples, 'wifiTxBps'),
      wifiSignal: series(t.samples, 'wifiSignal'),
      wifiBitrate: series(t.samples, 'wifiBitrate'),
    },
    latest: {
      cellRxBps: latest(t.samples, 'cellRxBps'),
      cellTxBps: latest(t.samples, 'cellTxBps'),
      wifiRxBps: latest(t.samples, 'wifiRxBps'),
      wifiTxBps: latest(t.samples, 'wifiTxBps'),
      wifiSignal: latest(t.samples, 'wifiSignal'),
      wifiBitrate: latest(t.samples, 'wifiBitrate'),
      load: latest(t.samples, 'load'),
      memUsedB: latest(t.samples, 'memUsedB'),
    },
    lastAt: t.lastAt,
    error: t.error,
  };
}
