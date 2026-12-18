import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Globe, HelpCircle, X } from 'lucide-react';
import type { PriorityBand } from '../types/api';

export interface StatusMeta {
  code: string;
  label: string;
  description: string;
  classes: string;
}

export const STATUS_GUIDE_ITEMS: StatusMeta[] = [
  {
    code: 'SUBMITTED',
    label: 'Submitted',
    description: 'New citizen report awaiting Main Office triage and routing.',
    classes: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  {
    code: 'UNDER_REVIEW',
    label: 'Under Review',
    description: 'Main Office officer is reviewing details, proof, or duplicate links.',
    classes: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  {
    code: 'ASSIGNED',
    label: 'Assigned to Office',
    description: 'Dispatched to a Subdivision Office and awaiting field acceptance.',
    classes: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  {
    code: 'ACCEPTED',
    label: 'Accepted by Field Office',
    description: 'Subdivision Office or local team has acknowledged the work order.',
    classes: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  },
  {
    code: 'IN_PROGRESS',
    label: 'Work In Progress',
    description: 'Field crew is actively executing repairs or inspection on-site.',
    classes: 'bg-violet-50 text-violet-700 border-violet-200',
  },
  {
    code: 'BLOCKED',
    label: 'On Hold / Blocked',
    description: 'Field work paused due to external dependency, safety, or access blocker.',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  {
    code: 'PENDING_VERIFICATION',
    label: 'Work Done — Office Check',
    description: 'Field crew submitted completion proof; awaiting Main Office Level-1 check.',
    classes: 'bg-amber-50 text-amber-900 border-amber-300 ring-1 ring-amber-200',
  },
  {
    code: 'RETURNED_FOR_REWORK',
    label: 'Sent Back for Rework',
    description: 'Main Office rejected proof or repair quality; returned to field crew.',
    classes: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  {
    code: 'VERIFIED',
    label: 'Office Approved',
    description: 'Level-1 Main Office check passed; ready for citizen confirmation.',
    classes: 'bg-teal-50 text-teal-800 border-teal-200',
  },
  {
    code: 'AWAITING_CITIZEN_CONFIRMATION',
    label: 'Awaiting Citizen Review',
    description: 'Level-2 review: waiting for the citizen to confirm resolution and rate.',
    classes: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    code: 'CLOSED',
    label: 'Closed',
    description: 'Resolution confirmed and ticket closed in municipal records.',
    classes: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
  {
    code: 'REOPENED',
    label: 'Reopened by Citizen',
    description: 'Citizen reported the problem is still unresolved; returned for re-triage.',
    classes: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200',
  },
  {
    code: 'CANCELLED',
    label: 'Cancelled',
    description: 'Withdrawn, invalid, or out-of-jurisdiction ticket closed with a reason.',
    classes: 'bg-slate-100 text-slate-600 border-slate-300',
  },
  {
    code: 'DUPLICATE_LINKED',
    label: 'Linked as Duplicate',
    description: 'Preserved duplicate ticket linked under a primary master ticket.',
    classes: 'bg-slate-100 text-slate-700 border-slate-300',
  },
];

const EXTRA_STATUS_STYLES: Record<string, { label: string; classes: string }> = {
  REASSIGNED: {
    label: 'Reassigned',
    classes: 'bg-indigo-100 text-indigo-900 border-indigo-300',
  },
  PENDING: {
    label: 'Pending Office Check',
    classes: 'bg-amber-50 text-amber-900 border-amber-300',
  },
};

const STATUS_STYLE_MAP: Record<string, { label: string; classes: string }> = {
  ...Object.fromEntries(
    STATUS_GUIDE_ITEMS.map((item) => [item.code, { label: item.label, classes: item.classes }])
  ),
  ...EXTRA_STATUS_STYLES,
};

export function getStatusLabel(status: string): string {
  return STATUS_STYLE_MAP[status]?.label || status.replace(/_/g, ' ');
}

export function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_STYLE_MAP[status] || {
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

export function StatusGuidePopover({ align = 'right' }: { align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (evt: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 shadow-sm transition hover:border-command-600/40 hover:text-command-700"
        aria-expanded={open}
      >
        <HelpCircle className="h-3.5 w-3.5 text-command-600" />
        Status Guide
      </button>

      {open && (
        <div
          className={`absolute z-40 mt-2 w-80 max-w-[90vw] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:w-96 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <div>
              <div className="text-xs font-extrabold text-slate-900">
                Ticket Lifecycle Status Guide (14 Statuses)
              </div>
              <div className="text-[10px] text-slate-500">
                Two-level review: Office Check → Citizen Review
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close status guide"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="mt-2.5 max-h-80 space-y-2 overflow-y-auto pr-1">
            {STATUS_GUIDE_ITEMS.map((item) => (
              <div key={item.code} className="flex items-start gap-2 text-[11px]">
                <div className="shrink-0 pt-0.5">
                  <StatusBadge status={item.code} />
                </div>
                <p className="leading-snug text-slate-600">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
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

export function ChannelBadge({ channel: _channel }: { channel?: 'WEB' | 'VOICE_BOT' | string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 ring-1 ring-slate-200">
      <Globe className="h-3 w-3" />
      Web Portal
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
  const durationText = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;

  if (diffMs < 0) {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-red-50 px-2 py-0.5 text-xs font-bold text-red-700 ring-1 ring-red-200 tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5" />
        Overdue by {durationText}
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
      Due in {durationText}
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

export function formatTimeHHMM(date: Date | null): string {
  if (!date) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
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
