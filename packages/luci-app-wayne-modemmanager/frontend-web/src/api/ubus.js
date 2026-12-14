// #### Explanation: real ubus calls inside LuCI, mock data in `npm run dev`.
let rpc = null;
export const setRpc = (r) => { rpc = r || null; };
export const isLive = () => !!rpc;

export async function getLuciHostname() {
  if (rpc) {
    const board = await rpc.declare({ object: 'system', method: 'board' })().catch(() => null);
    if (board?.hostname) return board.hostname;
  }
  return 'Hamid';
}

export async function callWayneRpc(method, params = {}) {
  if (rpc) {
    const fn = rpc.declare({ object: 'wayne.telemetry', method, params: Object.keys(params) });
    return fn(...Object.values(params));
  }
  if (method === 'get_all') {
    return {
      hostname: 'Hamid',
      battery: { capacity: 99, status: 'Discharging', current_ma: -679, voltage_mv: 4295, temp_c: 42.0, charge_counter_mah: 2818 },
      cellular: { signal: { rsrp: -88, snr: 184, pct: 88 } },
      traffic: { conntrack_active: 180 },
      thermal: { cpu_c: 51, bat_c: 42 },
    };
  }
  return { ok: true, method, params };
}