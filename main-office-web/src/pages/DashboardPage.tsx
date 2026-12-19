import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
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

export function DashboardPage() {
  const { user } = useAuth();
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

  // Automatic read-only GET polling every 60 seconds while the browser tab is visible
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadDashboard({ silent: true });
      }
    }, 60000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadDashboard({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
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
      {/* Top Command Action Header with Subtle Compact 3D Ambient Strip */}
      <div className="relative rounded-3xl border border-slate-800 bg-gradient-to-r from-command-950 via-slate-900 to-indigo-950 px-6 py-5 shadow-lg">
        {/* Inner clipped layer for 3D backdrop so header dropdown menus never clip */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
          <LazyCivicScene variant="dashboard-strip" className="opacity-75" />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-command-950/90 via-slate-900/65 to-indigo-950/80"
          />
        </div>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
              Central Command Dashboard
            </h1>
            <p className="mt-1 text-sm text-indigo-100/80">
              Real-time municipal SLA telemetry, priority triage load, and subdivision office health.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {user?.role === 'SYSTEM_ADMIN' && municipalities.length > 0 && (
              <select
                value={selectedMuniId}
                onChange={(e) => setSelectedMuniId(e.target.value ? Number(e.target.value) : '')}
                className="rounded-xl border border-white/20 bg-slate-900/80 px-3 py-2 text-xs font-semibold text-white shadow-sm backdrop-blur-md outline-none focus:border-indigo-400"
              >
                <option value="">Statewide (All Municipalities)</option>
                {municipalities.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.code})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setContactsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/40 bg-red-500/20 px-3.5 py-2 text-xs font-bold text-red-100 shadow-sm backdrop-blur-md transition hover:bg-red-500/30"
            >
              <PhoneCall className="h-3.5 w-3.5 text-red-300" />
              <span>Emergency Duty Contacts</span>
              {pendingApprovals > 0 && (
                <span className="ml-0.5 inline-flex items-center rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-sm">
                  {pendingApprovals} Pending
                </span>
              )}
            </button>

            {/* Subtle Auto-Polling Timestamp + Compact Icon Refresh */}
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-[11px] font-medium text-indigo-100 shadow-sm backdrop-blur-md">
              <span className="tabular-nums">Last checked: {formatTimeHHMM(lastCheckedAt)}</span>
              <button
                type="button"
                onClick={() => loadDashboard({ silent: true })}
                disabled={loading || refreshing}
                title="Refresh dashboard telemetry now"
                aria-label="Refresh dashboard"
                className="rounded-lg p-1 text-indigo-100 transition hover:bg-white/15 hover:text-white disabled:opacity-50"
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
                className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/10 p-2 text-indigo-100 shadow-sm backdrop-blur-md transition hover:bg-white/20 hover:text-white disabled:opacity-50"
              >
                {checkingSla ? (
                  <Loader2 className="h-4 w-4 animate-spin text-rose-300" />
                ) : (
                  <MoreVertical className="h-4 w-4" />
                )}
              </button>

              {overflowOpen && (
                <div className="absolute right-0 z-30 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={handleRunEscalationScan}
                    disabled={checkingSla}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-rose-50 hover:text-rose-800"
                  >
                    <ShieldAlert className="h-4 w-4 text-rose-600" />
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
            {/* 6 Executive KPI Cards */}
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <Link
                to="/complaints"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-command-600/50"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Total Complaints</span>
                  <Activity className="h-4 w-4 text-command-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold tabular-nums text-slate-900">
                  {analytics.total}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {analytics.duplicate_linked} duplicate linked
                </div>
              </Link>

              <Link
                to="/complaints"
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-400"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                  <span>Open Queue</span>
                  <FolderOpen className="h-4 w-4 text-blue-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold tabular-nums text-blue-700">
                  {analytics.open}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  {analytics.pending_verification} awaiting office check
                  {(analytics.blocked ?? 0) > 0 && (
                    <span className="ml-1 font-bold text-rose-700">
                      • {analytics.blocked} on field hold
                    </span>
                  )}
                </div>
              </Link>

              <Link
                to="/complaints?priority_band=URGENT"
                className="rounded-2xl border border-red-200 bg-red-50/40 p-5 shadow-sm transition hover:border-red-400"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-red-700">
                  <span>Urgent Priority</span>
                  <AlertTriangle className="h-4 w-4 text-red-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold tabular-nums text-red-700">
                  {analytics.urgent}
                </div>
                <div className="mt-1 text-[11px] font-medium text-red-700/80">
                  Score ≥ 75 / Emergency
                </div>
              </Link>

              <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold text-rose-700">
                  <span>Overdue Breaches</span>
                  <Clock className="h-4 w-4 text-rose-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold tabular-nums text-rose-700">
                  {analytics.overdue}
                </div>
                <div className="mt-1 text-[11px] font-medium text-rose-700/80">
                  SLA Compliance: {analytics.sla_compliance_pct}%
                </div>
              </div>

              <Link
                to="/complaints?status=CLOSED"
                className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-5 shadow-sm transition hover:border-emerald-400"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-700">
                  <span>Closed Complaints</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                </div>
                <div className="mt-2 text-3xl font-extrabold tabular-nums text-emerald-700">
                  {analytics.closed}
                </div>
                <div className="mt-1 text-[11px] text-emerald-700/80">Citizen verified</div>
              </Link>

              <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
                <div className="flex items-center justify-between text-xs font-semibold text-amber-800">
                  <span>Citizen Rating</span>
                  <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                </div>
                <div className="mt-2 text-3xl font-extrabold tabular-nums text-amber-900">
                  {analytics.avg_citizen_rating != null
                    ? `${analytics.avg_citizen_rating.toFixed(1)}`
                    : '—'}
                  {analytics.avg_citizen_rating != null && (
                    <span className="text-base font-bold text-amber-700">/5</span>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-amber-800/80">
                  {analytics.feedback_count} rating{analytics.feedback_count === 1 ? '' : 's'}
                </div>
              </div>
            </section>

            {/* Active Field Hold Alerts (BLOCKED tickets reported by Subdivision / Field Crews) */}
            {(analytics.blocked_holds?.length ?? 0) > 0 && (
              <section className="rounded-2xl border-2 border-rose-300 bg-rose-50/80 p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <AlertOctagon className="h-5 w-5 text-rose-600" />
                    <div>
                      <h2 className="text-sm font-extrabold text-rose-950">
                        Field Hold Alerts — {analytics.blocked_holds!.length} Blocked Ticket
                        {analytics.blocked_holds!.length === 1 ? '' : 's'} Requiring Inter-Department Support
                      </h2>
                      <p className="text-xs text-rose-800">
                        Subdivision crews have placed these work orders on hold pending external clearances, power shutdowns, or machinery.
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/complaints?status=BLOCKED"
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-rose-700"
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
                      className="flex items-start justify-between gap-3 rounded-xl border border-rose-200 bg-white p-3.5 text-xs shadow-sm transition hover:border-rose-400"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono font-extrabold text-slate-900">
                            {bh.ticket_no}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
                            Field Hold Alert
                          </span>
                          <PriorityBadge
                            band={bh.priority_band}
                            score={bh.priority_score}
                            isEmergency={bh.is_emergency}
                          />
                        </div>
                        <div className="mt-1 truncate font-bold text-slate-900">{bh.title}</div>
                        <div className="mt-1 rounded-lg bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-900 ring-1 ring-rose-200">
                          Hold Reason: {bh.blocker_reason}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {bh.subdivision_name || 'Subdivision'}
                          {bh.ward_number ? ` • Ward ${bh.ward_number} (${bh.ward_name})` : ''}
                        </div>
                      </div>
                      <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-rose-600" />
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* Category A-H Breakdown + Ticket Status Distribution */}
            <section className="grid gap-6 lg:grid-cols-12">
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <BarChart3 className="h-4 w-4 text-command-600" />
                    Category A–H Breakdown
                  </h2>
                  <Link
                    to="/complaints"
                    className="text-xs font-bold text-command-600 hover:underline"
                  >
                    Open Full Queue →
                  </Link>
                </div>

                <div className="mt-4 space-y-3">
                  {categoryBreakdown.map((cat) => {
                    const sharePct =
                      totalComplaints > 0 ? Math.round((cat.total / totalComplaints) * 100) : 0;
                    const isFire = cat.category_code === 'H';
                    return (
                      <Link
                        key={cat.category_code}
                        to={`/complaints?category_code=${cat.category_code}`}
                        className="block rounded-xl border border-slate-100 bg-slate-50/70 p-3 transition hover:border-command-600/40 hover:bg-indigo-50/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex h-6 w-6 items-center justify-center rounded-md font-mono text-xs font-extrabold text-white ${
                                isFire ? 'bg-red-600' : 'bg-command-900'
                              }`}
                            >
                              {cat.category_code}
                            </span>
                            <span className="font-bold text-slate-900">{cat.category_name}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 tabular-nums">
                            <span className="font-bold text-slate-800">
                              {totalComplaints > 0
                                ? `${cat.total} of ${totalComplaints} (${sharePct}%)`
                                : '0 (0%)'}
                            </span>
                            <span className="text-slate-300">|</span>
                            <span className="text-blue-700">{cat.open} open</span>
                            {cat.urgent > 0 && (
                              <span className="rounded bg-red-100 px-1.5 py-0.5 font-bold text-red-700">
                                {cat.urgent} urgent
                              </span>
                            )}
                            {cat.overdue > 0 && (
                              <span className="rounded bg-rose-100 px-1.5 py-0.5 font-bold text-rose-800">
                                {cat.overdue} overdue
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className={`h-full rounded-full transition-all ${
                              isFire
                                ? 'bg-gradient-to-r from-red-600 to-rose-400'
                                : 'bg-gradient-to-r from-command-600 to-indigo-400'
                            }`}
                            style={{ width: `${sharePct}%` }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Ticket Status Distribution */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">Ticket Status Distribution</h2>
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
                        className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 transition hover:border-command-600/40 hover:bg-indigo-50/40"
                      >
                        <StatusBadge status={item.status} />
                        <span className="font-mono text-sm font-extrabold text-slate-900">
                          {item.count}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Subdivision Office Workload & SLA Health Table */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Building2 className="h-4 w-4 text-command-600" />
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
                      <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-2.5 pr-4">Subdivision Name &amp; Zone</th>
                        <th className="py-2.5 pr-4 text-right">Open Tickets</th>
                        <th className="py-2.5 pr-4 text-right">Urgent / Overdue</th>
                        <th className="py-2.5 pr-4 text-right">Avg Resolution Time (hrs)</th>
                        <th className="py-2.5 text-right">SLA Compliance %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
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
                            ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200'
                            : compliance >= 65
                              ? 'bg-amber-50 text-amber-900 ring-1 ring-amber-200'
                              : 'bg-rose-50 text-rose-800 ring-1 ring-rose-200';
                        return (
                          <tr key={row.subdivision_id} className="hover:bg-slate-50">
                            <td className="py-3 pr-4">
                              <div className="font-bold text-slate-900">{row.subdivision_name}</div>
                              <div className="mt-0.5 text-[11px] text-slate-500">
                                {row.zone_name ? `${row.zone_name} • ` : ''}
                                {row.department_name}
                                <span className="ml-1.5 font-mono text-[10px] text-slate-400">
                                  ({row.subdivision_code})
                                </span>
                              </div>
                            </td>
                            <td className="py-3 pr-4 text-right font-mono font-bold text-blue-700 tabular-nums">
                              {row.open_count}
                              <span className="ml-1 text-[10px] font-normal text-slate-400">
                                / {row.total_count}
                              </span>
                            </td>
                            <td className="py-3 pr-4 text-right font-mono tabular-nums">
                              <span className="font-bold text-red-600">{row.urgent_count}</span>
                              <span className="mx-1 text-slate-300">/</span>
                              <span className="font-bold text-rose-700">{row.overdue_count}</span>
                            </td>
                            <td className="py-3 pr-4 text-right font-mono font-semibold text-slate-700 tabular-nums">
                              {row.avg_resolution_hours != null
                                ? `${row.avg_resolution_hours.toFixed(1)}h`
                                : '—'}
                            </td>
                            <td className="py-3 text-right">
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
