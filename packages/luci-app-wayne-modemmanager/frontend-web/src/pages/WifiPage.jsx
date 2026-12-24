// #### Explanation: Wi-Fi straight from iwinfo — `info` for the link, `assoclist`
// for associated stations, `scan` only when the user asks (a scan drops the link
// briefly on some drivers). No band or mode is invented: what iwinfo reports is
// what is shown.
import React, { useState } from 'react';
import AreaChart from '../components/AreaChart';
import { DASH, fmt, fmtDuration, fmtKbps, fmtMbps } from '../lib/format';
import { wifiChartMetrics } from '../lib/wifiMetrics';
import { htLabel } from '../lib/wifiLabel';
import { leaseRemainingS } from '../lib/wifiClients';

const encLabel = (e) => {
  if (!e) return DASH;
  if (!e.enabled) return 'open';
  const parts = [];
  if (Array.isArray(e.wpa) && e.wpa.length) parts.push(e.wpa.map((n) => (n === 1 ? 'WPA' : `WPA${n}`)).join('/'));
  if (Array.isArray(e.authentication) && e.authentication.length) parts.push(e.authentication.join('/'));
  if (Array.isArray(e.ciphers) && e.ciphers.length) parts.push(e.ciphers.join('/'));
  return parts.length ? parts.join(' • ') : 'enabled';
};

export default function WifiPage({ v, onScan }) {
  const [scanning, setScanning] = useState(false);
  const devices = v.wifi.devices || [];
  const dev = devices[0] || null;
  const radios = v.wifi.radios || [];
  const clients = dev?.clients;
  // #### Explanation: one row per device either side knows. The radio gives
  // signal/rate, dnsmasq's lease gives the name and address; view.js already
  // joined them (lib/wifiClients), so this page only decides how to print it.
  const rows = Array.isArray(v.wifi.clients) ? v.wifi.clients : [];
  const onRadio = rows.filter((r) => r.associated).length;
  const chartMetrics = wifiChartMetrics(devices);
  const apMode = String(dev?.mode || '').toLowerCase() === 'master';
  const withLease = rows.filter((r) => r.ip !== null).length;
  // #### Explanation: a Master interface has no bitrate or signal of its own.
  // Use the same client metrics as the charts (expected throughput, or the
  // negotiated rate when the driver omits thr) instead of printing a dash.
  const linkRate = typeof dev?.bitrateKbps === 'number' && dev.bitrateKbps > 0
    ? dev.bitrateKbps
    : chartMetrics.expectedThroughputKbps;
  const linkHeadline = linkRate !== null ? fmtKbps(linkRate) : (htLabel(dev?.htmode) || DASH);
  const linkSignal = typeof dev?.signal === 'number' && dev.signal < 0
    ? dev.signal
    : chartMetrics.signalDbm;
  const emptyMetricLabel = apMode
    ? 'iwinfo reports no associated client signal/rate'
    : 'Driver reports no Wi-Fi link metrics';
  const rateLabel = apMode
    ? chartMetrics.rateSource === 'client_rate' ? 'Client link speed' : 'Client expected throughput'
    : 'STA link rate';

  const doScan = async () => {
    setScanning(true);
    try {
      await onScan();
    } finally {
      setScanning(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Wireless (LuCI Extended)</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">
            iwinfo {dev ? `${dev.name} • ${dev.phy || 'phy'}` : DASH} • {dev?.hwmode ? `802.11${dev.hwmode}` : DASH} {dev?.htmode ? `(${dev.htmode})` : ''}
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <span className={`chip ${v.wifi.enabled ? '!bg-brandGreen/15 !text-brandGreen' : ''}`}>
            {v.wifi.enabled === null ? DASH : v.wifi.enabled ? 'Radio up' : 'Radio down'}
          </span>
          <button
            disabled={!dev || scanning}
            onClick={doScan}
            className="px-4 py-2 rounded-xl bg-brandGreen text-white shadow text-xs font-bold disabled:opacity-50"
          >
            {scanning ? 'Scanning…' : 'Scan Networks'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[15px] font-extrabold">📶 Link</span>
            <span className="chip !bg-brandGreen/15 !text-brandGreen">{dev?.mode || DASH}</span>
          </div>
          <div className="text-[2.1rem] font-black leading-tight">{linkHeadline}</div>
          <div className="text-[13.5px] font-bold text-[#686d76] mt-1 mb-3">
            {linkSignal !== null
              ? `${fmt(linkSignal, 0, 'dBm')}${apMode ? ' avg client signal' : ''}${dev?.quality !== null && dev?.quality !== undefined && dev?.qualityMax ? ` • ${dev.quality}/${dev.qualityMax} quality` : ''}`
              : emptyMetricLabel}
          </div>
          <div className="flex flex-col gap-2">
            <div className="kv-row"><span>SSID</span><span className="font-extrabold">{dev?.ssid || DASH}</span></div>
            <div className="kv-row"><span>BSSID</span><span className="font-extrabold tabular-nums">{dev?.bssid || DASH}</span></div>
            <div className="kv-row"><span>Band / channel</span><span className="font-extrabold">{dev ? `${dev.band || DASH} • ch ${fmt(dev.channel, 0)}` : DASH}</span></div>
            <div className="kv-row"><span>Frequency</span><span className="font-extrabold">{dev ? fmt(dev.freqMhz, 0, 'MHz') : DASH}</span></div>
          </div>
        </div>

        <div className="glass-card lg:col-span-2">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[15px] font-extrabold">🌐 Interface &amp; DHCP Details (live)</span>
            <span className="chip">{v.net?.proto || DASH}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>Device / proto</span><span className="font-extrabold">{v.net ? `${v.net.device || DASH} • ${v.net.proto || DASH}` : DASH}</span></div>
              <div className="kv-row"><span>IPv4 address</span><span className="font-extrabold tabular-nums">{v.net?.ipv4 ? `${v.net.ipv4}/${fmt(v.net.mask, 0)}` : DASH}</span></div>
              <div className="kv-row"><span>Gateway</span><span className="font-extrabold tabular-nums">{v.net?.gateway || DASH}</span></div>
              <div className="kv-row"><span>DNS</span><span className="font-extrabold tabular-nums">{v.net?.dns?.length ? v.net.dns.join(', ') : DASH}</span></div>
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>Tx power</span><span className="font-extrabold">{dev ? fmt(dev.txpower, 0, 'dBm') : DASH}</span></div>
              <div className="kv-row"><span>HT mode</span><span className="font-extrabold">{dev?.htmode || DASH}</span></div>
              <div className="kv-row"><span>Encryption</span><span className="font-extrabold">{encLabel(dev?.encryption)}</span></div>
              <div className="kv-row"><span>Uplink uptime</span><span className="font-extrabold">{fmtDuration(v.net?.uptimeS)}</span></div>
            </div>
          </div>
        </div>
      </div>

      <div className="glass-card">
        <div className="flex items-center justify-between mb-1">
          <span className="text-[15px] font-extrabold">👥 Clients</span>
          <span className="chip">
            {rows.length ? `${onRadio} on Wi-Fi${withLease > onRadio ? ` • ${withLease} with a lease` : ''}` : DASH}
          </span>
        </div>
        <p className="text-[11px] font-bold text-[#8b9098] mb-3">
          radio from the iwinfo assoclist, name and address from the dhcp lease table
        </p>
        {rows.length ? (
          <div className="flex flex-col gap-2.5">
            {rows.map((r) => {
              const left = leaseRemainingS(r.expires);
              const rate = r.thrKbps ?? r.rateKbps;
              const signal = typeof r.signal === 'number' && r.signal < 0 ? r.signal : null;
              return (
                <div className="kv-row" key={r.mac}>
                  <span className="flex flex-col min-w-0">
                    <span className="font-extrabold truncate">{r.hostname || r.ip || r.mac}</span>
                    <span className="text-[11px] font-mono text-[#8b9098] truncate">
                      {r.ip ? `${r.ip} • ${r.mac}` : r.mac}
                    </span>
                  </span>
                  <span className="text-right tabular-nums">
                    <span className="font-extrabold">
                      {r.associated ? `${fmt(signal, 0, 'dBm')} • ${fmtKbps(rate)}` : 'not associated'}
                    </span>
                    <span className="block text-[11px] font-bold text-[#8b9098]">
                      {left !== null ? `lease ${fmtDuration(left)} left` : r.ip ? 'lease without expiry' : 'no lease'}
                      {r.associated && r.inactiveS !== null ? ` • idle ${fmtDuration(r.inactiveS)}` : ''}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs font-bold text-[#6b7280]">
            {clients === null
              ? 'iwinfo assoclist unavailable; the dhcp lease table is empty too.'
              : 'iwinfo reports no associated station, and no dhcp lease is active.'}
          </p>
        )}
      </div>

      {Array.isArray(v.wifi.scan) && (
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[15px] font-extrabold">🔍 Nearby Access Points</span>
            <span className="chip">{v.wifi.scan.length} found</span>
          </div>
          <div className="flex flex-col gap-2.5">
            {v.wifi.scan.length ? v.wifi.scan.map((a) => (
              <div className="kv-row" key={a.bssid}>
                <span>{a.ssid || '(hidden)'} • ch {fmt(a.channel, 0)} • {a.mhz ? `${fmt(a.mhz / 1000, 3)} GHz` : DASH}</span>
                <span className="font-extrabold tabular-nums">{fmt(a.signal, 0, 'dBm')} • {a.encryption?.enabled === false ? 'open' : 'encrypted'}</span>
              </div>
            )) : <p className="text-xs font-bold text-[#686d76]">No results.</p>}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Traffic (RX)</span><span className="text-[17px] font-black text-brandGreen">{fmtMbps(v.latest.wifiRxBps)}</span></div>
          <AreaChart data={v.series.wifiRxBps} min={0} max={Math.max(1, v.latest.wifiRxBps || 0) * 2} color="#16b864" />
        </div>
        <div className="glass-card flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Wi-Fi Signal {apMode ? '(associated clients)' : '(STA link)'}</span><span className="text-[17px] font-black text-brandBlue">{fmt(v.latest.wifiSignal ?? chartMetrics.signalDbm, 0, 'dBm')}</span></div>
          <AreaChart data={v.series.wifiSignal} min={-95} max={-40} color="#32a8ff" emptyLabel={emptyMetricLabel} />
        </div>
        <div className="glass-card md:col-span-2 lg:col-span-1 flex flex-col gap-2.5">
          <div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">{rateLabel}</span><span className="text-[17px] font-black text-brandPurple">{fmtKbps(v.latest.wifiBitrate ?? chartMetrics.expectedThroughputKbps)}</span></div>
          <AreaChart data={v.series.wifiBitrate} min={0} max={Math.max(1, chartMetrics.expectedThroughputKbps || 0) * 1.2} color="#8b5cf6" emptyLabel={emptyMetricLabel} />
        </div>
      </div>

      <div className="glass-card">
        <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">📻 Radios</span><span className="chip">{radios.length ? `${radios.length} radio${radios.length === 1 ? '' : 's'}` : DASH}</span></div>
        <div className="flex flex-col gap-2.5">
          {radios.length ? radios.map((r) => (
            <div className="kv-row" key={r.name}>
              <span>{r.name}</span>
              <span className={`font-extrabold ${r.up ? 'text-brandGreen' : ''}`}>{r.up ? 'up' : 'down'}{r.pending ? ' • pending' : ''}</span>
            </div>
          )) : <p className="text-xs font-bold text-[#686d76]">wayne.telemetry reported no radio.</p>}
        </div>
      </div>
    </div>
  );
}
