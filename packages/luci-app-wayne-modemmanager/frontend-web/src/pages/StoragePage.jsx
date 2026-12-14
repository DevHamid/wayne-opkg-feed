// #### Explanation: storage and RAM. PLACEHOLDER values.
import React from 'react';
import AreaChart from '../components/AreaChart';

const PARTITIONS = [
  { mount: '/', ro: true, dev: '/dev/block/dm-0', fs: 'ext4', used: '1.33 GB / 1.33 GB', pct: 100, color: 'bg-brandGreen' },
  { mount: '/data', ro: false, dev: '/dev/block/sda19', fs: 'f2fs', used: '29.4 GB / 51.2 GB', pct: 57, color: 'bg-brandBlue' },
  { mount: '/system_ext', ro: true, dev: '/dev/block/dm-3', fs: 'ext4', used: '1.41 GB / 1.41 GB', pct: 100, color: 'bg-brandGreen' },
  { mount: '/product', ro: true, dev: '/dev/block/dm-2', fs: 'ext4', used: '2.10 GB / 2.10 GB', pct: 100, color: 'bg-brandGreen' },
  { mount: '/vendor', ro: true, dev: '/dev/block/dm-1', fs: 'erofs', used: '663 MB / 663 MB', pct: 100, color: 'bg-brandGreen' },
  { mount: '/dev/logfs', ro: true, dev: '/dev/block/bootdevice/by-name/logfs', fs: 'vfat', used: '168 KB / 5.21 MB', pct: 4, color: 'bg-brandGreen' },
];

export default function StoragePage({ series }) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div><h2 className="text-[1.35rem] font-extrabold tracking-tight">Storage, RAM &amp; Partitions</h2><p className="text-[13px] text-[#686d76] dark:text-gray-400 font-medium mt-0.5">64 GB eMMC 5.1 (f2fs) • 6 GB LPDDR4X + ZRAM (`wayne`)</p></div>
        <span className="chip !bg-brandBlue/15 !text-brandBlue">Block Size: 4 kB</span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">💾 Internal Storage (`eMMC 5.1`)</span><span className="chip !bg-brandGreen/15 !text-brandGreen">41.2 / 64 GB Used</span></div>
          <div className="w-full h-4 rounded-full bg-black/[0.06] overflow-hidden flex my-2"><div className="h-full bg-brandGreen" style={{ width: '46%' }} /><div className="h-full bg-brandBlue" style={{ width: '18%' }} /></div>
          <div className="flex flex-col gap-2.5 mt-3">
            <div className="kv-row"><span>Apps &amp; Data (`/data`)</span><span className="font-extrabold">29.4 GB (f2fs)</span></div>
            <div className="kv-row"><span>System &amp; Firmware</span><span className="font-extrabold">11.8 GB</span></div>
            <div className="kv-row"><span>Free Available</span><span className="font-extrabold text-brandGreen">22.8 GB</span></div>
          </div>
        </div>
        <div className="glass-card">
          <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🧠 Memory &amp; ZRAM</span><span className="chip !bg-brandAmber/15 !text-amber-700">{series.memUsed.at(-1)} / 5.74 GB</span></div>
          <div className="w-full h-4 rounded-full bg-black/[0.06] overflow-hidden flex my-2"><div className="h-full bg-brandPurple" style={{ width: '54%' }} /><div className="h-full bg-brandAmber" style={{ width: '13%' }} /></div>
          <div className="flex flex-col gap-2.5 mt-3">
            <div className="kv-row"><span>Physical RAM (LPDDR4X)</span><span className="font-extrabold">1.92 GB free</span></div>
            <div className="kv-row"><span>Cache &amp; Buffers</span><span className="font-extrabold">767 MB</span></div>
            <div className="kv-row"><span>ZRAM Swap (`zstd`)</span><span className="font-extrabold">{series.zram.at(-1)} / 3.00 GB</span></div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">Memory Used (GB)</span><span className="text-[17px] font-black text-brandPurple">{series.memUsed.at(-1)} GB</span></div><AreaChart data={series.memUsed} min={0} max={5.74} color="#8b5cf6" /></div>
        <div className="glass-card flex flex-col gap-2.5"><div className="flex justify-between"><span className="text-sm font-bold text-[#686d76]">ZRAM Swap Activity (GB)</span><span className="text-[17px] font-black text-brandAmber">{series.zram.at(-1)} GB</span></div><AreaChart data={series.zram} min={0} max={3.0} color="#f59e0b" /></div>
      </div>

      <div className="glass-card">
        <div className="flex items-center justify-between mb-3"><span className="text-[15px] font-extrabold">🗂️ Mounted Disk Partitions</span><span className="chip">6 Active Mounts</span></div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {PARTITIONS.map((p) => (
            <div key={p.mount} className="partition-item">
              <div className="flex justify-between font-extrabold text-sm"><span>{p.mount}</span><span className={`chip ${!p.ro ? '!bg-brandGreen/15 !text-brandGreen' : ''}`}>{p.ro ? 'Read-Only' : 'Read-Write'}</span></div>
              <div className="w-full h-2.5 rounded-full bg-black/5 overflow-hidden"><div className={`h-full ${p.color}`} style={{ width: `${p.pct}%` }} /></div>
              <div className="flex flex-wrap gap-2.5 text-xs font-semibold text-[#686d76]"><span>{p.dev}</span><span>{p.fs}</span><span>{p.used}</span></div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}