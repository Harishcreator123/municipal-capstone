import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Globe, HelpCircle, X } from 'lucide-react';
import type { PriorityBand } from '../types/api';

export interface StatusMeta {
  code: string;
  label: string;
  description: string;
  classes: string;
}

/* Harmonious Calm Multi-Color Status Guide (WCAG AA+ >= 4.5:1) */
export const STATUS_GUIDE_ITEMS: StatusMeta[] = [
  {
    code: 'SUBMITTED',
    label: 'Submitted',
    description: 'New citizen report awaiting Main Office triage and routing.',
    classes: 'bg-[#EBF4FA] text-[#1D4E89] border-[#C8DFEE]',
  },
  {
    code: 'UNDER_REVIEW',
    label: 'Under Review',
    description: 'Main Office officer is reviewing details, proof, or duplicate links.',
    classes: 'bg-[#EFF1F9] text-[#3F4E87] border-[#CED5EB]',
  },
  {
    code: 'ASSIGNED',
    label: 'Assigned to Office',
    description: 'Dispatched to a Subdivision Office and awaiting field acceptance.',
    classes: 'bg-[#EBF4FA] text-[#1D4E89] border-[#C8DFEE]',
  },
  {
    code: 'ACCEPTED',
    label: 'Accepted by Field Office',
    description: 'Subdivision Office or local team has acknowledged the work order.',
    classes: 'bg-[#E9F5F5] text-[#0F6B6E] border-[#C1E0E0]',
  },
  {
    code: 'IN_PROGRESS',
    label: 'Work In Progress',
    description: 'Field crew is actively executing repairs or inspection on-site.',
    classes: 'bg-[#EFF1F9] text-[#3F4E87] border-[#CED5EB]',
  },
  {
    code: 'BLOCKED',
    label: 'On Hold / Blocked',
    description: 'Field work paused due to external dependency, safety, or access blocker.',
    classes: 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]',
  },
  {
    code: 'PENDING_VERIFICATION',
    label: 'Work Done — Office Check',
    description: 'Field crew submitted completion proof; awaiting Main Office Level-1 check.',
    classes: 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE] ring-1 ring-[#EAD6AE]/60',
  },
  {
    code: 'RETURNED_FOR_REWORK',
    label: 'Sent Back for Rework',
    description: 'Main Office rejected proof or repair quality; returned to field crew.',
    classes: 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]',
  },
  {
    code: 'VERIFIED',
    label: 'Office Approved',
    description: 'Level-1 Main Office check passed; ready for citizen confirmation.',
    classes: 'bg-[#E9F5F5] text-[#0F6B6E] border-[#C1E0E0]',
  },
  {
    code: 'AWAITING_CITIZEN_CONFIRMATION',
    label: 'Awaiting Citizen Review',
    description: 'Level-2 review: waiting for the citizen to confirm resolution and rate.',
    classes: 'bg-[#F1F5EC] text-[#4A6633] border-[#CFDDBB]',
  },
  {
    code: 'CLOSED',
    label: 'Closed',
    description: 'Resolution confirmed and ticket closed in municipal records.',
    classes: 'bg-[#EDF6F1] text-[#2D6A4F] border-[#C6E0D1]',
  },
  {
    code: 'REOPENED',
    label: 'Reopened by Citizen',
    description: 'Citizen reported the problem is still unresolved; returned for re-triage.',
    classes: 'bg-[#FBF0EE] text-[#9A3D3D] border-[#E8C9C4]',
  },
  {
    code: 'CANCELLED',
    label: 'Cancelled',
    description: 'Withdrawn, invalid, or out-of-jurisdiction ticket closed with a reason.',
    classes: 'bg-[#EEF2F6] text-slate-600 border-[#DCE3EC]',
  },
  {
    code: 'DUPLICATE_LINKED',
    label: 'Linked as Duplicate',
    description: 'Preserved duplicate ticket linked under a primary master ticket.',
    classes: 'bg-[#F4EFF9] text-[#5E477A] border-[#DACCE8]',
  },
];

const EXTRA_STATUS_STYLES: Record<string, { label: string; classes: string }> = {
  REASSIGNED: {
    label: 'Reassigned',
    classes: 'bg-[#EFF1F9] text-[#3F4E87] border-[#CED5EB]',
  },
  PENDING: {
    label: 'Pending Office Check',
    classes: 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE]',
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
    classes: 'bg-[#EEF2F6] text-slate-700 border-[#DCE3EC]',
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
        className="inline-flex items-center gap-1 rounded-xl border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 shadow-sm transition-all duration-200 hover:border-[#2E859E]/50 hover:text-[#2E859E]"
        aria-expanded={open}
      >
        <HelpCircle className="h-3.5 w-3.5 text-[#2E859E]" />
        Status Guide
      </button>

      {open && (
        <div
          className={`absolute z-40 mt-2 w-80 max-w-[90vw] rounded-2xl border border-[#DCE3EC] bg-white p-4 shadow-xl sm:w-96 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center justify-between border-b border-[#EEF2F6] pb-2">
            <div>
              <div className="text-xs font-extrabold text-[#0F1A26]">
                Ticket Lifecycle Status Guide (14 Statuses)
              </div>
              <div className="text-[10px] text-slate-500">
                Two-level review: Office Check → Citizen Review
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-slate-400 hover:bg-[#EEF2F6] hover:text-slate-700"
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

export function ChannelBadge({ channel: _channel }: { channel?: 'WEB' | 'VOICE_BOT' | string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-[#DCE3EC] bg-[#EEF2F6] px-2 py-0.5 text-[11px] font-semibold text-slate-600">
      <Globe className="h-3 w-3 text-[#2E859E]" />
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
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2D6A4F]">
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
      <span className="inline-flex items-center gap-1 rounded-lg border border-[#E8C9C4] bg-[#FBF0EE] px-2.5 py-0.5 text-xs font-bold text-[#9A3D3D] tabular-nums">
        <AlertTriangle className="h-3.5 w-3.5" />
        Overdue by {durationText}
      </span>
    );
  }

  const tight = diffMs < 6 * 3600 * 1000;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
        tight
          ? 'border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12]'
          : 'border-[#DCE3EC] bg-[#EEF2F6] text-slate-700'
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
