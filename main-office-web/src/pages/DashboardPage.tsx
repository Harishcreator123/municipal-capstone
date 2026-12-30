import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  CheckCircle2,
  Clock,
  FolderOpen,
  Loader2,
  MoreVertical,
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  Star,
} from 'lucide-react';
import {
  PriorityBadge,
  StatusBadge,
  StatusGuidePopover,
  formatDateTime,
  formatTimeHHMM,
} from '../components/Badges';
import { EmergencyContactsPanel } from '../components/EmergencyContactsPanel';
import { LazyCivicScene } from '../components/vfx/WebGLErrorBoundary';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { api } from '../lib/api';
import type { DashboardAnalytics, Municipality, SlaEscalationResponse } from '../types/api';

const EXPECTED_CATEGORY_FALLBACKS: Array<{ code: string; name: string }> = [
  { code: 'A', name: 'Water Supply & Drainage' },
  { code: 'B', name: 'Solid Waste & Sanitation' },
  { code: 'C', name: 'Roads & Streetlights' },
  { code: 'D', name: 'Public Health & Sanitation' },
  { code: 'E', name: 'Parks & Public Spaces' },
  { code: 'F', name: 'Urban Planning & Building Regulation' },
  { code: 'G', name: 'Civic Administrative Services' },
  { code: 'H', name: 'Fire Services & Emergency Rescue' },
];

const CALM_CATEGORY_STYLES: Record<
  string,
  { badgeBg: string; badgeText: string; badgeBorder: string; barColor: string }
> = {
  A: { badgeBg: '#EBF4FA', badgeText: '#1D4E89', badgeBorder: '#C8DFEE', barColor: '#5B97B8' },
  B: { badgeBg: '#EDF6F1', badgeText: '#2D6A4F', badgeBorder: '#C6E0D1', barColor: '#74A88B' },
  C: { badgeBg: '#EFF1F9', badgeText: '#3F4E87', badgeBorder: '#CED5EB', barColor: '#7382B5' },
  D: { badgeBg: '#E9F5F5', badgeText: '#0F6B6E', badgeBorder: '#C1E0E0', barColor: '#559EA0' },
  E: { badgeBg: '#F1F5EC', badgeText: '#4A6633', badgeBorder: '#CFDDBB', barColor: '#86A36D' },
  F: { badgeBg: '#FBF5E8', badgeText: '#8A5A12', badgeBorder: '#EAD6AE', barColor: '#D4AA61' },
  G: { badgeBg: '#F4EFF9', badgeText: '#5E477A', badgeBorder: '#DACCE8', barColor: '#957DAD' },
  H: { badgeBg: '#FBF0EE', badgeText: '#9A3D3D', badgeBorder: '#E8C9C4', barColor: '#CE8278' },
};

export function DashboardPage() {
  const { user } = useAuth();
  const { scopeLabel, refreshNow: refreshNotifications } = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [selectedMuniId, setSelectedMuniId] = useState<number | ''>('');
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [checkingSla, setCheckingSla] = useState(false);
  const [slaResult, setSlaResult] = useState<SlaEscalationResponse | null>(null);
  const [slaError, setSlaError] = useState<string | null>(null);
  const [contactsOpen, setContactsOpen] = useState(false);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const overflowRef = useRef<HTMLDivElement | null>(null);

  const effectiveMuniParam =
    user?.role === 'SYSTEM_ADMIN' && selectedMuniId !== '' ? Number(selectedMuniId) : null;

  const loadDashboard = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (silent) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const data = await api.getDashboardAnalytics(effectiveMuniParam);
        setAnalytics(data);
        setLastCheckedAt(new Date());
        window.dispatchEvent(
          new CustomEvent('mpmrs:analytics-updated', {
            detail: {
              urgent: data.urgent,
              pending_verification: data.pending_verification,
            },
          })
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load dashboard analytics.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [effectiveMuniParam]
  );

  useEffect(() => {
    if (user?.role === 'SYSTEM_ADMIN') {
      api
        .getMunicipalities()
        .then(setMunicipalities)
        .catch(() => {});
    }
  }, [user?.role]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // Open emergency contacts panel if navigated from a pending approval notification
  useEffect(() => {
    if (searchParams.get('open_contacts') === '1') {
      setContactsOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('open_contacts');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // Automatic read-only GET polling every 30 seconds while tab is visible + instant refresh on focus
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        loadDashboard({ silent: true });
      }
    }, 30000);

    const handleVisibilityOrFocus = () => {
      if (!document.hidden) {
        loadDashboard({ silent: true });
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, [loadDashboard]);

  // Close overflow menu on outside click / Escape
  useEffect(() => {
    if (!overflowOpen) return;
    const onOutside = (evt: MouseEvent) => {
      if (overflowRef.current && !overflowRef.current.contains(evt.target as Node)) {
        setOverflowOpen(false);
      }
    };
    const onEsc = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') setOverflowOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [overflowOpen]);

  const handleRunEscalationScan = async () => {
    setOverflowOpen(false);
    setCheckingSla(true);
    setSlaError(null);
    try {
      const resp = await api.checkSlaEscalations(effectiveMuniParam);
      setSlaResult(resp);
      await loadDashboard({ silent: true });
    } catch (err) {
      setSlaError(err instanceof Error ? err.message : 'SLA escalation scan failed.');
    } finally {
      setCheckingSla(false);
    }
  };

  // Guarantee all Categories A-H render cleanly in order
  const categoryBreakdown = (() => {
    const byCode = new Map((analytics?.by_category || []).map((c) => [c.category_code, c]));
    return EXPECTED_CATEGORY_FALLBACKS.map((def) => {
      const found = byCode.get(def.code);
      return (
        found || {
          category_code: def.code,
          category_name: def.name,
          total: 0,
          open: 0,
          urgent: 0,
          overdue: 0,
        }
      );
    });
  })();

  const totalComplaints = analytics?.total ?? 0;
  const pendingApprovals = analytics?.pending_emergency_approvals ?? 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Top Command Action Header with Subtle Compact 3D Ambient Strip & Calm 24s Sheen */}
      <div className="relative rounded-3xl border border-slate-800/80 bg-gradient-to-r from-[#0F1A26] via-[#142334] to-[#172B3E] px-6 py-5 shadow-lg">
        {/* Inner clipped layer for 3D backdrop + gentle sheen so header dropdown menus never clip */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl select-none">
          <LazyCivicScene variant="dashboard-strip" className="opacity-55" />
          <div className="calm-command-sheen absolute -inset-y-6 left-0 w-44" />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0F1A26]/90 via-[#142334]/65 to-[#172B3E]/78"
          />
          <div className="calm-accent-strip absolute inset-x-0 bottom-0 h-[2px] opacity-85" />
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Central Command Dashboard
            </h1>
            <p className="mt-1 text-sm text-sky-100/80">
              Real-time municipal SLA telemetry, priority triage load, and subdivision office health.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user?.role === 'SYSTEM_ADMIN' && municipalities.length > 0 ? (
              <select
                value={selectedMuniId}
                onChange={(e) => setSelectedMuniId(e.target.value ? Number(e.target.value) : '')}
                className="rounded-xl border border-white/15 bg-[#0F1A26]/80 px-3 py-2 text-xs font-semibold text-white shadow-sm backdrop-blur-md outline-none focus:border-[#2E859E]"
              >
                <option value="">Statewide (All Municipalities)</option>
                {municipalities.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.code})
                  </option>
                ))}
              </select>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-sky-100 shadow-sm backdrop-blur-md">
                <Building2 className="h-3.5 w-3.5 text-[#7CC4D8]" />
                Scope: {scopeLabel}
              </span>
            )}

            <button
              type="button"
              onClick={() => setContactsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CE8278]/45 bg-[#CE8278]/20 px-3.5 py-2 text-xs font-bold text-[#FDEAE8] shadow-sm backdrop-blur-md transition-all duration-200 hover:bg-[#CE8278]/30"
            >
              <PhoneCall className="h-3.5 w-3.5 text-[#F2B5AD]" />
              <span>Emergency Duty Contacts</span>
              {pendingApprovals > 0 && (
                <span className="ml-0.5 inline-flex items-center rounded-full bg-[#D4AA61] px-2 py-0.5 text-[10px] font-extrabold text-[#0F1A26] shadow-sm tabular-nums">
                  {pendingApprovals} Pending
                </span>
              )}
            </button>

            {/* Subtle Auto-Polling Timestamp + Compact Icon Refresh */}
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-sky-100 shadow-sm backdrop-blur-md">
              <span className="tabular-nums">Last checked: {formatTimeHHMM(lastCheckedAt)}</span>
              <button
                type="button"
                onClick={() => {
                  loadDashboard({ silent: true });
                  refreshNotifications();
                }}
                disabled={loading || refreshing}
                title="Refresh dashboard telemetry now"
                aria-label="Refresh dashboard"
                className="rounded-lg p-1 text-sky-100 transition hover:bg-white/15 hover:text-white disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading || refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Discreet Secondary Overflow Menu for Manual Escalation Scan */}
            <div ref={overflowRef} className="relative">
              <button
                type="button"
                onClick={() => setOverflowOpen((prev) => !prev)}
                disabled={checkingSla}
                title="More dashboard actions"
                aria-label="More actions"
                className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/10 p-2 text-sky-100 shadow-sm backdrop-blur-md transition hover:bg-white/20 hover:text-white disabled:opacity-50"
              >
                {checkingSla ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#F2B5AD]" />
                ) : (
                  <MoreVertical className="h-4 w-4" />
                )}
              </button>

              {overflowOpen && (
                <div className="absolute right-0 z-30 mt-2 w-60 rounded-2xl border border-[#DCE3EC] bg-white p-1.5 shadow-xl">
                  <button
                    type="button"
                    onClick={handleRunEscalationScan}
                    disabled={checkingSla}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-[#FBF0EE] hover:text-[#9A3D3D]"
                  >
                    <ShieldAlert className="h-4 w-4 text-[#9A3D3D]" />
                    <div>
                      <div className="font-bold">Run Escalation Scan</div>
                      <div className="text-[10px] font-normal text-slate-500">
                        Log SLA breach alerts for overdue tickets
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {slaError && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{slaError}</span>
        </div>
      )}

      {/* Manual SLA Escalation Scan Result Panel */}
      {slaResult && (
        <section
          className={`rounded-2xl border p-5 shadow-sm ${
            slaResult.overdue_count > 0
              ? 'border-rose-300 bg-rose-50/80'
              : 'border-emerald-300 bg-emerald-50/80'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              {slaResult.overdue_count > 0 ? (
                <AlertOctagon className="h-5 w-5 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              )}
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  SLA Escalation Scan Complete — {slaResult.overdue_count} Overdue Breach
                  {slaResult.overdue_count === 1 ? '' : 'es'} Flagged
                </h2>
                <p className="text-xs text-slate-600">
                  Checked at {formatDateTime(slaResult.checked_at)} • {slaResult.alerts_logged}{' '}
                  audit alert{slaResult.alerts_logged === 1 ? '' : 's'} recorded.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSlaResult(null)}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Dismiss
            </button>
          </div>

          {slaResult.overdue_complaints.length > 0 && (
            <div className="mt-4 space-y-2">
              {slaResult.overdue_complaints.map((oc) => (
                <Link
                  key={oc.id}
                  to={`/complaints/${oc.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-white px-4 py-3 text-xs transition hover:border-rose-400"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-extrabold text-command-700">
                        {oc.ticket_no}
                      </span>
                      <PriorityBadge
                        band={oc.priority_band}
                        score={oc.priority_score}
                        isEmergency={oc.is_emergency}
                      />
                      <StatusBadge status={oc.status} />
                    </div>
                    <div className="mt-1 font-bold text-slate-900">{oc.title}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500">
                      {oc.subdivision_name || oc.municipality_name || 'Unassigned'}
                      {oc.ward_number ? ` • Ward ${oc.ward_number} (${oc.ward_name})` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-lg bg-rose-100 px-2.5 py-1 font-mono text-xs font-extrabold text-rose-800">
                      Overdue by {oc.hours_overdue.toFixed(1)}h
                    </span>
                    <ArrowRight className="h-4 w-4 text-rose-600" />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {loading && !analytics ? (
        <div className="flex items-center justify-center gap-2.5 py-24 text-sm font-semibold text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-command-600" />
          Loading Command Telemetry...
        </div>
      ) : (
        analytics && (
          <>
            {/* 6 Executive KPI Cards — Calm 6-Color Palette with 3px Top Accent Bars */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              {/* 1. Total Complaints -> Ocean Blue */}
              <Link
                to="/complaints"
                className="calm-card group overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-calm-hover"
              >
                <div className="h-[3px] w-full bg-[#5B97B8]" />
                <div className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Total Complaints</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]">
                      <Activity className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 text-3xl font-extrabold tabular-nums text-[#0F1A26]">
                    {analytics.total}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-slate-500">
                    {analytics.duplicate_linked} duplicate linked
                  </div>
                </div>
              </Link>

              {/* 2. Open Queue -> Slate Indigo */}
              <Link
                to="/complaints"
                className="calm-card group overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-calm-hover"
              >
                <div className="h-[3px] w-full bg-[#7382B5]" />
                <div className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Open Queue</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#CED5EB] bg-[#EFF1F9] text-[#3F4E87]">
                      <FolderOpen className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 text-3xl font-extrabold tabular-nums text-[#3F4E87]">
                    {analytics.open}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-slate-500">
                    {analytics.pending_verification} awaiting office check
                    {(analytics.blocked ?? 0) > 0 && (
                      <span className="ml-1 font-bold text-[#9A3D3D]">
                        • {analytics.blocked} on field hold
                      </span>
                    )}
                  </div>
                </div>
              </Link>

              {/* 3. Urgent Priority -> Soft Terracotta Coral */}
              <Link
                to="/complaints?priority_band=URGENT"
                className="calm-card group overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-calm-hover"
              >
                <div className="h-[3px] w-full bg-[#CE8278]" />
                <div className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Urgent Priority</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E8C9C4] bg-[#FBF0EE] text-[#9A3D3D]">
                      <AlertTriangle className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 text-3xl font-extrabold tabular-nums text-[#9A3D3D]">
                    {analytics.urgent}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-slate-500">
                    Score ≥ 75 / Emergency
                  </div>
                </div>
              </Link>

              {/* 4. Overdue Breaches -> Warm Ochre / Sand */}
              <div className="calm-card overflow-hidden">
                <div className="h-[3px] w-full bg-[#D4AA61]" />
                <div className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Overdue Breaches</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12]">
                      <Clock className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 text-3xl font-extrabold tabular-nums text-[#8A5A12]">
                    {analytics.overdue}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-slate-500 tabular-nums">
                    SLA Compliance: {analytics.sla_compliance_pct}%
                  </div>
                </div>
              </div>

              {/* 5. Closed Complaints -> Sage Green */}
              <Link
                to="/complaints?status=CLOSED"
                className="calm-card group overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-calm-hover"
              >
                <div className="h-[3px] w-full bg-[#74A88B]" />
                <div className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Closed Complaints</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#C6E0D1] bg-[#EDF6F1] text-[#2D6A4F]">
                      <CheckCircle2 className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-2.5 text-3xl font-extrabold tabular-nums text-[#2D6A4F]">
                    {analytics.closed}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-slate-500">Citizen verified</div>
                </div>
              </Link>

              {/* 6. Citizen Rating -> Dusty Plum / Lavender */}
              <div className="calm-card overflow-hidden">
                <div className="h-[3px] w-full bg-[#957DAD]" />
                <div className="p-5">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                    <span>Citizen Rating</span>
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#DACCE8] bg-[#F4EFF9] text-[#5E477A]">
                      <Star className="h-4 w-4 fill-[#D4AA61] text-[#8A5A12]" />
                    </span>
                  </div>
                  <div className="mt-2.5 text-3xl font-extrabold tabular-nums text-[#5E477A]">
                    {analytics.avg_citizen_rating != null
                      ? `${analytics.avg_citizen_rating.toFixed(1)}`
                      : '—'}
                    {analytics.avg_citizen_rating != null && (
                      <span className="text-base font-bold text-[#957DAD]">/5</span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] font-medium text-slate-500 tabular-nums">
                    {analytics.feedback_count} rating{analytics.feedback_count === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
            </section>

            {/* Active Field Hold Alerts (Calm Warm Sand / Soft Coral Tint — Zero Glare) */}
            {(analytics.blocked_holds?.length ?? 0) > 0 && (
              <section className="rounded-2xl border border-[#EAD6AE] bg-[#FBF5E8]/85 p-5 shadow-calm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#E8C9C4] bg-[#FBF0EE] text-[#9A3D3D]">
                      <AlertOctagon className="h-4.5 w-4.5" />
                    </span>
                    <div>
                      <h2 className="text-sm font-extrabold text-[#0F1A26]">
                        Field Hold Alerts — {analytics.blocked_holds!.length} Blocked Ticket
                        {analytics.blocked_holds!.length === 1 ? '' : 's'} Requiring Inter-Department Support
                      </h2>
                      <p className="text-xs text-[#8A5A12]">
                        Subdivision crews have placed these work orders on hold pending external clearances, power shutdowns, or machinery.
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/complaints?status=BLOCKED"
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E8C9C4] bg-[#FBF0EE] px-3 py-1.5 text-xs font-bold text-[#9A3D3D] shadow-sm transition-all duration-200 hover:bg-[#f6e3df]"
                  >
                    View All Blocked
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-3.5 grid gap-2.5 md:grid-cols-2">
                  {analytics.blocked_holds!.map((bh) => (
                    <Link
                      key={bh.id}
                      to={`/complaints/${bh.id}`}
                      title={bh.blocker_reason}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[#DCE3EC] bg-white p-3.5 text-xs shadow-calm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#CE8278]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-extrabold tabular-nums text-[#0F1A26]">
                            {bh.ticket_no}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#E8C9C4] bg-[#FBF0EE] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#9A3D3D]">
                            Field Hold Alert
                          </span>
                          <PriorityBadge
                            band={bh.priority_band}
                            score={bh.priority_score}
                            isEmergency={bh.is_emergency}
                          />
                        </div>
                        <div className="mt-1 truncate font-bold text-[#0F1A26]">{bh.title}</div>
                        <div className="mt-1.5 rounded-lg border border-[#EAD6AE] bg-[#FBF5E8] px-2.5 py-1 text-[11px] font-semibold text-[#8A5A12]">
                          Hold Reason: {bh.blocker_reason}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {bh.subdivision_name || 'Subdivision'}
                          {bh.ward_number ? ` • Ward ${bh.ward_number} (${bh.ward_name})` : ''}
                        </div>
                      </div>
                      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-[#9A3D3D]" />
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Category A-H Breakdown (8-Color Calm Multi-Color Palette) + Ticket Status Distribution */}
            <section className="grid gap-6 lg:grid-cols-12">
              <div className="calm-card p-6 lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-bold text-[#0F1A26]">
                    <BarChart3 className="h-4 w-4 text-[#2E859E]" />
                    Category A–H Breakdown
                  </h2>
                  <Link
                    to="/complaints"
                    className="text-xs font-bold text-[#2E859E] hover:underline"
                  >
                    Open Full Queue →
                  </Link>
                </div>

                <div className="mt-4 space-y-2.5">
                  {categoryBreakdown.map((cat) => {
                    const sharePct =
                      totalComplaints > 0 ? Math.round((cat.total / totalComplaints) * 100) : 0;
                    const style = CALM_CATEGORY_STYLES[cat.category_code] || CALM_CATEGORY_STYLES.A;
                    return (
                      <Link
                        key={cat.category_code}
                        to={`/complaints?category_code=${cat.category_code}`}
                        className="block rounded-xl border border-[#DCE3EC]/80 bg-[#F8FAFC] p-3 transition-all duration-200 hover:border-[#2E859E]/45 hover:bg-white"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2.5">
                            <span
                              style={{
                                backgroundColor: style.badgeBg,
                                color: style.badgeText,
                                borderColor: style.badgeBorder,
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full border font-mono text-xs font-extrabold"
                            >
                              {cat.category_code}
                            </span>
                            <span className="font-bold text-[#0F1A26]">{cat.category_name}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="font-bold text-slate-800">
                              {totalComplaints > 0
                                ? `${cat.total} of ${totalComplaints} (${sharePct}%)`
                                : '0 (0%)'}
                            </span>
                            <span className="text-slate-300">|</span>
                            <span className="font-semibold text-[#1D4E89]">{cat.open} open</span>
                            {cat.urgent > 0 && (
                              <span className="rounded-full border border-[#E8C9C4] bg-[#FBF0EE] px-2 py-0.5 text-[11px] font-bold text-[#9A3D3D]">
                                {cat.urgent} urgent
                              </span>
                            )}
                            {cat.overdue > 0 && (
                              <span className="rounded-full border border-[#EAD6AE] bg-[#FBF5E8] px-2 py-0.5 text-[11px] font-bold text-[#8A5A12]">
                                {cat.overdue} overdue
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[#E6ECF2]">
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${sharePct}%`,
                              backgroundColor: style.barColor,
                            }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Ticket Status Distribution */}
              <div className="calm-card p-6 lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#0F1A26]">Ticket Status Distribution</h2>
                  <StatusGuidePopover align="right" />
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  Click any status to filter the priority triage queue.
                </p>

                {analytics.by_status.length === 0 ? (
                  <p className="mt-6 text-xs text-slate-500">No complaints recorded yet.</p>
                ) : (
                  <div className="mt-4 space-y-2.5">
                    {analytics.by_status.map((item) => (
                      <Link
                        key={item.status}
                        to={`/complaints?status=${item.status}`}
                        className="flex items-center justify-between rounded-xl border border-[#DCE3EC]/80 bg-[#F8FAFC] px-3.5 py-2.5 transition-all duration-200 hover:border-[#2E859E]/45 hover:bg-white"
                      >
                        <StatusBadge status={item.status} />
                        <span className="font-mono text-sm font-extrabold tabular-nums text-[#0F1A26]">
                          {item.count}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Subdivision Office Workload & SLA Health Table */}
            <section className="calm-card p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-[#0F1A26]">
                  <Building2 className="h-4 w-4 text-[#2E859E]" />
                  Subdivision Office Workload &amp; SLA Health
                </h2>
                <span className="text-xs font-medium text-slate-500">
                  Ranked by active open backlog
                </span>
              </div>

              {analytics.subdivision_workload.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  No complaints assigned to subdivisions yet.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE3EC] text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3 pr-4">Subdivision Name &amp; Zone</th>
                        <th className="py-3 pr-4 text-right">Open Tickets</th>
                        <th className="py-3 pr-4 text-right">Urgent / Overdue</th>
                        <th className="py-3 pr-4 text-right">Avg Resolution Time (hrs)</th>
                        <th className="py-3 text-right">SLA Compliance %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2F6]">
                      {analytics.subdivision_workload.map((row) => {
                        const compliance =
                          row.sla_compliance_pct ??
                          (row.total_count > 0
                            ? Math.round(
                                ((row.total_count - row.overdue_count) / row.total_count) * 1000
                              ) / 10
                            : 100);
                        const complianceBadgeClass =
                          compliance >= 85
                            ? 'bg-[#EDF6F1] text-[#2D6A4F] border border-[#C6E0D1]'
                            : compliance >= 65
                              ? 'bg-[#FBF5E8] text-[#8A5A12] border border-[#EAD6AE]'
                              : 'bg-[#FBF0EE] text-[#9A3D3D] border border-[#E8C9C4]';
                        return (
                          <tr key={row.subdivision_id} className="transition hover:bg-[#F8FAFC]">
                            <td className="py-3.5 pr-4">
                              <div className="font-bold text-[#0F1A26]">{row.subdivision_name}</div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {row.zone_name ? `${row.zone_name} • ` : ''}
                                {row.department_name}
                                <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                  ({row.subdivision_code})
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono font-bold text-[#1D4E89] tabular-nums">
                              {row.open_count}
                              <span className="ml-1 text-[10px] font-normal text-slate-400">
                                / {row.total_count}
                              </span>
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono tabular-nums">
                              <span className="font-bold text-[#9A3D3D]">{row.urgent_count}</span>
                              <span className="mx-1 text-slate-300">/</span>
                              <span className="font-bold text-[#8A5A12]">{row.overdue_count}</span>
                            </td>
                            <td className="py-3.5 pr-4 text-right font-mono font-semibold text-slate-700 tabular-nums">
                              {row.avg_resolution_hours != null
                                ? `${row.avg_resolution_hours.toFixed(1)}h`
                                : '—'}
                            </td>
                            <td className="py-3.5 text-right">
                              <span
                                className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-xs font-extrabold tabular-nums ${complianceBadgeClass}`}
                              >
                                {compliance.toFixed(1)}%
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )
      )}

      <EmergencyContactsPanel
        isOpen={contactsOpen}
        onClose={() => setContactsOpen(false)}
        municipalityId={
          user?.role === 'SYSTEM_ADMIN'
            ? effectiveMuniParam
            : (user?.municipality_id ?? null)
        }
        municipalities={municipalities}
        isAdmin={user?.role === 'SYSTEM_ADMIN'}
        onContactsChanged={() => loadDashboard({ silent: true })}
      />
    </div>
  );
}
