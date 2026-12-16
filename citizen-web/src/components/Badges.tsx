import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { useLanguage, type TranslationKey } from '../context/LanguageContext';
import type { PriorityBand } from '../types/api';

const STATUS_STYLE_CLASSES: Record<string, string> = {
  SUBMITTED: 'bg-sky-50 text-sky-700 border-sky-200',
  UNDER_REVIEW: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  ASSIGNED: 'bg-blue-50 text-blue-700 border-blue-200',
  ACCEPTED: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  IN_PROGRESS: 'bg-violet-50 text-violet-700 border-violet-200',
  BLOCKED: 'bg-rose-50 text-rose-700 border-rose-200',
  PENDING_VERIFICATION: 'bg-amber-50 text-amber-800 border-amber-200',
  RETURNED_FOR_REWORK: 'bg-orange-50 text-orange-800 border-orange-200',
  VERIFIED: 'bg-teal-50 text-teal-800 border-teal-200',
  AWAITING_CITIZEN_CONFIRMATION:
    'bg-emerald-50 text-emerald-800 border-emerald-300 ring-1 ring-emerald-200',
  CLOSED: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  REOPENED: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-300',
  DUPLICATE_LINKED: 'bg-slate-100 text-slate-700 border-slate-300',
};

const STATUS_KEYS: Record<string, TranslationKey> = {
  SUBMITTED: 'status_SUBMITTED',
  UNDER_REVIEW: 'status_UNDER_REVIEW',
  ASSIGNED: 'status_ASSIGNED',
  ACCEPTED: 'status_ACCEPTED',
  IN_PROGRESS: 'status_IN_PROGRESS',
  BLOCKED: 'status_BLOCKED',
  PENDING_VERIFICATION: 'status_PENDING_VERIFICATION',
  RETURNED_FOR_REWORK: 'status_RETURNED_FOR_REWORK',
  VERIFIED: 'status_VERIFIED',
  AWAITING_CITIZEN_CONFIRMATION: 'status_AWAITING_CITIZEN_CONFIRMATION',
  CLOSED: 'status_CLOSED',
  REOPENED: 'status_REOPENED',
  CANCELLED: 'status_CANCELLED',
  DUPLICATE_LINKED: 'status_DUPLICATE_LINKED',
};

const PRIORITY_KEYS: Record<string, TranslationKey> = {
  URGENT: 'priority_URGENT',
  CRITICAL: 'priority_CRITICAL',
  HIGH: 'priority_HIGH',
  MEDIUM: 'priority_MEDIUM',
  LOW: 'priority_LOW',
};

export function StatusBadge({ status }: { status: string }) {
  const { t } = useLanguage();
  const classes = STATUS_STYLE_CLASSES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  const key = STATUS_KEYS[status];
  const label = key ? t(key) : status.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${classes}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
      {label}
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
  const { t } = useLanguage();
  const normalized = (band || 'MEDIUM').toUpperCase();
  const isUrgent = normalized === 'URGENT' || normalized === 'CRITICAL' || isEmergency;
  const isMedium = normalized === 'MEDIUM' || normalized === 'HIGH';

  const classes = isUrgent
    ? 'bg-red-600 text-white border-red-700 shadow-sm'
    : isMedium
      ? 'bg-amber-100 text-amber-900 border-amber-300'
      : 'bg-slate-100 text-slate-700 border-slate-300';

  const key = PRIORITY_KEYS[normalized];
  const displayLabel = key ? t(key) : normalized;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold tracking-wide ${classes}`}
    >
      {isUrgent && <AlertTriangle className="h-3 w-3" />}
      <span>{displayLabel}</span>
      {typeof score === 'number' && (
        <span className="ml-0.5 font-mono text-[11px] opacity-90">({score.toFixed(0)})</span>
      )}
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
  const { t, isTamil } = useLanguage();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  if (status === 'CLOSED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
        <CheckCircle2 className="h-3.5 w-3.5" />
        {t('slaResolvedClosed')}
      </span>
    );
  }
  if (status === 'CANCELLED' || status === 'DUPLICATE_LINKED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
        <Clock className="h-3.5 w-3.5" />
        {t('slaStopped')}
      </span>
    );
  }
  if (!deadlineAt) {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
        <Clock className="h-3.5 w-3.5" />
        {t('slaNone')}
      </span>
    );
  }

  const diffMs = new Date(deadlineAt).getTime() - nowMs;
  const absMinutes = Math.floor(Math.abs(diffMs) / 60000);
  const days = Math.floor(absMinutes / (60 * 24));
  const hours = Math.floor((absMinutes % (60 * 24)) / 60);
  const mins = absMinutes % 60;

  const formatted =
    days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;

  if (diffMs < 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-200 tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5" />
        {t('slaOverduePrefix')} {formatted}
      </span>
    );
  }

  const isSoon = diffMs < 6 * 3600 * 1000;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
        isSoon
          ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
          : 'bg-slate-100 text-slate-700'
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      {t('slaLeftPrefix')} {formatted}
      {!isTamil && ' left'}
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
