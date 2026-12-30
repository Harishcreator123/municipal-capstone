import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  FilePlus2,
  Loader2,
  MapPin,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { PriorityBadge, SlaCountdown, StatusBadge, formatDateTime } from '../components/Badges';
import { useLanguage, type TranslationKey } from '../context/LanguageContext';
import { useNotifications } from '../context/NotificationsContext';
import { api } from '../lib/api';
import type { ComplaintSummary } from '../types/api';

const QUICK_FILTERS: Array<{
  labelKey: TranslationKey;
  value: string;
  activeClass: string;
}> = [
  {
    labelKey: 'filterAll',
    value: '',
    activeClass: 'bg-[#0F766E] text-white border-[#0F766E] shadow-sm',
  },
  {
    labelKey: 'filterConfirm',
    value: 'VERIFIED,AWAITING_CITIZEN_CONFIRMATION',
    activeClass: 'bg-[#FBF5E8] text-[#8A5A12] border-[#EAD6AE] shadow-sm',
  },
  {
    labelKey: 'filterActive',
    value: 'SUBMITTED,UNDER_REVIEW,ASSIGNED,ACCEPTED,IN_PROGRESS,PENDING_VERIFICATION,REOPENED',
    activeClass: 'bg-[#EBF4FA] text-[#1D4E89] border-[#C8DFEE] shadow-sm',
  },
  {
    labelKey: 'filterClosed',
    value: 'CLOSED',
    activeClass: 'bg-[#EDF6F1] text-[#2D6A4F] border-[#C6E0D1] shadow-sm',
  },
];

export function MyComplaintsPage() {
  const { t } = useLanguage();
  const { getComplaintUnreadBadge, refreshNow } = useNotifications();
  const [complaints, setComplaints] = useState<ComplaintSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const fetchList = useCallback(
    async (opts?: { silent?: boolean; overrideStatus?: string; overrideSearch?: string }) => {
      if (opts?.silent) {
        setSyncing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const data = await api.listComplaints({
          status: (opts?.overrideStatus ?? statusFilter) || undefined,
          search: (opts?.overrideSearch ?? search).trim() || undefined,
        });
        setComplaints(data);
        setLastUpdatedAt(new Date());
      } catch (err) {
        if (!opts?.silent) {
          setError(err instanceof Error ? err.message : 'Failed to load complaints.');
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [statusFilter, search]
  );

  useEffect(() => {
    fetchList();
  }, [statusFilter]);

  // Gentle 25s active-tab polling + instant refresh on window focus
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        fetchList({ silent: true });
      }
    }, 25000);

    const onFocusOrVisible = () => {
      if (!document.hidden) {
        fetchList({ silent: true });
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [fetchList]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {t('myTitle')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t('mySubtitle')}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {lastUpdatedAt && (
            <span
              title={t('notifLiveSyncLabel')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE6E9] bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-500 shadow-sm"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  syncing ? 'animate-ping bg-[#0F766E]' : 'bg-[#74A88B]'
                }`}
              />
              {t('notifUpdatedJustNow')}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              fetchList();
              refreshNow();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE6E9] bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-[#ECF6F6]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading || syncing ? 'animate-spin' : ''}`} />
            {t('refreshBtn')}
          </button>
          <Link
            to="/submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-civic-600 px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-civic-500"
          >
            <FilePlus2 className="h-4 w-4" />
            {t('newGrievanceBtn')}
          </Link>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="calm-card mt-6 flex flex-wrap items-center justify-between gap-3 p-3.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_FILTERS.map((f) => (
            <button
              key={f.labelKey}
              type="button"
              onClick={() => setStatusFilter(f.value)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all duration-200 ${
                statusFilter === f.value
                  ? f.activeClass
                  : 'border-transparent bg-[#F2F6F7] text-slate-700 hover:border-[#DCE6E9] hover:bg-white'
              }`}
            >
              {t(f.labelKey)}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            fetchList();
          }}
          className="flex w-full items-center gap-2 sm:w-auto"
        >
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full rounded-xl border border-[#DCE6E9] bg-[#F2F6F7]/60 py-1.5 pl-9 pr-3 text-xs outline-none transition focus:border-[#0F766E] focus:bg-white focus:ring-2 focus:ring-teal-500/25"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#0E222B] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#163340]"
          >
            {t('searchBtn')}
          </button>
        </form>
      </div>

      {error && (
        <div className="mt-6 flex items-start gap-2.5 rounded-2xl border border-[#E8C9C4] bg-[#FBF0EE] p-4 text-sm text-[#9A3D3D]">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#9A3D3D]" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="mt-16 flex items-center justify-center gap-2.5 text-sm font-semibold text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-civic-600" />
          {t('loadingComplaints')}
        </div>
      ) : complaints.length === 0 ? (
        <div className="calm-card mt-8 p-12 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[#C1E0E0] bg-[#E9F5F5] text-[#0F6B6E]">
            <Sparkles className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#0E222B]">{t('noComplaintsTitle')}</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{t('noComplaintsSub')}</p>
          <Link
            to="/submit"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#0D9488]"
          >
            <FilePlus2 className="h-4 w-4" />
            {t('homeCtaReport')}
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {complaints.map((c) => {
            const needsFeedback =
              c.status === 'VERIFIED' || c.status === 'AWAITING_CITIZEN_CONFIRMATION';
            const unreadBadge = getComplaintUnreadBadge(c.id);
            const hasInfoReqUnread = unreadBadge === 'info_request';
            const hasUpdateUnread = unreadBadge === 'update';
            return (
              <Link
                key={c.id}
                to={`/complaints/${c.id}`}
                className={`block rounded-2xl border bg-white p-5 shadow-calm transition-all duration-200 hover:-translate-y-0.5 hover:border-[#0F766E]/45 hover:shadow-calm-hover ${
                  hasInfoReqUnread || needsFeedback
                    ? 'border-[#EAD6AE] ring-1 ring-[#EAD6AE]/70'
                    : hasUpdateUnread
                      ? 'border-[#C8DFEE] ring-1 ring-[#C8DFEE]/70'
                      : 'border-[#DCE6E9]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold tabular-nums text-[#0F6B6E]">
                        {c.ticket_no}
                      </span>
                      <StatusBadge status={c.status} />
                      <PriorityBadge
                        band={c.priority_band}
                        score={c.priority_score}
                        isEmergency={c.is_emergency}
                      />
                      {hasInfoReqUnread ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#EAD6AE] bg-[#FBF5E8] px-2.5 py-0.5 text-[11px] font-bold text-[#8A5A12]">
                          <MessageSquare className="h-3 w-3" />
                          {t('notifActionNeeded')}
                        </span>
                      ) : hasUpdateUnread ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#C8DFEE] bg-[#EBF4FA] px-2.5 py-0.5 text-[11px] font-bold text-[#1D4E89]">
                          <BellRing className="h-3 w-3" />
                          {t('notifNewUpdate')}
                        </span>
                      ) : null}
                      {c.channel === 'VOICE_BOT' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-2 py-0.5 text-[11px] font-semibold text-purple-700 ring-1 ring-purple-200">
                          <PhoneCall className="h-3 w-3" />
                          Voice Helpline
                        </span>
                      )}
                    </div>

                    <h3 className="mt-2 text-base font-bold text-slate-900">{c.title}</h3>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                      {c.description}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                      <span className="font-semibold text-slate-700">
                        {t('categoryWord')} {c.category_code}: {c.category_name || 'Civic Service'}
                      </span>
                      {(c.ward_name || c.municipality_name) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          {c.ward_number
                            ? `${t('wardWord')} ${c.ward_number} (${c.ward_name})`
                            : c.municipality_name}
                        </span>
                      )}
                      <span>
                        {t('filedWord')} {formatDateTime(c.created_at)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <SlaCountdown deadlineAt={c.deadline_at} status={c.status} />
                    {needsFeedback && (
                      <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
                        {t('actionConfirmBadge')}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-civic-600">
                      {t('viewDetailsBtn')}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
