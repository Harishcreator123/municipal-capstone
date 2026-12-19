import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Camera,
  CheckCircle2,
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
import { api } from '../lib/api';
import type { ComplaintSummary, Ward } from '../types/api';

type TabKey = 'ALL' | 'ASSIGNED' | 'IN_PROGRESS' | 'REWORK' | 'PENDING_VERIFICATION';

const TABS: Array<{ key: TabKey; label: string; statuses: string[] | null }> = [
  { key: 'ALL', label: 'All Tasks', statuses: null },
  { key: 'ASSIGNED', label: 'Needs Acceptance', statuses: ['ASSIGNED'] },
  { key: 'IN_PROGRESS', label: 'In Progress', statuses: ['ACCEPTED', 'IN_PROGRESS', 'BLOCKED'] },
  { key: 'REWORK', label: 'Rework Needed', statuses: ['RETURNED_FOR_REWORK'] },
  {
    key: 'PENDING_VERIFICATION',
    label: 'Submitted for Review',
    statuses: ['PENDING_VERIFICATION'],
  },
];

export function WorkOrderQueuePage() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [allTasks, setAllTasks] = useState<ComplaintSummary[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickAcceptingId, setQuickAcceptingId] = useState<string | null>(null);
  const [quickNotice, setQuickNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabKey>('ALL');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');
  const [search, setSearch] = useState('');
  const [contactsOpen, setContactsOpen] = useState(false);

  const isLocalTeam = user?.role === 'LOCAL_TEAM';
  const canManageContacts = user?.role === 'SUBDIVISION' || user?.role === 'SYSTEM_ADMIN';

  const loadTasks = async () => {
    setLoading(true);
    setError(null);
    try {
      const [tasksData, wardList] = await Promise.all([
        api.listTasks(),
        api.getWards(user?.municipality_id ?? null).catch(() => [] as Ward[]),
      ]);
      setAllTasks(tasksData);
      setWards(wardList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load assigned work orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, []);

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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {isLocalTeam ? 'My Crew Field Tasks' : 'Field Work-Order Queue'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {user?.role === 'SUBDIVISION'
              ? `Showing tasks routed to your Subdivision (#${user.subdivision_id ?? '—'}). Open any ticket to assign a local crew.`
              : `Showing work orders dispatched directly to your Local Field Team (#${user?.local_team_id ?? '—'}).`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Role-based Emergency Contacts button: SUBDIVISION manages Tier-2; LOCAL_TEAM gets read-only Quick-Dial */}
          <button
            type="button"
            onClick={() => setContactsOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold shadow-sm transition ${
              canManageContacts
                ? 'border-red-200 bg-red-50 text-red-800 hover:bg-red-100'
                : 'border-slate-200 bg-white text-slate-700 hover:border-red-300 hover:text-red-700'
            }`}
          >
            <PhoneCall className="h-3.5 w-3.5 text-red-600" />
            {canManageContacts ? 'Emergency Duty Contacts' : 'Quick-Dial Helplines'}
          </button>

          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                viewMode === 'list'
                  ? 'bg-field-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              Work Orders
            </button>
            <button
              type="button"
              onClick={() => setViewMode('map')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                viewMode === 'map'
                  ? 'bg-field-700 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              Task Map
            </button>
          </div>

          <button
            type="button"
            onClick={loadTasks}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* SOS Fast-Track Alert Banner */}
      {activeSosCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-red-500 bg-red-50 px-4 py-3 text-xs font-bold text-red-950 shadow-sm">
          <div className="flex items-center gap-2.5">
            <Siren className="h-5 w-5 animate-pulse text-red-600" />
            <span>
              {activeSosCount} active <strong>SOS FAST-TRACK</strong> emergency work order
              {activeSosCount === 1 ? '' : 's'} pinned at the top of your queue — call citizen and
              mobilize immediately.
            </span>
          </div>
          <span className="rounded-full bg-red-600 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
            Priority Override
          </span>
        </div>
      )}

      {/* Rework Alert Strip if any tasks were returned */}
      {tabCounts.REWORK > 0 && activeTab !== 'REWORK' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-300 bg-orange-50 px-4 py-3 text-xs font-bold text-orange-950">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-orange-600" />
            <span>
              {tabCounts.REWORK} work order{tabCounts.REWORK === 1 ? ' was' : 's were'} returned by
              Main Office for rework!
            </span>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('REWORK')}
            className="rounded-lg bg-orange-600 px-3 py-1 text-xs font-bold text-white hover:bg-orange-700"
          >
            View Rework Tasks
          </button>
        </div>
      )}

      {quickNotice && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <span>{quickNotice}</span>
        </div>
      )}

      {/* Filter Tabs + Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {TABS.map((tab) => {
            const active = activeTab === tab.key;
            const count = tabCounts[tab.key];
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                  active
                    ? 'bg-field-700 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-700'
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
            className="w-full rounded-xl border border-slate-300 py-2 pl-9 pr-3 text-xs outline-none focus:border-field-600"
          />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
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
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <p className="text-sm font-bold text-slate-800">No work orders in this tab.</p>
          <p className="mt-1 text-xs text-slate-500">
            Switch tabs or click Refresh to check for newly dispatched assignments.
          </p>
        </div>
      ) : (
        <div className={`grid gap-4 ${isLocalTeam ? 'md:grid-cols-2' : 'md:grid-cols-2'}`}>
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
                className={`flex flex-col justify-between rounded-2xl border p-5 shadow-sm transition hover:shadow-md ${
                  isSos
                    ? 'border-red-400 bg-red-50/45 ring-2 ring-red-200 hover:border-red-600'
                    : isCriticalFastTrack
                      ? 'border-rose-300 bg-rose-50/30 ring-1 ring-rose-200 hover:border-rose-500'
                      : isBlocked
                        ? 'border-rose-300 bg-rose-50/25 ring-1 ring-rose-200 hover:border-rose-500'
                        : isRework
                          ? 'border-orange-300 bg-white ring-1 ring-orange-200 hover:border-field-600'
                          : isAssigned
                            ? 'border-blue-300 bg-white ring-1 ring-blue-100 hover:border-field-600'
                            : 'border-slate-200 bg-white hover:border-field-600'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-field-800">
                        {task.ticket_no}
                      </span>
                      {isSos ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white shadow-sm">
                          <Siren className="h-3 w-3 animate-pulse" />
                          SOS FAST-TRACK
                        </span>
                      ) : isCriticalFastTrack ? (
                        <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-white">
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
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[11px] font-bold text-rose-900 ring-1 ring-rose-300">
                        <PauseCircle className="h-3 w-3 text-rose-600" />
                        Hold: {task.blocker_reason}
                      </span>
                    )}
                    {!isLocalTeam && callNumber && (
                      <a
                        href={`tel:${callNumber.replace(/[^+\d]/g, '')}`}
                        className="inline-flex items-center gap-1 rounded-md bg-red-100 px-2 py-0.5 font-mono text-[11px] font-extrabold text-red-900 ring-1 ring-red-300 hover:bg-red-200"
                      >
                        <PhoneCall className="h-3 w-3" />
                        Call Citizen: {callNumber}
                      </a>
                    )}
                  </div>

                  <Link to={`/tasks/${task.id}`} className="mt-3 block">
                    <h2 className="text-base font-bold text-slate-900 hover:text-field-700">
                      {task.title}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {task.description}
                    </p>
                  </Link>
                </div>

                {/* Simplified Mobile-First Large Tap Targets for LOCAL_TEAM */}
                {isLocalTeam ? (
                  <div className="mt-4 space-y-3 border-t border-slate-100 pt-3.5">
                    <div className="flex items-start gap-1.5 text-xs text-slate-700">
                      <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                      <span className="font-medium">
                        {task.ward_number
                          ? `Ward ${task.ward_number} (${task.ward_name})`
                          : task.municipality_name}
                        {task.landmark ? ` — ${task.landmark}` : ''}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {mapsUrl && (
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-3 text-xs font-extrabold text-emerald-900 shadow-sm active:scale-[0.99] hover:bg-emerald-100"
                        >
                          <Navigation className="h-4 w-4 text-emerald-700" />
                          Google Maps Directions
                        </a>
                      )}

                      {callNumber && (
                        <a
                          href={`tel:${callNumber.replace(/[^+\d]/g, '')}`}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-3 text-xs font-extrabold text-red-900 shadow-sm active:scale-[0.99] hover:bg-red-100"
                        >
                          <PhoneCall className="h-4 w-4 text-red-600" />
                          Call Citizen
                        </a>
                      )}

                      {isAssigned && (
                        <button
                          type="button"
                          disabled={quickAcceptingId === task.id}
                          onClick={() => handleQuickAcceptTask(task)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-field-600 px-3 py-3 text-xs font-extrabold text-white shadow-sm active:scale-[0.99] hover:bg-field-700 disabled:opacity-60"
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
                        className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-3 text-xs font-extrabold text-indigo-900 shadow-sm active:scale-[0.99] hover:bg-indigo-100"
                      >
                        <Camera className="h-4 w-4 text-indigo-700" />
                        Upload Completion Photo
                      </Link>
                    </div>

                    <Link
                      to={`/tasks/${task.id}`}
                      className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition ${
                        isSos ? 'bg-red-600 hover:bg-red-700' : 'bg-slate-900 hover:bg-slate-800'
                      }`}
                    >
                      {isSos ? 'Open SOS Work Order' : 'Open Full Task Details'}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                ) : (
                  <div className="mt-4 space-y-2 border-t border-slate-100 pt-3.5 text-xs text-slate-600">
                    <div className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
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
                          isSos ? 'text-red-700 hover:text-red-800' : 'text-field-700 hover:text-field-800'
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
