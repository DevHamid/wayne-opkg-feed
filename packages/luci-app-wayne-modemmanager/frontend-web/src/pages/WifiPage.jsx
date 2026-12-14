// #### Explanation: Wi-Fi radio. PLACEHOLDER values (needs iwinfo).
import React, { useState } from 'react';
import AreaChart from '../components/AreaChart';

export default function WifiPage({ state, series, onSwitchBand, onToggleWifi }) {
  const [scanOpen, setScanOpen] = useState(false);
  const [mode, setMode] = useState('Client');
  const is5G = state.wifiBand === '5G';

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-[1.35rem] font-extrabold tracking-tight">Wireless (LuCI Extended)</h2>
          <p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">Qualcomm WCN3990 • Dual-Band 802.11ac / 802.11n (`phy0` / `wlan0`)</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          <button onClick={onSwitchBand} className="px-4 py-2 rounded-xl bg-black/[0.055] dark:bg-white/[0.07] border border-black/10 text-xs font-bold">
            Band: {is5G ? '5 GHz (ac)' : '2.4 GHz (n)'}
          </button>
          <button onClick={() => setScanOpen((v) => !v)} className="px-4 py-2 rounded-xl bg-brandGreen text-white shadow text-xs font-bold">
            Scan Networks
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">📶 Radio Status</span><span className="chip !bg-brandGreen/15 !text-brandGreen">{state.wifiEnabled ? 'Connected' : 'Disabled'}</span></div>
          <div className="text-[2.1rem] font-black">{!state.wifiEnabled ? '0 Mbps' : is5G ? '390 Mbps' : '144 Mbps'}</div>
          <div className="text-[13.5px] font-bold text-[#686d76] mt-1 mb-3">
            {is5G ? 'Wi-Fi 5 (802.11ac) • 68% (-66 dBm)' : 'Wireless N (802.11n) • 84% (-58 dBm)'}
          </div>
          <div className="flex gap-2 flex-wrap">
            <button onClick={onToggleWifi} className="px-3.5 py-2 rounded-xl bg-black/[0.055] dark:bg-white/[0.07] border border-black/10 text-xs font-bold">
              {state.wifiEnabled ? 'Disable Radio' : 'Enable Radio'}
            </button>
            <button onClick={() => setMode((m) => (m === 'Client' ? 'Hotspot AP' : 'Client'))} className="px-3.5 py-2 rounded-xl bg-black/[0.055] dark:bg-white/[0.07] border border-black/10 text-xs font-bold">
              Mode: {mode}
            </button>
          </div>
        </div>

        <div className="glass-card lg:col-span-2">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🌐 Interface &amp; DHCP Details (LuCI)</span><span className="chip">wlan0</span></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>SSID / BSSID</span><span className="font-extrabold">{is5G ? 'wayne_5G (c4:6e:1f:..)' : 'wayne_2.4G (c4:6e:1f:..)'}</span></div>
              <div className="kv-row"><span>Frequency / Ch</span><span className="font-extrabold">{is5G ? '5785 MHz • Ch 157' : '2462 MHz • Ch 11'}</span></div>
              <div className="kv-row"><span>Channel Width</span><span className="font-extrabold">{is5G ? '80 MHz (VHT80)' : '20 MHz (HT20)'}</span></div>
              <div className="kv-row"><span>Tx Power</span><span className="font-extrabold">20 dBm (100 mW)</span></div>
            </div>
            <div className="flex flex-col gap-2.5">
              <div className="kv-row"><span>IPv4 Address</span><span className="font-extrabold">192.168.8.167</span></div>
              <div className="kv-row"><span>Gateway / DNS1</span><span className="font-extrabold">192.168.8.1</span></div>
              <div className="kv-row"><span>Subnet Mask</span><span className="font-extrabold">255.255.255.0</span></div>
              <div className="kv-row"><span>DHCP Lease</span><span className="font-extrabold">12h (lan)</span></div>
            </div>
          </div>
        </div>
      </div>

      {scanOpen && (
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🔍 Nearby Access Points</span><button className="chip" onClick={() => setScanOpen(false)}>Close ✕</button></div>
          <div className="flex flex-col gap-2.5">
            <div className="kv-row"><span>wayne_5G (Ch 157 • WPA2/WPA3)</span><span className="font-extrabold text-brandGreen">-66 dBm (Connected)</span></div>
            <div className="kv-row"><span>OpenWrt_Mesh_2.4G (Ch 11 • WPA2)</span><span className="font-extrabold">-58 dBm</span></div>
            <div className="kv-row"><span>Studio_AP_AC (Ch 36 • WPA2)</span><span className="font-extrabold">-74 dBm</span></div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Network Activity</span><span className="text-[17px] font-black text-brandGreen">{series.wifiAct.at(-1)} kB/s</span></div><AreaChart data={series.wifiAct} min={0} max={260} color="#16b864" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Wi-Fi Signal</span><span className="text-[17px] font-black text-brandBlue">{series.wifiSig.at(-1)} dBm</span></div><AreaChart data={series.wifiSig} min={-90} max={-40} color="#32a8ff" /></div>
        <div className="glass-card md:col-span-2 lg:col-span-1 flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Link Speed</span><span className="text-[17px] font-black text-brandPurple">{series.wifiSpd.at(-1)} Mbps</span></div><AreaChart data={series.wifiSpd} min={0} max={450} color="#8b5cf6" /></div>
      </div>
    </div>
  );
}