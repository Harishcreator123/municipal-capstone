import { useEffect, useState } from 'react';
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
  PhoneCall,
  RefreshCw,
  ShieldAlert,
  Star,
} from 'lucide-react';
import { PriorityBadge, StatusBadge, formatDateTime } from '../components/Badges';
import { EmergencyContactsPanel } from '../components/EmergencyContactsPanel';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { DashboardAnalytics, Municipality, SlaEscalationResponse } from '../types/api';

export function DashboardPage() {
  const { user } = useAuth();
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [selectedMuniId, setSelectedMuniId] = useState<number | ''>('');
  const [analytics, setAnalytics] = useState<DashboardAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [checkingSla, setCheckingSla] = useState(false);
  const [slaResult, setSlaResult] = useState<SlaEscalationResponse | null>(null);
  const [slaError, setSlaError] = useState<string | null>(null);
  const [contactsOpen, setContactsOpen] = useState(false);

  const effectiveMuniParam =
    user?.role === 'SYSTEM_ADMIN' && selectedMuniId !== '' ? Number(selectedMuniId) : null;

  const loadDashboard = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getDashboardAnalytics(effectiveMuniParam);
      setAnalytics(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  };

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
  }, [selectedMuniId]);

  const handleCheckSlaEscalations = async () => {
    setCheckingSla(true);
    setSlaError(null);
    try {
      const resp = await api.checkSlaEscalations(effectiveMuniParam);
      setSlaResult(resp);
      await loadDashboard();
    } catch (err) {
      setSlaError(err instanceof Error ? err.message : 'SLA escalation check failed.');
    } finally {
      setCheckingSla(false);
    }
  };

  const maxCategoryTotal = Math.max(
    1,
    ...(analytics?.by_category.map((c) => c.total) || [1])
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Central Command Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Real-time municipal SLA telemetry, priority triage load, and subdivision workload
            distribution.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {user?.role === 'SYSTEM_ADMIN' && municipalities.length > 0 && (
            <select
              value={selectedMuniId}
              onChange={(e) => setSelectedMuniId(e.target.value ? Number(e.target.value) : '')}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm outline-none focus:border-command-600"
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-800 shadow-sm transition hover:bg-red-100"
          >
            <PhoneCall className="h-3.5 w-3.5 text-red-600" />
            Emergency Duty Contacts
          </button>

          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleCheckSlaEscalations}
            disabled={checkingSla}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-rose-700 disabled:opacity-60"
          >
            {checkingSla ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldAlert className="h-4 w-4" />
            )}
            {checkingSla ? 'Scanning SLAs...' : 'Check SLA Escalations'}
          </button>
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

      {/* SLA Escalation Scan Result Panel */}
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
                  SLA Escalation Audit Complete — {slaResult.overdue_count} Overdue Breach
                  {slaResult.overdue_count === 1 ? '' : 'es'} Flagged
                </h2>
                <p className="text-xs text-slate-600">
                  Checked at {formatDateTime(slaResult.checked_at)} • {slaResult.alerts_logged}{' '}
                  <code className="font-mono">SLA_BREACH_ALERT</code> audit entry
                  {slaResult.alerts_logged === 1 ? '' : ' entries'} recorded.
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
                      {oc.hours_overdue.toFixed(1)}h OVERDUE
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
                  {analytics.pending_verification} awaiting verify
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

            {/* Category A-H Breakdown + Status Counts */}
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

                <div className="mt-4 space-y-3.5">
                  {analytics.by_category.map((cat) => {
                    const widthPct = Math.round((cat.total / maxCategoryTotal) * 100);
                    return (
                      <Link
                        key={cat.category_code}
                        to={`/complaints?category_code=${cat.category_code}`}
                        className="block rounded-xl border border-slate-100 bg-slate-50/70 p-3 transition hover:border-command-600/40 hover:bg-indigo-50/40"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex h-6 w-6 items-center justify-center rounded-md bg-command-900 font-mono text-xs font-extrabold text-white">
                              {cat.category_code}
                            </span>
                            <span className="font-bold text-slate-900">{cat.category_name}</span>
                          </div>
                          <div className="flex items-center gap-2 tabular-nums">
                            <span className="font-bold text-slate-800">{cat.total} total</span>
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
                            className="h-full rounded-full bg-gradient-to-r from-command-600 to-indigo-400 transition-all"
                            style={{ width: `${cat.total > 0 ? Math.max(widthPct, 6) : 0}%` }}
                          />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Status Distribution */}
              <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
                <h2 className="text-base font-bold text-slate-900">FSM Status Distribution</h2>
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

            {/* Subdivision Workload Distribution */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                  <Building2 className="h-4 w-4 text-command-600" />
                  Subdivision Workload Distribution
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
                        <th className="py-2.5 pr-4">Subdivision</th>
                        <th className="py-2.5 pr-4">Department</th>
                        <th className="py-2.5 pr-4 text-right">Open</th>
                        <th className="py-2.5 pr-4 text-right">Urgent</th>
                        <th className="py-2.5 pr-4 text-right">Overdue</th>
                        <th className="py-2.5 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.subdivision_workload.map((row) => (
                        <tr key={row.subdivision_id} className="hover:bg-slate-50">
                          <td className="py-3 pr-4">
                            <div className="font-bold text-slate-900">{row.subdivision_name}</div>
                            <div className="font-mono text-[10px] text-slate-400">
                              {row.subdivision_code}
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-slate-600">{row.department_name}</td>
                          <td className="py-3 pr-4 text-right font-mono font-bold text-blue-700">
                            {row.open_count}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono font-bold text-red-600">
                            {row.urgent_count}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono font-bold text-rose-700">
                            {row.overdue_count}
                          </td>
                          <td className="py-3 text-right font-mono font-bold text-slate-900">
                            {row.total_count}
                          </td>
                        </tr>
                      ))}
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
      />
    </div>
  );
}
