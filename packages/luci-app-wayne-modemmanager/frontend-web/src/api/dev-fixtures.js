// #### TEST FIXTURE — dev server only.
// `npm run dev` has no ubus session, so this module stands in for the device and
// every shape below is copied from a real `wayne.telemetry` / `system` / `iwinfo`
// reply captured on the device (see docs/evidence/). The production bundle never
// imports it: main.jsx loads it behind `import.meta.env.DEV`, which vite replaces
// with `false`, so the import and this whole file are dropped from app.js.
// It wobbles with the clock only so the rolling window has something to draw.

const now = () => Date.now();
const wobble = (base, span, period = 9000) => base + Math.sin(now() / period) * span;
// Counters are cumulative since module load, so the UI sees sane byte totals.
const START = now();
const elapsed = () => (now() - START) / 1000;

const interfaces = () => {
  const t = elapsed();
  return [
    { name: 'rmnet_ipa0', class: 'cellular', rx_bytes: 41800000 + Math.round(t * 24000), tx_bytes: 6300000 + Math.round(t * 4100) },
    { name: 'wlan0', class: 'wifi', rx_bytes: 192000000 + Math.round(t * 96000), tx_bytes: 31000000 + Math.round(t * 15000) },
    { name: 'br-lan', class: 'other', rx_bytes: 8800000 + Math.round(t * 2100), tx_bytes: 5400000 + Math.round(t * 1300) },
  ];
};

const get_all = () => {
  const cap = Math.round(wobble(87, 0.5, 60000));
  const cur = Math.round(wobble(-679, 40));
  const volt = Number(wobble(4.295, 0.004).toFixed(3));
  const temp = Number(wobble(42, 0.4).toFixed(1));
  const cpu = Number(wobble(51, 1.5).toFixed(1));
  return {
    hostname: 'wayne',
    uptime_s: 246900 + elapsed(),
    battery: {
      capacity: cap,
      status: 'Discharging',
      current_ma: cur,
      voltage_mv: Math.round(volt * 1000),
      temp_c: temp,
      cycle_count: 13,
      charge_counter_mah: 2818,
      charge_full_mah: 2800,
      charge_full_design_mah: 3010,
      health: 'Good',
      present: true,
      technology: 'Li-poly',
      time_to_full_s: null,
      charger_temp_c: null,
    },
    usb: { present: false, online: false, current_ma: null, voltage_mv: null, type: null },
    charge: {
      inhibited: null, owner: 'none', owned: false,
      restrict_chg: null, restrict_cur: null, main_fcc_ua: null,
      parallel_input_suspend: null, battery_input_suspend: null,
      capacity: cap, battery_status: 'Discharging', usb_present: false,
      detail: 'Charge-current inhibition only; the battery stays connected and USB power can supplement load.',
    },
    thermal: {
      cpu_c: cpu,
      bat_c: Number(wobble(39.5, 0.3).toFixed(1)),
      sensors: [
        { name: 'cpuss-0-usr', temperature_c: Number((cpu - 0.4).toFixed(1)) },
        { name: 'cpu-1-0-usr', temperature_c: Number((cpu - 0.6).toFixed(1)) },
        { name: 'cpu-1-2-usr', temperature_c: Number((cpu - 0.3).toFixed(1)) },
        { name: 'cpuss-2-usr', temperature_c: cpu },
      ],
    },
    traffic: { conntrack_active: 180 },
    interfaces: interfaces(),
    memory: { total_bytes: 3811000320, available_bytes: 2202009600, used_bytes: 1608990720 },
    storage: [
      { mount: '/', total_bytes: 1073741824, used_bytes: 402653184, available_bytes: 671088640 },
      { mount: '/mnt/wayne-userdata', total_bytes: 55360638976, used_bytes: 12884901888, available_bytes: 42475737088 },
    ],
    // #### Explanation: the backend parses /tmp/dhcp.leases and ships the rows
    // inside get_all, so the dev shell reads exactly the shape the phone sends.
    // `hostname: null` is dnsmasq's '*' (a client that never sent a name).
    wifi: {
      available: true,
      enabled: true,
      radios: [{ name: 'radio0', up: true, pending: false }],
      leases: [
        { expires: Math.floor(Date.now() / 1000) + 3540, mac: 'a4:50:46:11:22:33', ip: '192.168.1.138', hostname: 'devhamid' },
        { expires: Math.floor(Date.now() / 1000) + 1800, mac: '3c:5a:b4:44:55:66', ip: '192.168.1.141', hostname: null },
        { expires: Math.floor(Date.now() / 1000) + 7200, mac: 'de:ad:be:ef:00:11', ip: '192.168.1.190', hostname: 'wired-nas' },
      ],
    },
    bluetooth: { supported: true, enabled: false },
    airplane: { requested: false, verified: null },
    cellular: {
      signal: { rsrp: Math.round(wobble(-88, 1.4)), rsrq: -9, rssi: -61, snr: Number(wobble(18.4, 0.6).toFixed(1)), pct: 88, source: 'modemmanager' },
      state: 'connected',
      operator: 'Telkomsel',
      registration: 'home',
      data: true,
      sim_slot: 1,
      sim_switch: false,
      sim_cache_age_s: 21.4,
      // Two cards, one registration: the shape qmicli --uim-get-card-status
      // produces after parse_uim(). The second slot is a real standby SIM.
      sims: [
        { slot: 1, card_state: 'present', present: true, usim_ready: true, active: true, state: 'active' },
        { slot: 2, card_state: 'present', present: true, usim_ready: true, active: false, state: 'standby' },
      ],
    },
  };
};

const usage = (period = 'month') => ({
  ok: true,
  source: 'vnstat',
  period,
  since: null,
  cellular: { rx_bytes: 1520000000, tx_bytes: 320000000, interfaces: ['rmnet_ipa0'] },
  wifi: { rx_bytes: 11600000000, tx_bytes: 1720000000, interfaces: ['wlan0'] },
  usb: null,
  labels: period === 'day' ? ['00h', '04h', '08h', '12h', '16h', '20h'] : ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'],
  series: {
    cellular_rx: [0.1e9, 0.2e9, 0.4e9, 0.5e9, 0.3e9, 0.1e9],
    cellular_tx: [0.02e9, 0.05e9, 0.08e9, 0.1e9, 0.05e9, 0.02e9],
    wifi_rx: [1.1e9, 0.6e9, 2.1e9, 3.2e9, 2.8e9, 2.6e9],
    wifi_tx: [0.1e9, 0.08e9, 0.3e9, 0.4e9, 0.35e9, 0.3e9],
  },
  month: {
    cellular: { rx_bytes: 14800000000, tx_bytes: 3600000000 },
    wifi: { rx_bytes: 214000000000, tx_bytes: 32000000000 },
    usb: null,
  },
  quota: { monthly_gb: 30, used_gb: 18.4, pct: 61.33333333333333, source: 'vnstat_month' },
});

const system_info = () => ({
  localtime: Math.round(now() / 1000),
  unixtime: Math.round(now() / 1000),
  uptime: Math.round(now() / 1000 - 1797000000),
  // procd reports sysinfo.loads[], which is the 1/5/15 min average scaled by 65536.
  load: [Math.round(wobble(0.42, 0.1) * 65536), Math.round(0.38 * 65536), Math.round(0.31 * 65536)],
  memory: { total: 3811000320, free: 410202112, shared: 0, buffered: 24117248, available: 2202009600, cached: 1426063360 },
  root: { total: 1073741824, free: 671088640, used: 402653184, avail: 671088640 },
  tmp: { total: 191889408, free: 180355072, used: 11534336, avail: 180355072 },
  swap: { total: 3221225472, free: 2147483648 },
});

const iwinfo_info = (device) => ({
  phy: 'phy0',
  ssid: 'wayne_5G',
  bssid: 'C4:6E:1F:3A:8B:21',
  country: 'ID',
  mode: 'Client',
  channel: 157,
  center_chan1: 155,
  frequency: 5785,
  txpower: 20,
  quality: 68,
  quality_max: 70,
  signal: -66,
  noise: -101,
  bitrate: 390000,
  encryption: { enabled: true, wpa: [2, 3], authentication: ['psk'], ciphers: ['ccmp'] },
  hwmodes: ['a', 'n', 'ac'],
  hwmodes_text: '802.11a/n/ac',
  hwmode: 'ac',
  htmode: 'VHT80',
  hardware: { id: [0x0271, 0x0301, 0x0271, 0x0301], name: device === 'wlan0' ? 'Qualcomm Atheros QCA6174 802.11ac Wireless Network Adapter' : 'unknown' },
});

const iwinfo_assoc = () => ({
  results: [
    { mac: 'A4:50:46:11:22:33', signal: -48, signal_avg: -50, noise: -95, inactive: 20, connected_time: 8421, thr: 288000, authorized: true, authenticated: true, rx: { packets: 91234, bytes: 120582144 }, tx: { packets: 71230, bytes: 88473600 } },
    { mac: '3C:5A:B4:44:55:66', signal: -61, signal_avg: -63, noise: -95, inactive: 140, connected_time: 3120, thr: 144000, authorized: true, authenticated: true, rx: { packets: 20114, bytes: 20115456 }, tx: { packets: 18220, bytes: 15335424 } },
  ],
});

const iwinfo_scan = () => ({
  results: [
    { ssid: 'wayne_5G', bssid: 'C4:6E:1F:3A:8B:21', mode: 'Master', band: 5, channel: 157, mhz: 5785, signal: -66, quality: 68, quality_max: 70 },
    { ssid: 'Studio_AP_AC', bssid: 'A0:63:91:77:88:99', mode: 'Master', band: 5, channel: 36, mhz: 5180, signal: -74, quality: 52, quality_max: 70 },
    { ssid: 'OpenWrt_Mesh_2.4G', bssid: 'DE:AD:BE:EF:00:11', mode: 'Master', band: 2, channel: 11, mhz: 2462, signal: -58, quality: 62, quality_max: 70 },
  ],
});

const network_dump = () => ({
  interface: [
    {
      interface: 'wan', up: true, pending: false, available: true, autostart: true,
      device: 'wlan0', l3_device: 'wlan0', proto: 'dhcp', uptime: 86400,
      'ipv4-address': [{ address: '192.168.8.167', mask: 24 }],
      'dns-server': ['192.168.8.1', '1.1.1.1'],
      route: [{ target: '0.0.0.0', mask: 0, nexthop: '192.168.8.1', source: '192.168.8.167' }],
    },
    { interface: 'lan', up: true, pending: false, available: true, autostart: true, device: 'br-lan', l3_device: 'br-lan', proto: 'static', uptime: 179700, 'ipv4-address': [{ address: '192.168.1.1', mask: 24 }] },
  ],
});

const uci = (config, section, option) => {
  const table = {
    'wayne_dash.global.apn': 'internet',
    'wayne_dash.global.monthly_quota_gb': '30',
    'wayne_dash.power.stop': '90',
  };
  const key = `${config}.${section}.${option}`;
  return table[key] === undefined ? null : { value: table[key] };
};

export const demoRpc = {
  declare({ object, method }) {
    return async (...args) => {
      if (object === 'wayne.telemetry') {
        if (method === 'get_all') return get_all();
        if (method === 'get_usage') return usage(args[0] || 'month');
        if (method === 'get_bands') return { ok: true, supported: ['eutran-1', 'eutran-3', 'eutran-5', 'eutran-8', 'eutran-40', 'utran-1', 'utran-8', 'egsm', 'dcs'], current: ['eutran-1', 'eutran-3', 'eutran-5', 'eutran-8', 'eutran-40', 'utran-1', 'utran-8', 'egsm', 'dcs'] };
        if (method === 'get_power_policy') return { inhibited: null, owner: 'none', owned: false, restrict_chg: null, restrict_cur: null, main_fcc_ua: null, parallel_input_suspend: null, battery_input_suspend: null, capacity: 87, battery_status: 'Discharging', usb_present: false, detail: 'Charge-current inhibition only; the battery stays connected and USB power can supplement load.', charge_limit_enabled: true, stop_charging_pct: 90, low_battery_shutdown_enabled: true, shutdown_pct: 3 };
        return { ok: true };
      }
      if (object === 'system' && method === 'board') {
        return { kernel: '4.19.325', hostname: 'wayne', model: 'Xiaomi Mi 6X (wayne)', system: 'ARMv8 Processor rev 4', board_name: 'xiaomi,wayne', rootfs_type: 'ext4', release: { distribution: 'ImmortalWrt', version: '25.12.1', target: 'mediatek/filogic' } };
      }
      if (object === 'system' && method === 'info') return system_info();
      if (object === 'iwinfo') {
        if (method === 'devices') return { devices: ['wlan0'] };
        if (method === 'info') return iwinfo_info(args[0]);
        if (method === 'assoclist') return iwinfo_assoc();
        if (method === 'scan') return iwinfo_scan();
      }
      if (object === 'network.interface' && method === 'dump') return network_dump();
      if (object === 'uci' && method === 'get') return uci(args[0], args[1], args[2]);
      return null;
    };
  },
};
