import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Globe, PhoneCall } from 'lucide-react';
import type { PriorityBand } from '../types/api';

const STATUS_STYLES: Record<string, { label: string; classes: string }> = {
  SUBMITTED: { label: 'Submitted', classes: 'bg-sky-50 text-sky-700 border-sky-200' },
  UNDER_REVIEW: { label: 'Under Review', classes: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  ASSIGNED: { label: 'Assigned', classes: 'bg-blue-50 text-blue-700 border-blue-200' },
  ACCEPTED: { label: 'Accepted', classes: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
  IN_PROGRESS: { label: 'In Progress', classes: 'bg-violet-50 text-violet-700 border-violet-200' },
  BLOCKED: { label: 'Blocked', classes: 'bg-rose-50 text-rose-700 border-rose-200' },
  PENDING_VERIFICATION: {
    label: 'Pending Verification',
    classes: 'bg-amber-50 text-amber-900 border-amber-300 ring-1 ring-amber-200',
  },
  RETURNED_FOR_REWORK: {
    label: 'Returned for Rework',
    classes: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  VERIFIED: { label: 'Verified', classes: 'bg-teal-50 text-teal-800 border-teal-200' },
  AWAITING_CITIZEN_CONFIRMATION: {
    label: 'Awaiting Citizen',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  CLOSED: { label: 'Closed', classes: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  REOPENED: { label: 'Reopened', classes: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200' },
  CANCELLED: { label: 'Cancelled', classes: 'bg-slate-100 text-slate-600 border-slate-300' },
  DUPLICATE_LINKED: {
    label: 'Duplicate Linked',
    classes: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  PENDING: { label: 'Pending Review', classes: 'bg-amber-50 text-amber-900 border-amber-300' },
};

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_STYLES[status] || {
    label: status.replace(/_/g, ' '),
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.classes}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {cfg.label}
    </span>
  );
}

export function PriorityBadge({
  band,
  score,
  isEmergency,
}: {
  band: PriorityBand | string;
  score?: number;
  isEmergency?: boolean;
}) {
  const normalized = (band || 'MEDIUM').toUpperCase();
  const isUrgent = normalized === 'URGENT' || normalized === 'CRITICAL' || isEmergency;
  const isMedium = normalized === 'MEDIUM' || normalized === 'HIGH';

  const classes = isUrgent
    ? 'bg-red-600 text-white border-red-700 shadow-sm'
    : isMedium
      ? 'bg-amber-100 text-amber-900 border-amber-300'
      : 'bg-emerald-50 text-emerald-800 border-emerald-200';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide ${classes}`}
    >
      {isUrgent && <AlertTriangle className="h-3 w-3" />}
      <span>{normalized}</span>
      {typeof score === 'number' && (
        <span className="font-mono text-[10px] opacity-90">({score.toFixed(0)})</span>
      )}
    </span>
  );
}

export function ChannelBadge({ channel }: { channel: 'WEB' | 'VOICE_BOT' | string }) {
  if (channel === 'VOICE_BOT') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-[11px] font-bold text-purple-700 ring-1 ring-purple-200">
        <PhoneCall className="h-3 w-3" />
        VOICE_BOT
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
      <Globe className="h-3 w-3" />
      WEB
    </span>
  );
}

export function SlaCountdown({
  deadlineAt,
  status,
}: {
  deadlineAt: string | null | undefined;
  status: string;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  if (status === 'CLOSED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Closed
      </span>
    );
  }
  if (status === 'CANCELLED' || status === 'DUPLICATE_LINKED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
        <Clock className="h-3.5 w-3.5" />
        Stopped
      </span>
    );
  }
  if (!deadlineAt) {
    return <span className="text-xs text-slate-400">No deadline</span>;
  }

  const diffMs = new Date(deadlineAt).getTime() - nowMs;
  const absMins = Math.floor(Math.abs(diffMs) / 60000);
  const d = Math.floor(absMins / (60 * 24));
  const h = Math.floor((absMins % (60 * 24)) / 60);
  const m = absMins % 60;
  const label = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;

  if (diffMs < 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700 ring-1 ring-red-200 tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5" />
        -{label} OVERDUE
      </span>
    );
  }

  const tight = diffMs < 6 * 3600 * 1000;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
        tight ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200' : 'bg-slate-100 text-slate-700'
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      {label} left
    </span>
  );
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}
