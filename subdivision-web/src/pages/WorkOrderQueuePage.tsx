import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardList,
  Clock,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Navigation,
  PauseCircle,
  PhoneCall,
  RefreshCw,
  Search,
  Siren,
  Users,
} from 'lucide-react';
import { PriorityBadge, SlaCountdown, StatusBadge } from '../components/Badges';
import { EmergencyContactsModal } from '../components/EmergencyContactsModal';
import { FieldTaskMap } from '../components/FieldTaskMap';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { api } from '../lib/api';
import type { ComplaintSummary, Ward } from '../types/api';

type TabKey = 'ALL' | 'ASSIGNED' | 'IN_PROGRESS' | 'REWORK' | 'PENDING_VERIFICATION';

const TABS: Array<{
  key: TabKey;
  label: string;
  statuses: string[] | null;
  activeClass: string;
}> = [
  {
    key: 'ALL',
    label: 'All Tasks',
    statuses: null,
    activeClass: 'border-[#158068] bg-[#158068] text-white shadow-sm',
  },
  {
    key: 'ASSIGNED',
    label: 'Needs Acceptance',
    statuses: ['ASSIGNED'],
    activeClass: 'border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89] shadow-sm',
  },
  {
    key: 'IN_PROGRESS',
    label: 'In Progress',
    statuses: ['ACCEPTED', 'IN_PROGRESS', 'BLOCKED'],
    activeClass: 'border-[#CED5EB] bg-[#EFF1F9] text-[#3F4E87] shadow-sm',
  },
  {
    key: 'REWORK',
    label: 'Rework Needed',
    statuses: ['RETURNED_FOR_REWORK'],
    activeClass: 'border-[#E8C9C4] bg-[#FBF0EE] text-[#9A3D3D] shadow-sm',
  },
  {
    key: 'PENDING_VERIFICATION',
    label: 'Submitted for Review',
    statuses: ['PENDING_VERIFICATION'],
    activeClass: 'border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12] shadow-sm',
  },
];

export function WorkOrderQueuePage() {
  const { user } = useAuth();
  const { scope, scopeLabel, refreshNow: refreshNotifications } = useNotifications();
  const navigate = useNavigate();

  const [allTasks, setAllTasks] = useState<ComplaintSummary[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [quickAcceptingId, setQuickAcceptingId] = useState<string | null>(null);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('ALL');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [search, setSearch] = useState('');
  const [contactsOpen, setContactsOpen] = useState(false);

  const isLocalTeam = user?.role === 'LOCAL_TEAM';
  const canManageContacts = user?.role === 'SUBDIVISION' || user?.role === 'SYSTEM_ADMIN';

  const loadTasks = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (silent) {
        setSyncing(true);
      } else {
        setLoading(true);
        setError(null);
      }
      try {
        const [tasksData, wardList] = await Promise.all([
          api.listTasks(),
          silent
            ? Promise.resolve<Ward[] | null>(null)
            : api.getWards(user?.municipality_id ?? null).catch(() => [] as Ward[]),
        ]);
        setAllTasks(tasksData);
        if (wardList !== null) setWards(wardList);
        setLastSyncedAt(new Date());
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Failed to load assigned work orders.');
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [user?.municipality_id]
  );

  useEffect(() => {
    loadTasks();

    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        loadTasks({ silent: true });
      }
    }, 30000);

    const onFocusOrVisible = () => {
      if (!document.hidden) {
        loadTasks({ silent: true });
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [loadTasks]);

  const handleManualRefresh = () => {
    loadTasks();
    refreshNotifications();
  };

  const formattedSyncLabel = useMemo(() => {
    if (!lastSyncedAt) return null;
    const diffSec = Math.max(0, Math.floor((Date.now() - lastSyncedAt.getTime()) / 1000));
    if (diffSec < 60) return 'Updated just now';
    return `Updated ${Math.floor(diffSec / 60)}m ago`;
  }, [lastSyncedAt, syncing]);

  const handleQuickAcceptTask = async (task: ComplaintSummary) => {
    setError(null);
    setQuickNotice(null);
    setQuickAcceptingId(task.id);
    try {
      await api.transitionStatus(task.id, {
        to_status: 'ACCEPTED',
        expected_version: task.version,
        reason: 'Task accepted by local field crew on mobile view.',
      });
      setQuickNotice(`Accepted ${task.ticket_no}. Tap "Execute Task" when ready to begin work.`);
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept work order.');
    } finally {
      setQuickAcceptingId(null);
    }
  };

  const tabCounts = useMemo(() => {
    const counts: Record<TabKey, number> = {
      ALL: allTasks.length,
      ASSIGNED: 0,
      IN_PROGRESS: 0,
      REWORK: 0,
      PENDING_VERIFICATION: 0,
    };
    allTasks.forEach((t) => {
      if (t.status === 'ASSIGNED') counts.ASSIGNED += 1;
      if (['ACCEPTED', 'IN_PROGRESS', 'BLOCKED'].includes(t.status)) counts.IN_PROGRESS += 1;
      if (t.status === 'RETURNED_FOR_REWORK') counts.REWORK += 1;
      if (t.status === 'PENDING_VERIFICATION') counts.PENDING_VERIFICATION += 1;
    });
    return counts;
  }, [allTasks]);

  const activeSosCount = useMemo(
    () =>
      allTasks.filter(
        (t) =>
          Boolean(t.is_sos_mode) &&
          !['CLOSED', 'CANCELLED', 'DUPLICATE_LINKED'].includes(t.status)
      ).length,
    [allTasks]
  );

  // Compact 4-Card Summary Strip computed strictly from loaded allTasks (zero extra API calls)
  const queueMetrics = useMemo(() => {
    const now = Date.now();
    const closedStatuses = new Set(['CLOSED', 'CANCELLED', 'DUPLICATE_LINKED']);
    let open = 0;
    let urgentOrSos = 0;
    let onHold = 0;
    let overdue = 0;

    allTasks.forEach((task) => {
      const isClosed = closedStatuses.has(task.status);
      if (!isClosed) {
        open += 1;
        const band = (task.priority_band || '').toUpperCase();
        if (task.is_sos_mode || task.is_emergency || band === 'URGENT' || band === 'CRITICAL') {
          urgentOrSos += 1;
        }
        if (task.status === 'BLOCKED') {
          onHold += 1;
        }
        if (
          task.is_overdue ||
          (task.deadline_at && new Date(task.deadline_at).getTime() < now)
        ) {
          overdue += 1;
        }
      }
    });

    return { open, urgentOrSos, onHold, overdue };
  }, [allTasks]);

  const visibleTasks = useMemo(() => {
    const tabCfg = TABS.find((t) => t.key === activeTab);
    const q = search.trim().toLowerCase();
    return allTasks.filter((task) => {
      if (tabCfg?.statuses && !tabCfg.statuses.includes(task.status)) return false;
      if (!q) return true;
      return (
        task.ticket_no.toLowerCase().includes(q) ||
        task.title.toLowerCase().includes(q) ||
        (task.landmark || '').toLowerCase().includes(q) ||
        (task.ward_name || '').toLowerCase().includes(q)
      );
    });
  }, [allTasks, activeTab, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-extrabold tracking-tight text-[#0D2420] sm:text-3xl">
            {isLocalTeam ? 'My Crew Field Tasks' : 'Field Work-Order Queue'}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold shadow-sm ${
                isLocalTeam
                  ? 'border-[#C6E0D1] bg-[#EDF6F1] text-[#2D6A4F]'
                  : 'border-[#C1E0E0] bg-[#E9F5F5] text-[#0F6B6E]'
              }`}
            >
              <Building2 className="h-3.5 w-3.5 shrink-0" />
              <span>
                Scope: {scopeLabel}
                {isLocalTeam ? ' (Assigned to your crew only)' : ''}
              </span>
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            {isLocalTeam
              ? `Showing work orders dispatched directly to ${scope?.local_team_name || 'your local field crew'}.`
              : `Open any work order routed to ${scope?.subdivision_name || 'your subdivision office'} to assign a local crew or track field execution.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Role-based Emergency Contacts button: SUBDIVISION manages Tier-2; LOCAL_TEAM gets read-only Quick-Dial */}
          <button
            type="button"
            onClick={() => setContactsOpen(true)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold shadow-sm transition-all duration-200 ${
              canManageContacts
                ? 'border-[#E8C9C4] bg-[#FBF0EE] text-[#9A3D3D] hover:bg-[#f6e2de]'
                : 'border-[#D9E6E2] bg-white text-slate-700 hover:border-[#E8C9C4] hover:text-[#9A3D3D]'
            }`}
          >
            <PhoneCall className="h-3.5 w-3.5 text-[#9A3D3D]" />
            {canManageContacts ? 'Emergency Duty Contacts' : 'Quick-Dial Helplines'}
          </button>

          <div className="inline-flex rounded-xl border border-[#D9E6E2] bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all duration-200 ${
                viewMode === 'list'
                  ? 'bg-[#158068] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Work Orders
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all duration-200 ${
                viewMode === 'map'
                  ? 'bg-[#158068] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Task Map
            </button>
          </div>

          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={loading || syncing}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#D9E6E2] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-[#ECF6F3]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading || syncing ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          {formattedSyncLabel && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D9E6E2] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  syncing ? 'animate-pulse bg-[#559EA0]' : 'bg-[#74A88B]'
                }`}
              />
              {formattedSyncLabel}
            </span>
          )}
        </div>
      </div>

      {/* Compact 4-Card Summary Strip (2x2 on mobile, 4-across on desktop) */}
      <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="calm-card overflow-hidden">
          <div className="h-[3px] w-full bg-[#5B97B8]" />
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>{isLocalTeam ? 'Assigned Open' : 'Open'}</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]">
                <ClipboardList className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#0D2420]">
              {queueMetrics.open}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {tabCounts.ASSIGNED} awaiting acceptance
            </div>
          </div>
        </div>

        <div className="calm-card overflow-hidden">
          <div className="h-[3px] w-full bg-[#CE8278]" />
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Urgent / SOS</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#E8C9C4] bg-[#FBF0EE] text-[#9A3D3D]">
                <Siren className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#9A3D3D]">
              {queueMetrics.urgentOrSos}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {activeSosCount > 0 ? `${activeSosCount} active SOS` : 'Priority fast-track'}
            </div>
          </div>
        </div>

        <div className="calm-card overflow-hidden">
          <div className="h-[3px] w-full bg-[#D4AA61]" />
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>On Hold</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12]">
                <PauseCircle className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#8A5A12]">
              {queueMetrics.onHold}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              External clearance holds
            </div>
          </div>
        </div>

        <div className="calm-card overflow-hidden">
          <div className="h-[3px] w-full bg-[#957DAD]" />
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Overdue</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#DACCE8] bg-[#F4EFF9] text-[#5E477A]">
                <Clock className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#5E477A]">
              {queueMetrics.overdue}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Past approved SLA</div>
          </div>
        </div>
      </section>

      {/* SOS Fast-Track Alert Banner */}
      {activeSosCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E8C9C4] bg-[#FBF0EE] px-4 py-3 text-xs font-bold text-[#9A3D3D] shadow-calm">
          <div className="flex items-center gap-2.5">
            <Siren className="h-5 w-5 text-[#9A3D3D]" />
            <span>
              {activeSosCount} active <strong>SOS FAST-TRACK</strong> emergency work order
              {activeSosCount === 1 ? '' : 's'} pinned at the top of your queue — call citizen and
              mobilize immediately.
            </span>
          </div>
          <span className="rounded-full bg-[#9A3D3D] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
            Priority Override
          </span>
        </div>
      )}

      {/* Rework Alert Strip if any tasks were returned */}
      {tabCounts.REWORK > 0 && activeTab !== 'REWORK' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAD6AE] bg-[#FBF5E8] px-4 py-3 text-xs font-bold text-[#8A5A12]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-[#8A5A12]" />
            <span>
              {tabCounts.REWORK} work order{tabCounts.REWORK === 1 ? ' was' : 's were'} returned by
              Main Office for rework!
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('REWORK')}
            className="rounded-xl bg-[#8A5A12] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#734a0e]"
          >
            View Rework Tasks
          </button>
        </div>
      )}

      {quickNotice && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#C6E0D1] bg-[#EDF6F1] px-4 py-3 text-xs font-bold text-[#2D6A4F]">
          <CheckCircle2 className="h-4 w-4 text-[#2D6A4F]" />
          <span>{quickNotice}</span>
        </div>
      )}

      {/* Filter Tabs + Search Bar */}
      <div className="calm-card flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            const count = tabCounts[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all duration-200 ${
                  active
                    ? tab.activeClass
                    : 'border-transparent bg-[#F2F6F5] text-slate-700 hover:border-[#D9E6E2] hover:bg-white'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    active && tab.key === 'ALL'
                      ? 'bg-white/20 text-white'
                      : 'bg-white/85 text-current'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter ticket, landmark, ward..."
            className="w-full rounded-xl border border-[#D9E6E2] bg-[#F2F6F5]/60 py-2 pl-9 pr-3 text-xs outline-none transition focus:border-[#158068] focus:bg-white focus:ring-2 focus:ring-[#158068]/20"
          />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#E8C9C4] bg-[#FBF0EE] p-4 text-sm text-[#9A3D3D]">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#9A3D3D]" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2.5 py-24 text-sm font-semibold text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin text-field-600" />
          Loading field work orders...
        </div>
      ) : viewMode === 'map' ? (
        <FieldTaskMap
          tasks={visibleTasks}
          wards={wards}
          onSelectTask={(tid) => navigate(`/tasks/${tid}`)}
          heightClass="h-[540px]"
        />
      ) : visibleTasks.length === 0 ? (
        <div className="calm-card p-12 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#C1E0E0] bg-[#E9F5F5] text-[#0F6B6E]">
            <ClipboardList className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-bold text-[#0D2420]">No work orders in this tab.</p>
          <p className="mt-1 text-xs text-slate-500">
            Switch tabs or click Refresh to check for newly dispatched assignments.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visibleTasks.map((task) => {
            const isSos = Boolean(task.is_sos_mode);
            const isCriticalFastTrack =
              isSos || task.priority_reason?.fast_track_tier === 'CRITICAL FAST-TRACK';
            const isRework = task.status === 'RETURNED_FOR_REWORK';
            const isAssigned = task.status === 'ASSIGNED';
            const isBlocked = task.status === 'BLOCKED';
            const hasCoords = task.latitude != null && task.longitude != null;
            const mapsUrl = hasCoords
              ? `https://www.google.com/maps/dir/?api=1&destination=${task.latitude},${task.longitude}`
              : null;
            const callNumber = task.citizen_callback_phone;

            return (
              <div
                key={task.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-calm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-calm-hover ${
                  isSos
                    ? 'border-[#CE8278] bg-[#FBF0EE]/45 ring-1 ring-[#E8C9C4]'
                    : isBlocked
                      ? 'border-[#EAD6AE] bg-[#FBF5E8]/40'
                      : isRework
                        ? 'border-[#E8C9C4]'
                        : isAssigned
                          ? 'border-[#C8DFEE]'
                          : 'border-[#D9E6E2] hover:border-[#158068]/50'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold tabular-nums text-[#158068]">
                        {task.ticket_no}
                      </span>
                      {isSos ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#9A3D3D] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-sm">
                          <Siren className="h-3 w-3" />
                          SOS FAST-TRACK
                        </span>
                      ) : isCriticalFastTrack ? (
                        <span className="rounded-full border border-[#E8C9C4] bg-[#FBF0EE] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#9A3D3D]">
                          CRITICAL FAST-TRACK
                        </span>
                      ) : null}
                      <PriorityBadge
                        band={task.priority_band}
                        score={task.priority_score}
                        isEmergency={task.is_emergency}
                      />
                    </div>
                    <SlaCountdown deadlineAt={task.deadline_at} status={task.status} />
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <StatusBadge status={task.status} />
                    {isBlocked && task.blocker_reason && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#EAD6AE] bg-[#FBF5E8] px-2.5 py-0.5 text-[11px] font-bold text-[#8A5A12]">
                        <PauseCircle className="h-3 w-3 text-[#8A5A12]" />
                        Hold: {task.blocker_reason}
                      </span>
                    )}
                    {!isLocalTeam && callNumber && (
                      <a
                        href={`tel:${callNumber.replace(/[^+\d]/g, '')}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#E8C9C4] bg-[#FBF0EE] px-2 py-0.5 font-mono text-[11px] font-bold text-[#9A3D3D] hover:bg-[#f5e1dd]"
                      >
                        <PhoneCall className="h-3 w-3" />
                        Call Citizen: {callNumber}
                      </a>
                    )}
                  </div>

                  <Link to={`/tasks/${task.id}`} className="mt-3 block">
                    <h2 className="text-base font-bold text-[#0D2420] hover:text-[#158068]">
                      {task.title}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {task.description}
                    </p>
                  </Link>
                </div>

                {/* Simplified Mobile-First Large Tap Targets (min-h-[44px]) for LOCAL_TEAM */}
                {isLocalTeam ? (
                  <div className="mt-4 space-y-3 border-t border-[#E6EFEA] pt-3.5">
                    <div className="flex items-start gap-1.5 text-xs text-slate-700">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#9A3D3D]" />
                      <span className="font-medium">
                        {task.ward_number
                          ? `Ward ${task.ward_number} (${task.ward_name})`
                          : task.municipality_name}
                        {task.landmark ? ` — ${task.landmark}` : ''}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      {mapsUrl && (
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#C6E0D1] bg-[#EDF6F1] px-3 py-2.5 text-xs font-extrabold text-[#2D6A4F] shadow-sm transition active:scale-[0.99] hover:bg-[#dfefe6]"
                        >
                          <Navigation className="h-4 w-4 text-[#2D6A4F]" />
                          Google Maps Directions
                        </a>
                      )}

                      {callNumber && (
                        <a
                          href={`tel:${callNumber.replace(/[^+\d]/g, '')}`}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E8C9C4] bg-[#FBF0EE] px-3 py-2.5 text-xs font-extrabold text-[#9A3D3D] shadow-sm transition active:scale-[0.99] hover:bg-[#f5e1dd]"
                        >
                          <PhoneCall className="h-4 w-4 text-[#9A3D3D]" />
                          Call Citizen
                        </a>
                      )}

                      {isAssigned && (
                        <button
                          type="button"
                          disabled={quickAcceptingId === task.id}
                          onClick={() => handleQuickAcceptTask(task)}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#158068] px-3 py-2.5 text-xs font-extrabold text-white shadow-sm transition active:scale-[0.99] hover:bg-[#0D9488] disabled:opacity-60"
                        >
                          {quickAcceptingId === task.id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-4 w-4" />
                          )}
                          Accept Task
                        </button>
                      )}

                      <Link
                        to={`/tasks/${task.id}#proof-upload`}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#CED5EB] bg-[#EFF1F9] px-3 py-2.5 text-xs font-extrabold text-[#3F4E87] shadow-sm transition active:scale-[0.99] hover:bg-[#e4e8f5]"
                      >
                        <Camera className="h-4 w-4 text-[#3F4E87]" />
                        Upload Completion Photo
                      </Link>
                    </div>

                    <Link
                      to={`/tasks/${task.id}`}
                      className={`flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition-all duration-200 ${
                        isSos
                          ? 'bg-[#9A3D3D] hover:bg-[#823232]'
                          : 'bg-[#0D2420] hover:bg-[#163832]'
                      }`}
                    >
                      {isSos ? 'Open SOS Work Order' : 'Open Full Task Details'}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                ) : (
                  <div className="mt-4 space-y-2 border-t border-[#E6EFEA] pt-3.5 text-xs text-slate-600">
                    <div className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#9A3D3D]" />
                      <span>
                        {task.ward_number
                          ? `Ward ${task.ward_number} (${task.ward_name})`
                          : task.municipality_name}
                        {task.landmark ? ` — ${task.landmark}` : ''}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        {task.assigned_team_name || 'Unassigned — Subdivision Pool'}
                      </span>
                      <Link
                        to={`/tasks/${task.id}`}
                        className={`inline-flex items-center gap-1 font-bold ${
                          isSos
                            ? 'text-[#9A3D3D] hover:underline'
                            : 'text-[#158068] hover:text-[#0D9488]'
                        }`}
                      >
                        {isSos ? 'Open SOS Task' : 'Manage & Execute'}
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <EmergencyContactsModal
        isOpen={contactsOpen}
        onClose={() => setContactsOpen(false)}
        municipalityId={user?.municipality_id ?? null}
        subdivisionId={user?.subdivision_id ?? null}
        canEdit={canManageContacts}
      />
    </div>
  );
}
