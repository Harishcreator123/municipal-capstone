import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertOctagon,
  ArrowRight,
  Building2,
  Check,
  Columns2,
  Copy,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  PhoneCall,
  RefreshCw,
  Search,
  Siren,
  X,
} from 'lucide-react';
import {
  ChannelBadge,
  PriorityBadge,
  STATUS_GUIDE_ITEMS,
  SlaCountdown,
  StatusBadge,
  StatusGuidePopover,
} from '../components/Badges';
import { CommandGisMap } from '../components/CommandGisMap';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { api } from '../lib/api';
import type { Category, ComplaintSummary, Ward } from '../types/api';

type ViewMode = 'list' | 'split' | 'map';

export function ComplaintsQueuePage() {
  const { user } = useAuth();
  const { scopeLabel, refreshNow: refreshNotifications } = useNotifications();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [isWideViewport, setIsWideViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || '');
  const [categoryFilter, setCategoryFilter] = useState(searchParams.get('category_code') || '');
  const [priorityFilter, setPriorityFilter] = useState(searchParams.get('priority_band') || '');
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');

  const [complaints, setComplaints] = useState<ComplaintSummary[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedTicketNo, setCopiedTicketNo] = useState<string | null>(null);

  // Collapse Split view cleanly on narrow/mobile screens
  useEffect(() => {
    const onResize = () => {
      const wide = window.innerWidth >= 1024;
      setIsWideViewport(wide);
      if (!wide) {
        setViewMode((prev) => (prev === 'split' ? 'list' : prev));
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Sync filters when user navigates from sidebar/dashboard links
  useEffect(() => {
    setStatusFilter(searchParams.get('status') || '');
    setCategoryFilter(searchParams.get('category_code') || '');
    setPriorityFilter(searchParams.get('priority_band') || '');
    setSearchQuery(searchParams.get('search') || '');
  }, [searchParams]);

  useEffect(() => {
    Promise.all([
      api.getCategories(),
      api.getWards(user?.role === 'MAIN_OFFICE' ? user.municipality_id : null),
    ])
      .then(([cats, wardList]) => {
        setCategories(cats);
        setWards(wardList);
      })
      .catch(() => {});
  }, [user]);

  const fetchQueue = useCallback(
    async (opts?: { silent?: boolean; overrideSearch?: string }) => {
      if (opts?.silent) {
        setSyncing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const data = await api.listComplaints({
          status: statusFilter || undefined,
          category_code: categoryFilter || undefined,
          priority_band: priorityFilter || undefined,
          search: (opts?.overrideSearch ?? searchQuery).trim() || undefined,
        });
        setComplaints(data);
        setLastUpdatedAt(new Date());
      } catch (err) {
        if (!opts?.silent) {
          setError(err instanceof Error ? err.message : 'Failed to load priority triage queue.');
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [statusFilter, categoryFilter, priorityFilter, searchQuery]
  );

  useEffect(() => {
    fetchQueue();
  }, [statusFilter, categoryFilter, priorityFilter]);

  // Gentle 30s active-tab polling + instant refresh on window focus
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        fetchQueue({ silent: true });
      }
    }, 30000);
    const onFocusOrVis = () => {
      if (!document.hidden) {
        fetchQueue({ silent: true });
      }
    };
    window.addEventListener('focus', onFocusOrVis);
    document.addEventListener('visibilitychange', onFocusOrVis);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVis);
      document.removeEventListener('visibilitychange', onFocusOrVis);
    };
  }, [fetchQueue]);

  const updateUrlParam = (key: string, val: string) => {
    const next = new URLSearchParams(searchParams);
    if (val) next.set(key, val);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const clearAllFilters = () => {
    setStatusFilter('');
    setCategoryFilter('');
    setPriorityFilter('');
    setSearchQuery('');
    setSearchParams({}, { replace: true });
  };

  const handleCopyTicketNo = async (ticketNo: string) => {
    try {
      await navigator.clipboard.writeText(ticketNo);
      setCopiedTicketNo(ticketNo);
      window.setTimeout(() => {
        setCopiedTicketNo((prev) => (prev === ticketNo ? null : prev));
      }, 1500);
    } catch {
      // Clipboard unavailable
    }
  };

  const hasActiveFilters = Boolean(statusFilter || categoryFilter || priorityFilter || searchQuery);
  const effectiveViewMode: ViewMode = viewMode === 'split' && !isWideViewport ? 'list' : viewMode;

  const renderQueueTable = (compact = false) => {
    if (complaints.length === 0) {
      return (
        <div className="calm-card p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]">
            <List className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-bold text-[#0F1A26]">No complaints match your filters.</p>
          <p className="mt-1 text-xs text-slate-500">
            Adjust status, category, or priority filters to inspect other tickets.
          </p>
        </div>
      );
    }

    return (
      <div className="calm-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#DCE3EC] bg-[#F6F8FB] text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3.5">Ticket</th>
                <th className="px-4 py-3.5">Priority</th>
                <th className="px-4 py-3.5">Incident &amp; Jurisdiction</th>
                {!compact && <th className="px-4 py-3.5">Status</th>}
                <th className="px-4 py-3.5">SLA &amp; Team</th>
                <th className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2F6]">
              {complaints.map((c) => {
                const isSos = Boolean(c.is_sos_mode);
                const isBlocked = c.status === 'BLOCKED';
                const isCriticalFastTrack =
                  isSos || c.priority_reason?.fast_track_tier === 'CRITICAL FAST-TRACK';
                const isCopied = copiedTicketNo === c.ticket_no;
                return (
                  <tr
                    key={c.id}
                    className={`transition-colors duration-150 ${
                      isSos
                        ? 'border-l-4 border-l-[#CE8278] bg-[#FBF0EE]/70 hover:bg-[#FBF0EE]'
                        : isBlocked
                          ? 'border-l-4 border-l-[#D4AA61] bg-[#FBF5E8]/55 hover:bg-[#FBF5E8]/90'
                          : isCriticalFastTrack
                            ? 'border-l-4 border-l-[#CE8278]/80 bg-[#FBF0EE]/40 hover:bg-[#FBF0EE]/70'
                            : c.is_overdue
                              ? 'bg-[#FBF5E8]/35 hover:bg-[#EEF2F6]/60'
                              : 'hover:bg-[#EEF2F6]/55'
                    }`}
                  >
                    <td className="px-4 py-4 align-top">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-extrabold tabular-nums text-[#0F1A26]">
                          {c.ticket_no}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyTicketNo(c.ticket_no)}
                          title={isCopied ? 'Copied!' : 'Copy Ticket ID'}
                          aria-label={`Copy ${c.ticket_no}`}
                          className="rounded p-1 text-slate-400 transition hover:bg-white hover:text-[#2E859E]"
                        >
                          {isCopied ? (
                            <Check className="h-3 w-3 text-[#2D6A4F]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        {isSos ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#E8C9C4] bg-[#9A3D3D] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-sm">
                            <Siren className="h-3 w-3" />
                            SOS FAST-TRACK
                          </span>
                        ) : isCriticalFastTrack ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#E8C9C4] bg-[#FBF0EE] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#9A3D3D]">
                            CRITICAL FAST-TRACK
                          </span>
                        ) : null}
                        <ChannelBadge channel={c.channel} />
                      </div>
                    </td>

                    <td className="px-4 py-4 align-top">
                      <PriorityBadge
                        band={c.priority_band}
                        score={c.priority_score}
                        isEmergency={c.is_emergency}
                      />
                      <div className="mt-1.5 text-[11px] font-semibold text-slate-500">
                        Cat {c.category_code}
                      </div>
                    </td>

                    <td className="max-w-md px-4 py-4 align-top">
                      <div className="font-bold text-[#0F1A26]">{c.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-slate-400" />
                          {c.ward_number
                            ? `Ward ${c.ward_number} (${c.ward_name})`
                            : c.municipality_name || 'Unrouted'}
                        </span>
                        {c.subdivision_name && <span>• {c.subdivision_name}</span>}
                      </div>
                      {compact && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={c.status} />
                          {isBlocked && (
                            <span
                              title={c.blocker_reason || 'Work order placed on hold by field crew'}
                              className="inline-flex items-center gap-1 rounded-full border border-[#EAD6AE] bg-[#FBF5E8] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#8A5A12]"
                            >
                              <AlertOctagon className="h-3 w-3 text-[#9A3D3D]" />
                              Field Hold Alert
                            </span>
                          )}
                        </div>
                      )}
                      {isBlocked && c.blocker_reason && (
                        <div
                          title={c.blocker_reason}
                          className="mt-1.5 inline-flex max-w-full items-center gap-1 rounded-lg border border-[#EAD6AE] bg-[#FBF5E8] px-2.5 py-0.5 text-[11px] font-semibold text-[#8A5A12]"
                        >
                          <AlertOctagon className="h-3 w-3 shrink-0 text-[#9A3D3D]" />
                          <span className="truncate">Hold: {c.blocker_reason}</span>
                        </div>
                      )}
                      {c.citizen_callback_phone && (
                        <div className="mt-1.5">
                          <a
                            href={`tel:${c.citizen_callback_phone.replace(/[^+\d]/g, '')}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#E8C9C4] bg-[#FBF0EE] px-2 py-0.5 font-mono text-[11px] font-bold text-[#9A3D3D] transition hover:bg-[#f5e1dd]"
                          >
                            <PhoneCall className="h-3 w-3" />
                            Callback: {c.citizen_callback_phone}
                          </a>
                        </div>
                      )}
                    </td>

                    {!compact && (
                      <td className="px-4 py-4 align-top">
                        <div className="flex flex-col items-start gap-1.5">
                          <StatusBadge status={c.status} />
                          {isBlocked && (
                            <span
                              title={c.blocker_reason || 'Work order placed on hold by field crew'}
                              className="inline-flex items-center gap-1 rounded-full border border-[#EAD6AE] bg-[#FBF5E8] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#8A5A12]"
                            >
                              <AlertOctagon className="h-3 w-3 text-[#9A3D3D]" />
                              Field Hold Alert
                            </span>
                          )}
                        </div>
                      </td>
                    )}

                    <td className="px-4 py-4 align-top">
                      <SlaCountdown deadlineAt={c.deadline_at} status={c.status} />
                      <div className="mt-1.5 text-[11px] text-slate-500">
                        {c.assigned_team_name || 'Unassigned crew'}
                      </div>
                    </td>

                    <td className="px-4 py-4 text-right align-top">
                      <Link
                        to={`/complaints/${c.id}`}
                        className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-white shadow-sm transition-all duration-200 ${
                          isSos
                            ? 'bg-[#9A3D3D] hover:bg-[#823232]'
                            : 'bg-[#2E859E] hover:bg-[#246C82]'
                        }`}
                      >
                        {isSos ? 'Dispatch SOS' : 'Triage'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {/* Header & Compact [ List | Split | Map ] Segmented Control */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#0F1A26]">
              Priority Triage Queue &amp; Live GIS Map
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C8DFEE] bg-[#EBF4FA] px-2.5 py-0.5 text-[11px] font-bold text-[#1D4E89]">
              <Building2 className="h-3 w-3 text-[#2E859E]" />
              Scope: {scopeLabel}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Ranked automatically by DAA priority score (highest urgency &amp; tightest SLA first).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastUpdatedAt && (
            <span className="hidden items-center gap-1.5 rounded-xl border border-[#DCE3EC] bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-500 shadow-sm sm:inline-flex">
              <span
                className={`h-2 w-2 rounded-full ${
                  syncing ? 'animate-ping bg-[#2E859E]' : 'bg-[#74A88B]'
                }`}
              />
              Updated just now
            </span>
          )}
          <StatusGuidePopover align="right" />

          <div
            role="group"
            aria-label="Queue layout view"
            className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          >
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                effectiveViewMode === 'list'
                  ? 'bg-command-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              List
            </button>
            <button
              type="button"
              onClick={() => setViewMode('split')}
              className={`hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition lg:inline-flex ${
                effectiveViewMode === 'split'
                  ? 'bg-command-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Columns2 className="h-3.5 w-3.5" />
              Split
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                effectiveViewMode === 'map'
                  ? 'bg-command-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Map
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              fetchQueue();
              refreshNotifications();
            }}
            disabled={loading || syncing}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3EC] bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading || syncing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="calm-card p-4">
        <div className="grid gap-3 md:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateUrlParam('search', searchQuery.trim());
              fetchQueue();
            }}
            className="flex gap-2 md:col-span-4"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search ticket no, title, landmark..."
                className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs outline-none focus:border-command-600"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Go
            </button>
          </form>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              updateUrlParam('status', e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-command-600 md:col-span-3"
          >
            <option value="">All Statuses</option>
            {STATUS_GUIDE_ITEMS.map((item) => (
              <option key={item.code} value={item.code}>
                {item.label}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              updateUrlParam('category_code', e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-command-600 md:col-span-3"
          >
            <option value="">All Categories (A–H)</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>

          <select
            value={priorityFilter}
            onChange={(e) => {
              setPriorityFilter(e.target.value);
              updateUrlParam('priority_band', e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-command-600 md:col-span-2"
          >
            <option value="">All Priorities</option>
            <option value="URGENT">URGENT</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
        </div>

        {hasActiveFilters && (
          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-xs">
            <span className="font-medium text-slate-500">
              Showing <strong className="text-slate-900">{complaints.length}</strong> filtered
              complaint{complaints.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={clearAllFilters}
              className="inline-flex items-center gap-1 font-bold text-rose-600 hover:underline"
            >
              <X className="h-3.5 w-3.5" />
              Clear Filters
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2.5 py-24 text-sm font-semibold text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-command-600" />
          Loading triage queue...
        </div>
      ) : effectiveViewMode === 'map' ? (
        <CommandGisMap
          wards={wards}
          complaints={complaints}
          onSelectComplaint={(cid) => navigate(`/complaints/${cid}`)}
        />
      ) : effectiveViewMode === 'split' ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-7">{renderQueueTable(true)}</div>
          <div className="lg:col-span-5">
            <div className="lg:sticky lg:top-6">
              <CommandGisMap
                wards={wards}
                complaints={complaints}
                onSelectComplaint={(cid) => navigate(`/complaints/${cid}`)}
                heightClass="h-[620px]"
              />
            </div>
          </div>
        </div>
      ) : (
        renderQueueTable(false)
      )}
    </div>
  );
}
