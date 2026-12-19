import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import type { PriorityBand } from '../types/api';

/* Harmonious Calm Multi-Color Field Status Pills (Outdoor High-Contrast >= 4.5:1) */
const STATUS_STYLES: Record<string, { label: string; classes: string }> = {
  SUBMITTED: { label: 'Submitted', classes: 'bg-[#EBF4FA] text-[#1D4E89] border-[#C8DFEE]' },
  UNDER_REVIEW: {
    label: 'Under Review',
    classes: 'bg-[#EFF1F9] text-[#3F4E87] border-[#CED5EB]',
  },
  ASSIGNED: {
    label: 'Assigned (Needs Acceptance)',
    classes: 'bg-[#EBF4FA] text-[#1D4E89] border-[#C8DFEE] ring-1 ring-[#C8DFEE]/70',
  },
  REASSIGNED: {
    label: 'Crew Reassigned',
    classes: 'bg-[#EFF1F9] text-[#3F4E87] border-[#CED5EB]',
  },
  ACCEPTED: { label: 'Accepted', classes: 'bg-[#E9F5F5] text-[#0F6B6E] border-[#C1E0E0]' },
  IN_PROGRESS: { label: 'In Progress', classes: 'bg-[#EFF1F9] text-[#3F4E87] border-[#CED5EB]' },
  BLOCKED: {
    label: 'Blocked / On Hold',
    classes: 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE]',
  },
  PENDING_VERIFICATION: {
    label: 'Submitted for Review',
    classes: 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE]',
  },
  RETURNED_FOR_REWORK: {
    label: 'Rework Required',
    classes: 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4] ring-1 ring-[#E8C9C4]/70',
  },
  VERIFIED: { label: 'Verified', classes: 'bg-[#E9F5F5] text-[#0F6B6E] border-[#C1E0E0]' },
  AWAITING_CITIZEN_CONFIRMATION: {
    label: 'Awaiting Citizen',
    classes: 'bg-[#F1F5EC] text-[#4A6633] border-[#CFDDBB]',
  },
  CLOSED: { label: 'Closed', classes: 'bg-[#EDF6F1] text-[#2D6A4F] border-[#C6E0D1]' },
  REOPENED: { label: 'Reopened', classes: 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]' },
  CANCELLED: { label: 'Cancelled', classes: 'bg-[#F2F6F5] text-slate-600 border-[#D9E6E2]' },
  DUPLICATE_LINKED: {
    label: 'Duplicate Linked',
    classes: 'bg-[#F4EFF9] text-[#5E477A] border-[#DACCE8]',
  },
  PENDING: { label: 'Pending Review', classes: 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE]' },
};

export function getStatusLabel(status: string): string {
  return STATUS_STYLES[status]?.label || status.replace(/_/g, ' ');
}

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_STYLES[status] || {
    label: status.replace(/_/g, ' '),
    classes: 'bg-[#F2F6F5] text-slate-700 border-[#D9E6E2]',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.classes}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-75" />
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
    ? 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]'
    : isMedium
      ? 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE]'
      : 'bg-[#EDF6F1] text-[#2D6A4F] border-[#C6E0D1]';

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-wide tabular-nums ${classes}`}
    >
      {isUrgent && <AlertTriangle className="h-3 w-3" />}
      <span>{normalized}</span>
      {typeof score === 'number' && (
        <span className="font-mono text-[10px] opacity-85">({score.toFixed(0)})</span>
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
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  if (status === 'CLOSED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2D6A4F]">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Completed
      </span>
    );
  }
  if (status === 'CANCELLED' || status === 'DUPLICATE_LINKED') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-slate-500">
        <Clock className="h-3.5 w-3.5" />
        Inactive
      </span>
    );
  }
  if (!deadlineAt) return <span className="text-xs text-slate-400">No deadline</span>;

  const diffMs = new Date(deadlineAt).getTime() - nowMs;
  const absMins = Math.floor(Math.abs(diffMs) / 60000);
  const d = Math.floor(absMins / (60 * 24));
  const h = Math.floor((absMins % (60 * 24)) / 60);
  const m = absMins % 60;
  const text = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;

  if (diffMs < 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-[#E8C9C4] bg-[#FBF0EE] px-2.5 py-0.5 text-xs font-bold text-[#9A3D3D] tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5" />
        Overdue by {text}
      </span>
    );
  }

  const tight = diffMs < 6 * 3600 * 1000;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
        tight
          ? 'border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12]'
          : 'border-[#D9E6E2] bg-[#F2F6F5] text-slate-700'
      }`}
    >
      <Clock className="h-3.5 w-3.5" />
      Due in {text}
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
