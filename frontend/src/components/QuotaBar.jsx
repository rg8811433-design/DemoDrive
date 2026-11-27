import React from 'react';
import { formatBytes } from '../utils/formatters';
import { HardDrive, AlertTriangle, CheckCircle, Database } from 'lucide-react';

export default function QuotaBar({ usedBytes = 0, quotaLimitBytes = 10485760 }) {
  const percentage = Math.min(100, Math.max(0, (usedBytes / quotaLimitBytes) * 100));
  const remainingBytes = Math.max(0, quotaLimitBytes - usedBytes);

  let barColor = 'bg-emerald-500';
  let badgeColor = 'text-emerald-400 bg-emerald-950/60 border-emerald-800';

  if (percentage >= 90) {
    barColor = 'bg-rose-500';
    badgeColor = 'text-rose-400 bg-rose-950/60 border-rose-800';
  } else if (percentage >= 70) {
    barColor = 'bg-amber-500';
    badgeColor = 'text-amber-400 bg-amber-950/60 border-amber-800';
  }

  return (
    <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-6 shadow-xl backdrop-blur-sm">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-500/10 border border-indigo-500/20 rounded-xl text-indigo-400">
            <HardDrive className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Storage Quota Governance</h2>
            <p className="text-xs text-slate-400">Strict 10 MB per-user limit tracked in exact integer bytes</p>
          </div>
        </div>

        <div className={`px-3 py-1 rounded-full text-xs font-semibold border flex items-center gap-1.5 ${badgeColor}`}>
          {percentage >= 90 ? (
            <AlertTriangle className="w-3.5 h-3.5" />
          ) : (
            <CheckCircle className="w-3.5 h-3.5" />
          )}
          <span>{percentage.toFixed(1)}% Used</span>
        </div>
      </div>

      {/* Progress Bar Container */}
      <div className="w-full bg-slate-900 rounded-full h-3.5 overflow-hidden border border-slate-700/60 p-0.5 mb-4">
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out ${barColor}`}
          style={{ width: `${percentage}%` }}
        />
      </div>

      {/* Breakdown Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 text-xs">
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3">
          <span className="text-slate-400 block mb-1">Used Storage</span>
          <span className="text-sm font-semibold text-white">{formatBytes(usedBytes)}</span>
          <span className="text-[11px] text-slate-500 block">({usedBytes.toLocaleString()} bytes)</span>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3">
          <span className="text-slate-400 block mb-1">Remaining Space</span>
          <span className="text-sm font-semibold text-emerald-400">{formatBytes(remainingBytes)}</span>
          <span className="text-[11px] text-slate-500 block">({remainingBytes.toLocaleString()} bytes)</span>
        </div>

        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3">
          <span className="text-slate-400 block mb-1">Total Account Cap</span>
          <span className="text-sm font-semibold text-indigo-400">{formatBytes(quotaLimitBytes)}</span>
          <span className="text-[11px] text-slate-500 block">({quotaLimitBytes.toLocaleString()} bytes)</span>
        </div>
      </div>
    </div>
  );
}
