import React from 'react';
import { AlertCircle, CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react';

export function StatusText({ status, isDemo }: { status: string; isDemo?: boolean }) {
  const s = (status || '').toLowerCase();
  let toneClass = 'text-slate-600';
  let Icon = Clock;

  if (
    ['approved', 'active', 'connected', 'healthy', 'completed', 'paid', 'published', 'verified', 'excellent opportunity', 'on track'].some(
      (k) => s.includes(k)
    )
  ) {
    toneClass = 'text-[#176B68]';
    Icon = CheckCircle2;
  } else if (
    ['rejected', 'expired', 'blocked', 'disconnected', 'cancelled', 'urgent', 'out of stock', 'high risk', 'not recommended', 'escalated'].some(
      (k) => s.includes(k)
    )
  ) {
    toneClass = 'text-rose-700';
    Icon = XCircle;
  } else if (
    ['pending', 'under review', 'low stock', 'overdue', 'warning', 'watch', 'reorder', 'open', 'at risk'].some((k) => s.includes(k))
  ) {
    toneClass = 'text-amber-700';
    Icon = AlertCircle;
  } else if (['high potential', 'in progress', 'researching', 'scheduled'].some((k) => s.includes(k))) {
    toneClass = 'text-[#14263D]';
    Icon = ShieldAlert;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${toneClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{status}</span>
      {isDemo && (
        <span className="ml-1 text-[11px] font-mono text-amber-800 bg-[#F5F1E8] px-1.5 py-0.5 rounded border border-[#C6A66B]/40">
          DEMO DATA
        </span>
      )}
    </span>
  );
}
