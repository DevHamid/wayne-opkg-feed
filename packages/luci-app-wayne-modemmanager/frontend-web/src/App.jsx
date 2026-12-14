// #### Explanation: root component: holds state, polls the backend every 1.4 s, switches pages.
import React, { useEffect, useState } from 'react';
import { callWayneRpc, getLuciHostname, isLive } from './api/ubus';
import DuoRail, { ModemNavbarSection } from './components/DuoRail';
import HomePage from './pages/HomePage';
import UsagePage from './pages/UsagePage';
import CellularPage from './pages/CellularPage';
import WifiPage from './pages/WifiPage';
import BatteryPage from './pages/BatteryPage';
import StoragePage from './pages/StoragePage';
import SystemPage from './pages/SystemPage';
import ThermalPage from './pages/ThermalPage';

const roll = (arr, next) => [...arr.slice(1), next];
const jit = (b, s, d = 1) => Number((b + (Math.random() - 0.5) * s).toFixed(d));

export default function App() {
  const [page, setPage] = useState('home');
  const [hostname, setHostname] = useState('Hamid');
  const [clock, setClock] = useState('06:48');

  const [state, setState] = useState({
    dark: false,
    mobileData: true,
    frontFlash: false,
    backFlash: false,
    airplane: false,
    sim: 1,
    wifiEnabled: true,
    wifiStrength: 3,
    wifiBand: '5G',
    charging: false,
    lowPower: false,
    batPct: 99,
    signalPct: 88,
    signalBars: 4,
    rsrp: -88,
    batVolt: 4.295,
    batCurr: -679,
    batTemp: 42,
    chargeCounterMah: 2818,
    conntrackActive: 180,
    bandSummaryChip: 'LTE-A • B3 + B1',
    demoIdx: 0,
  });

  const [series, setSeries] = useState({
    cellSig: [-90, -89, -88, -87, -89, -88, -86, -88, -87, -88, -89, -88],
    cellSpeed: [38, 42, 46, 51, 44, 49, 55, 48, 52, 45, 49, 48.2],
    usageCellDl: [24, 28, 36, 41, 31, 38, 44, 35, 39, 32, 36, 34.8],
    usageCellUl: [8, 9, 12, 14, 10, 11, 15, 11, 13, 10, 12, 11.4],
    usageWifiDl: [92, 110, 145, 132, 168, 120, 154, 138, 142, 118, 135, 128.4],
    usageWifiUl: [16, 19, 28, 22, 31, 24, 29, 25, 27, 21, 26, 24.6],
    wifiAct: [24, 38, 120, 95, 185, 140, 80, 210, 165, 110, 130, 142],
    wifiSig: [-65, -66, -64, -66, -67, -66, -65, -66, -67, -66, -65, -66],
    wifiSpd: [390, 390, 351, 390, 390, 390, 351, 390, 390, 390, 390, 390],
    batPower: [2.4, 2.7, 3.1, 2.9, 2.8, 3.4, 3.0, 2.85, 2.95, 2.9, 2.88, 2.92],
    batEta: [99, 98, 96, 94, 93, 91, 90, 88, 86, 85, 83, 82],
    batCurr: [-560, -630, -720, -680, -650, -790, -700, -670, -690, -680, -675, -679],
    batVolt: [4.31, 4.308, 4.304, 4.302, 4.3, 4.298, 4.297, 4.296, 4.296, 4.295, 4.295, 4.295],
    batCnt: [2840, 2838, 2835, 2833, 2831, 2828, 2826, 2824, 2822, 2820, 2819, 2818],
    batRate: [0.18, 0.21, 0.25, 0.22, 0.2, 0.28, 0.24, 0.23, 0.25, 0.24, 0.23, 0.24],
    batTemp: [41, 41, 41.5, 41.8, 42, 42, 42.1, 42, 42, 41.9, 42, 42],
    memUsed: [3.74, 3.76, 3.78, 3.8, 3.81, 3.79, 3.83, 3.82, 3.84, 3.81, 3.82, 3.82],
    zram: [1.08, 1.09, 1.1, 1.12, 1.13, 1.12, 1.14, 1.15, 1.14, 1.13, 1.14, 1.14],
    cpuLoad: [28, 31, 45, 38, 29, 54, 48, 36, 33, 41, 35, 34],
    cpuClock: [1401, 1612, 2208, 1843, 1401, 2208, 1843, 1612, 1401, 1843, 1612, 1843],
    thermCpu: [48, 49, 53, 51, 49, 55, 54, 52, 50, 52, 51, 51],
    thermGpu: [45, 46, 49, 48, 47, 50, 49, 48, 47, 48, 48, 48],
    thermSoc: [46, 47, 50, 49, 48, 52, 51, 49, 48, 50, 49, 49],
    thermBat: [41, 41, 41.5, 41.8, 42, 42, 42.1, 42, 42, 41.9, 42, 42],
  });

  useEffect(() => {
    getLuciHostname().then((h) => h && setHostname(h));
  }, []);

  useEffect(() => {
    const tick = async () => {
      const now = new Date();
      setClock(`${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);

      let live = null;
      try {
        const rpc = await callWayneRpc('get_all');
        if (rpc?.hostname) setHostname(rpc.hostname);
        if (isLive()) live = rpc;
      } catch (_) {}

      // #### Explanation: on the device, real readings replace simulated ones ('--' = unreadable).
      const b = live?.battery, sig = live?.cellular?.signal;
      const real = (v, sim) => (live ? v ?? '--' : sim);

      setState((prev) => {
        const nextRsrp = real(sig?.rsrp, prev.airplane ? -120 : jit(-88, 3, 0));
        const nextCurr = real(b?.current_ma, prev.charging ? jit(1850, 90, 0) : jit(-679, 85, 0));
        const nextVolt = real(b?.voltage_mv && b.voltage_mv / 1000, prev.charging ? jit(4.365, 0.01, 3) : jit(4.295, 0.008, 3));
        const nextTemp = real(b?.temp_c, jit(42, 0.6, 1));
        const nextPwr = Number((Math.abs(nextCurr) * nextVolt / 1000).toFixed(2));
        const nextCpu = jit(36, 18, 0);
        const clocks = [1113, 1401, 1612, 1843, 2208];
        const nextClk = clocks[Math.floor(Math.random() * clocks.length)];

        setSeries((s) => ({
          ...s,
          cellSig: roll(s.cellSig, nextRsrp),
          cellSpeed: roll(s.cellSpeed, prev.airplane || !prev.mobileData ? 0 : jit(48, 12, 1)),
          usageCellDl: roll(s.usageCellDl, prev.airplane || !prev.mobileData ? 0 : jit(34.8, 10, 1)),
          usageCellUl: roll(s.usageCellUl, prev.airplane || !prev.mobileData ? 0 : jit(11.4, 4, 1)),
          usageWifiDl: roll(s.usageWifiDl, !prev.wifiEnabled ? 0 : jit(128.4, 34, 1)),
          usageWifiUl: roll(s.usageWifiUl, !prev.wifiEnabled ? 0 : jit(24.6, 8, 1)),
          wifiAct: roll(s.wifiAct, prev.wifiEnabled ? jit(135, 95, 0) : 0),
          wifiSig: roll(s.wifiSig, !prev.wifiEnabled ? -100 : prev.wifiBand === '5G' ? jit(-66, 2, 0) : jit(-58, 2, 0)),
          wifiSpd: roll(s.wifiSpd, !prev.wifiEnabled ? 0 : prev.wifiBand === '5G' ? 390 : 144),
          batPower: roll(s.batPower, nextPwr),
          batCurr: roll(s.batCurr, nextCurr),
          batVolt: roll(s.batVolt, nextVolt),
          batTemp: roll(s.batTemp, nextTemp),
          cpuLoad: roll(s.cpuLoad, nextCpu),
          cpuClock: roll(s.cpuClock, nextClk),
          memUsed: roll(s.memUsed, jit(3.82, 0.08, 2)),
          zram: roll(s.zram, jit(1.14, 0.04, 2)),
          thermCpu: roll(s.thermCpu, jit(51, 4, 0)),
          thermGpu: roll(s.thermGpu, jit(48, 3, 0)),
          thermSoc: roll(s.thermSoc, jit(49, 3, 0)),
          thermBat: roll(s.thermBat, nextTemp),
        }));

        const device = live ? {
          batPct: b?.capacity ?? '--', chargeCounterMah: b?.charge_counter_mah ?? '--', charging: b?.status === 'Charging',
          signalPct: sig?.pct ?? 0, signalBars: Math.ceil((sig?.pct ?? 0) / 25), conntrackActive: live.traffic?.conntrack_active ?? '--',
        } : {};
        return { ...prev, ...device, rsrp: nextRsrp, batCurr: nextCurr, batVolt: nextVolt, batTemp: nextTemp };
      });
    };

    let busy = false;
    const id = setInterval(async () => {
      if (busy) return;
      busy = true;
      try { await tick(); } finally { busy = false; }
    }, isLive() ? 5000 : 1400);
    return () => clearInterval(id);
  }, []);

  const toggleQuickAction = async (id) => {
    setState((s) => {
      if (id === 'data' && !s.airplane) return { ...s, mobileData: !s.mobileData };
      if (id === 'frontFlash') { callWayneRpc('set_flash', { target: 'front', state: !s.frontFlash }); return { ...s, frontFlash: !s.frontFlash }; }
      if (id === 'backFlash') { callWayneRpc('set_flash', { target: 'back', state: !s.backFlash }); return { ...s, backFlash: !s.backFlash }; }
      if (id === 'airplane') { const air = !s.airplane; return { ...s, airplane: air, wifiEnabled: !air, signalBars: air ? 0 : 4 }; }
      if (id === 'sim') { const nextSim = s.sim === 1 ? 2 : 1; callWayneRpc('switch_sim', { sim: nextSim }); return { ...s, sim: nextSim }; }
      return s;
    });
  };

  const cycleTier = () => {
    const presets = [
      { batPct: 99, signalPct: 88, signalBars: 4, wifiStrength: 3, lowPower: false },
      { batPct: 65, signalPct: 62, signalBars: 3, wifiStrength: 3, lowPower: false },
      { batPct: 28, signalPct: 28, signalBars: 2, wifiStrength: 2, lowPower: true },
      { batPct: 12, signalPct: 14, signalBars: 1, wifiStrength: 1, lowPower: false },
    ];
    setState((s) => {
      const idx = (s.demoIdx + 1) % presets.length;
      return { ...s, ...presets[idx], demoIdx: idx };
    });
  };

  return (
    <div
      data-theme={state.dark ? 'dark' : 'light'}
      className="min-h-screen font-sans bg-cream dark:bg-obsidian text-[#1c1e22] dark:text-[#f4f5f7] transition-colors duration-300 overflow-x-hidden antialiased"
      style={{ '--duo-track': state.dark ? 'rgba(255,255,255,0.2)' : 'rgba(28,30,34,0.16)', '--duo-fg': state.dark ? '#f3f4f6' : '#2b2e34', '--glass-stroke': state.dark ? 'rgba(255,255,255,0.08)' : 'rgba(24,28,34,0.08)' }}
    >
      <div className="flex min-h-screen w-full max-w-[1440px] mx-auto pt-3 md:pt-[18px] pb-8 pl-3 md:pl-6 pr-[76px] md:pr-[110px]">
        <main className="flex-1 min-w-0 flex flex-col gap-5">
          {/* Top Bar + Dedicated "%hostname%'s Modem" Navbar Section */}
          <header className="flex items-center justify-between gap-3 px-1 py-1.5 flex-wrap">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="w-10 h-10 rounded-full bg-brandGreen grid place-items-center shrink-0 shadow-[0_8px_18px_rgba(22,184,100,0.32)]">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.2" strokeLinecap="round">
                  <circle cx="9" cy="10" r="1" fill="#111" /><circle cx="15" cy="10" r="1" fill="#111" /><path d="M8.5 14.5c1.2 1.5 5.8 1.5 7 0" />
                </svg>
              </div>
              <span className="text-2xl font-extrabold tracking-tight">devhamid</span>
              <ModemNavbarSection hostname={hostname} activePage={page} onNavigate={setPage} />
            </div>

            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/90 dark:border-white/15 bg-white/75 dark:bg-[#181b22]/70 backdrop-blur-xl text-[13px] font-semibold shadow-sm">
                🔥 Up 4d 12h
              </span>
              <button
                onClick={() => setState((s) => ({ ...s, dark: !s.dark }))}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-white/90 dark:border-white/15 bg-white/75 dark:bg-[#181b22]/70 backdrop-blur-xl text-[13px] font-semibold shadow-sm active:scale-95 transition"
              >
                {state.dark ? '☀️ Light' : '🌙 Dark'}
              </button>
            </div>
          </header>

          {page === 'home' && <HomePage state={state} onNavigate={setPage} onToggleQuickAction={toggleQuickAction} onCycleTier={cycleTier} onToggleLowPower={() => setState((s) => ({ ...s, lowPower: !s.lowPower }))} />}
          {page === 'usage' && <UsagePage state={state} series={series} />}
          {page === 'cellular' && <CellularPage state={state} series={series} onToggleSim={() => toggleQuickAction('sim')} onBandsApplied={(chip) => setState((s) => ({ ...s, bandSummaryChip: chip }))} />}
          {page === 'wifi' && <WifiPage state={state} series={series} onSwitchBand={() => setState((s) => ({ ...s, wifiBand: s.wifiBand === '5G' ? '2.4G' : '5G' }))} onToggleWifi={() => setState((s) => (!s.airplane ? { ...s, wifiEnabled: !s.wifiEnabled } : s))} />}
          {page === 'battery' && <BatteryPage state={state} series={series} onToggleCharge={() => setState((s) => ({ ...s, charging: !s.charging, batCurr: !s.charging ? 1850 : -679, batVolt: !s.charging ? 4.365 : 4.295 }))} />}
          {page === 'storage' && <StoragePage series={series} />}
          {page === 'system' && <SystemPage series={series} />}
          {page === 'thermal' && <ThermalPage series={series} />}
        </main>
      </div>

      <DuoRail clock={clock} state={state} activePage={page} onNavigate={setPage} hostname={hostname} />
    </div>
  );
}