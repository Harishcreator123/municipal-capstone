import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { useLanguage, type TranslationKey } from '../context/LanguageContext';
import type { PriorityBand } from '../types/api';

/* Harmonious Calm Multi-Color Status Pills (WCAG AA+ contrast >= 4.5:1) */
const STATUS_STYLE_CLASSES: Record<string, string> = {
  SUBMITTED: 'bg-[#EBF4FA] text-[#1D4E89] border-[#C8DFEE]',
  UNDER_REVIEW: 'bg-[#EFF1F9] text-[#3F4E87] border-[#CED5EB]',
  ASSIGNED: 'bg-[#EBF4FA] text-[#1D4E89] border-[#C8DFEE]',
  ACCEPTED: 'bg-[#E9F5F5] text-[#0F6B6E] border-[#C1E0E0]',
  IN_PROGRESS: 'bg-[#EFF1F9] text-[#3F4E87] border-[#CED5EB]',
  BLOCKED: 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]',
  PENDING_VERIFICATION: 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE]',
  RETURNED_FOR_REWORK: 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]',
  VERIFIED: 'bg-[#E9F5F5] text-[#0F6B6E] border-[#C1E0E0]',
  AWAITING_CITIZEN_CONFIRMATION:
    'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE] ring-1 ring-[#EAD6AE]/60',
  CLOSED: 'bg-[#EDF6F1] text-[#2D6A4F] border-[#C6E0D1]',
  REOPENED: 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]',
  CANCELLED: 'bg-[#F2F6F7] text-slate-600 border-[#DCE6E9]',
  DUPLICATE_LINKED: 'bg-[#F4EFF9] text-[#5E477A] border-[#DACCE8]',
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
  const classes = STATUS_STYLE_CLASSES[status] || 'bg-[#F2F6F7] text-slate-700 border-[#DCE6E9]';
  const key = STATUS_KEYS[status];
  const label = key ? t(key) : status.replace(/_/g, ' ');
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${classes}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-75" />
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
    ? 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]'
    : isMedium
      ? 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE]'
      : 'bg-[#EDF6F1] text-[#2D6A4F] border-[#C6E0D1]';

  const key = PRIORITY_KEYS[normalized];
  const displayLabel = key ? t(key) : normalized;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold tracking-wide tabular-nums ${classes}`}
    >
      {isUrgent && <AlertTriangle className="h-3 w-3" />}
      <span>{displayLabel}</span>
      {typeof score === 'number' && (
        <span className="ml-0.5 font-mono text-[11px] opacity-85">({score.toFixed(0)})</span>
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
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2D6A4F]">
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
      <span className="inline-flex items-center gap-1 rounded-lg border border-[#E8C9C4] bg-[#FBF0EE] px-2.5 py-0.5 text-xs font-semibold text-[#9A3D3D] tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5" />
        {t('slaOverduePrefix')} {formatted}
      </span>
    );
  }

  const isSoon = diffMs < 6 * 3600 * 1000;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
        isSoon
          ? 'border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12]'
          : 'border-[#DCE6E9] bg-[#F2F6F7] text-slate-700'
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
