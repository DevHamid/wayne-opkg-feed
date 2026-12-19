// #### Explanation: the only way data enters the UI. Every helper returns the
// backend reply or null — a missing object, a refused ACL or a dead ubus never
// throws and never falls back to a made-up value. Without an rpc session (plain
// `vite` dev server) the app runs on the fixture in `dev-fixtures.js`; that file
// is replaced by dead code in the production bundle.
let rpc = null;
let fixture = false;

export const setRpc = (r, isFixtureSource = false) => {
  rpc = r || null;
  fixture = !!r && !!isFixtureSource;
};
export const isLive = () => !!rpc;
/** true only when the attached client is the dev fixture, never a ubus session. */
export const isFixture = () => fixture;

/** ubus call through the LuCI session. null on any failure. */
async function call(object, method, params = [], args = []) {
  if (!rpc) return null;
  // LuCI aborts every RPC at L.env.rpctimeout (20 s by default). A SIM switch
  // or a modem restart legitimately takes minutes, and the abort used to look
  // like "no answer from wayne.telemetry" while the backend was still working.
  if (typeof window !== 'undefined' && window.L?.env) {
    window.L.env.rpctimeout = Math.max(window.L.env.rpctimeout ?? 20, 300);
  }
  try {
    const fn = rpc.declare({ object, method, params });
    const res = await fn(...args);
    return res ?? null;
  } catch (_) {
    return null;
  }
}

export const callWayneRpc = (method, params = {}) => {
  const keys = Object.keys(params);
  return call('wayne.telemetry', method, keys, keys.map((k) => params[k]));
};

/** system.board: {kernel, hostname, model, system, release{...}} */
export const getBoard = () => call('system', 'board');

/** system.info: {uptime, load[3], memory{total,free,available,cached}, swap{total,free}} */
export const getSystemInfo = () => call('system', 'info');

export const getIwinfoDevices = () => call('iwinfo', 'devices');
export const getIwinfoInfo = (device) => call('iwinfo', 'info', ['device'], [device]);
export const getIwinfoAssoc = (device) => call('iwinfo', 'assoclist', ['device'], [device]);
export const getIwinfoScan = (device) => call('iwinfo', 'scan', ['device'], [device]);

/** network.interface dump: live IPv4/uptime of the interfaces, not the config. */
export const getNetworkInterfaces = () => call('network.interface', 'dump');

/** uci get <config>.<section>.<option> -> {value} */
export const getUci = (config, section, option) =>
  call('uci', 'get', ['config', 'section', 'option'], [config, section, option]);

export const getHostname = async () => {
  const board = await getBoard();
  return typeof board?.hostname === 'string' && board.hostname ? board.hostname : '';
};
