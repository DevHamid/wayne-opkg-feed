// #### Explanation: right-side navigation and modem menu. Every number comes from
// the live snapshot; a missing reading leaves its indicator empty instead of
// falling back to a demo value.
import React, { useState } from 'react';
import DuoStatusIcon from './DuoStatusIcon';

export const NAV_ITEMS = [
  { id: 'home', label: 'Home', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z' },
  { id: 'usage', label: 'Status', icon: 'M3 3v18h18M7 15l4-4 4 3 5-6' },
  { id: 'cellular', label: 'Cellular', icon: 'M2 20h.01M7 20v-4M12 20v-8M17 20V8M22 20V4' },
  { id: 'wifi', label: 'Wi-Fi', icon: 'M5 12.55a11 11 0 0 1 14.08 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01' },
  // MynaUI chat-messages, the same glyph the SMS manager uses for its inbox.
  // It is a LuCI page, not a React tab, so the item carries an href.
  { id: 'messages', label: 'Messages', href: 'admin/modem/luci-app-sms-manager', icon: 'M5 12a5 5 0 0 1 7 7m-7-7a5 5 0 0 0-2 4a5 5 0 0 0 .224 1.483c.272.88.076 1.86-.099 2.784a.468.468 0 0 0 .592.539c.848-.232 1.691-.43 2.557-.112A5 5 0 0 0 8 21a4.99 4.99 0 0 0 4-2m-7-7c0-4.685 2.875-9 8-9a8 8 0 0 1 7.532 10.7c-.476 1.326.037 3.102.337 4.568a.451.451 0 0 1-.584.526c-1.312-.41-2.852-.986-4.085-.466c-1.334.562-2.736.672-4.2.672' },
  { id: 'battery', label: 'Battery', icon: 'M2 7h17v10H2zM22 11v2' },
  { id: 'storage', label: 'Storage', icon: 'M12 2a9 3 0 1 0 0 6 9 3 0 1 0 0-6zM3 5v14c0 1.66 4.03 3 9 3s9-1.34 9-3V5' },
  { id: 'system', label: 'System', icon: 'M4 4h16v16H4zM9 9h6v6H9z' },
  { id: 'thermal', label: 'Thermal', icon: 'M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z' },
];

// #### Explanation: LuCI may be mounted below a prefix; ask its own URL helper
// first and fall back to the stock /cgi-bin/luci path only when it is absent.
export function luciUrl(path) {
  try {
    if (typeof window !== 'undefined' && window.L && typeof window.L.url === 'function') {
      return window.L.url(path);
    }
  } catch (_) {
    // fall through to the stock path
  }
  return `/cgi-bin/luci/${path}`;
}

// #### Explanation: the theme owns the navigation, so we drive its own controls
// instead of drawing a second drawer. shadcn splits the two cases: below 768px
// #sidebar-hamburger opens #sidebar[data-drawer-open]; on desktop
// #sidebar-toggle-btn flips #sidebar[data-collapsed]. Clicking the theme's own
// button keeps its aria state, Escape handling and overlay working.
export function openLuciNavigation() {
  const narrow = window.matchMedia('(max-width: 767.98px)').matches;
  const hamburger = document.getElementById('sidebar-hamburger');
  const toggle = document.getElementById('sidebar-toggle-btn');
  const target = narrow ? hamburger || toggle : toggle || hamburger;
  if (target) {
    target.click();
    return true;
  }
  const sidebar = document.getElementById('sidebar');
  if (sidebar) {
    sidebar.setAttribute('data-drawer-open', 'true');
    document.getElementById('sidebar-overlay')?.classList.add('active');
    return true;
  }
  return false;
}

export function ModemNavbarSection({ hostname, activePage, onNavigate }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-white/90 dark:border-white/15 bg-white/75 dark:bg-[#181b22]/75 backdrop-blur-xl text-xs font-extrabold shadow-sm hover:scale-[1.02] active:scale-95 transition"
      >
        <span className="w-2 h-2 rounded-full bg-brandGreen" />
        <span>{hostname}&apos;s Modem</span>
        <span className="opacity-60">{open ? '▴' : '▾'}</span>
      </button>

      {open && (
        <div className="absolute left-0 mt-2 w-56 p-2 rounded-[22px] border border-white/90 dark:border-white/15 bg-white/90 dark:bg-[#16191f]/95 backdrop-blur-2xl shadow-xl z-50">
          <div className="px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#686d76] dark:text-gray-400">
            {hostname}&apos;s Modem
          </div>
          <div className="flex flex-col gap-0.5 mt-1">
            {NAV_ITEMS.map((item) => {
              const active = activePage === item.id;
              const className = `flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-left transition ${
                active
                  ? 'bg-brandGreen text-white shadow'
                  : 'text-[#1c1e22] dark:text-gray-200 hover:bg-black/5 dark:hover:bg-white/10'
              }`;
              const body = (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d={item.icon} />
                  </svg>
                  <span>{item.label}</span>
                </>
              );
              return item.href ? (
                <a key={item.id} href={luciUrl(item.href)} onClick={() => setOpen(false)} className={className}>
                  {body}
                </a>
              ) : (
                <button
                  key={item.id}
                  onClick={() => {
                    onNavigate(item.id);
                    setOpen(false);
                  }}
                  className={className}
                >
                  {body}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function DuoRail({ clock, v, dark = false, activePage, onNavigate, hostname }) {
  const batPct = v?.bat?.pct ?? null;
  // #### Explanation: the rail's top dot used to be a fixed near-black circle
  // with a grey ring, which read as a phone camera punch-hole. It now reports
  // the modem link: green registered/connected, amber otherwise, grey with the
  // radios off (airplane) or no reading yet.
  const airplane = v?.airplane?.requested === true;
  const cellState = typeof v?.cell?.state === 'string' ? v.cell.state : '';
  const linkTone = airplane
    ? 'bg-[#9aa0a6] ring-[#9aa0a6]/25'
    : /connect|regist|search/i.test(cellState)
      ? 'bg-brandGreen ring-brandGreen/25'
      : cellState
        ? 'bg-brandAmber ring-brandAmber/25'
        : 'bg-[#9aa0a6] ring-[#9aa0a6]/25';
  const linkTitle = airplane ? 'Airplane mode: radios off' : `Modem: ${cellState || 'no reading yet'}`;
  return (
    <aside
      className="fixed top-2.5 right-2 bottom-2.5 w-[60px] md:top-4 md:right-4 md:bottom-4 md:w-[82px] z-50 flex flex-col items-center justify-between py-2.5 px-1 md:py-3 md:px-2 rounded-[28px] md:rounded-[36px] bg-white/70 dark:bg-[#16191f]/75 border border-white/95 dark:border-white/15 backdrop-blur-2xl shadow-[0_18px_40px_-12px_rgba(25,28,22,0.16)]"
      aria-label={`${hostname}'s Modem Persistent Navigation`}
    >
      <div className="flex flex-col items-center gap-1 w-full">
        <div className={`w-3.5 h-3.5 rounded-full ring-2 ${linkTone}`} title={linkTitle} aria-label={linkTitle} role="img" />
        <div className="text-[15px] font-extrabold tracking-tight tabular-nums text-[var(--duo-fg)]">{clock}</div>
        <button
          onClick={() => onNavigate('usage')}
          title={`Wi-Fi ${airplane ? 'off (airplane)' : v?.wifi?.enabled === true ? 'on' : 'off'} · Open Status & Data Usage`}
          className="p-0.5 rounded-full hover:scale-105 active:scale-95 transition"
        >
          <DuoStatusIcon
            batPct={batPct}
            signalPct={v?.signal?.pct ?? null}
            signalBars={v?.signal?.bars ?? null}
            wifiOn={v?.wifi?.enabled === true}
            wifiStrength={v?.wifi?.strength ?? 0}
            airplane={v?.airplane?.requested === true}
            dark={dark}
            className="w-[50px] h-[52px] md:w-[62px] md:h-[65px]"
          />
        </button>
        {/* #### Explanation: the battery percentage lives inside the ring
            (DuoStatusIcon), so a pill under the icon printed the same number
            twice; the icon carries it at 1:1.04, the box the reference glyph
            needs for its dot row. */}
      </div>

      <nav className="flex flex-col items-center gap-1 w-full py-1.5 px-1 rounded-[26px] bg-black/[0.055] dark:bg-white/[0.07] border border-black/[0.06] dark:border-white/[0.08] overflow-y-auto no-scrollbar">
        {/* #### Explanation: the hostname used to repeat here AND in the bottom
            brand pill (same string, uppercased twice). The header already names
            the device, so the rail keeps only the brand. */}
        {NAV_ITEMS.map((item) => {
          const active = activePage === item.id;
          const className = `w-11 md:w-[54px] py-1.5 px-1 rounded-[18px] flex flex-col items-center gap-0.5 transition ${
            active
              ? 'bg-brandGreen text-white shadow-[0_8px_18px_rgba(22,184,100,0.35)] scale-[1.03]'
              : 'text-[#686d76] dark:text-gray-400 hover:bg-black/10 dark:hover:bg-white/10'
          }`;
          const body = (
            <>
              <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d={item.icon} />
              </svg>
              <span className="text-[8.5px] md:text-[9.5px] font-bold">{item.label}</span>
            </>
          );
          return item.href ? (
            <a key={item.id} href={luciUrl(item.href)} className={className}>{body}</a>
          ) : (
            <button key={item.id} onClick={() => onNavigate(item.id)} className={className}>
              {body}
            </button>
          );
        })}
        <button
          type="button"
          onClick={openLuciNavigation}
          title="Open LuCI navigation"
          aria-label="Open LuCI navigation"
          className="w-11 md:w-[54px] mt-1 py-1.5 px-1 rounded-[18px] flex flex-col items-center gap-0.5 text-[#686d76] dark:text-gray-400 border border-dashed border-black/15 dark:border-white/15 hover:bg-black/10 dark:hover:bg-white/10 transition"
        >
          {/* three bars, the same glyph the theme uses for its own toggle */}
          <svg className="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
          <span className="text-[8.5px] md:text-[9.5px] font-bold">Menu</span>
        </button>
      </nav>

      <div className="mt-1 px-2.5 py-1 rounded-full text-[9.5px] font-extrabold uppercase tracking-wider text-[#686d76] dark:text-gray-400 bg-black/[0.055] dark:bg-white/[0.07]">
        wayne
      </div>
    </aside>
  );
}
