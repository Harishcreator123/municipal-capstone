import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  FilePlus2,
  Loader2,
  MapPin,
  PhoneCall,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import { PriorityBadge, SlaCountdown, StatusBadge, formatDateTime } from '../components/Badges';
import { useLanguage, type TranslationKey } from '../context/LanguageContext';
import { api } from '../lib/api';
import type { ComplaintSummary } from '../types/api';

const QUICK_FILTERS: Array<{ labelKey: TranslationKey; value: string }> = [
  { labelKey: 'filterAll', value: '' },
  { labelKey: 'filterConfirm', value: 'VERIFIED,AWAITING_CITIZEN_CONFIRMATION' },
  {
    labelKey: 'filterActive',
    value: 'SUBMITTED,UNDER_REVIEW,ASSIGNED,ACCEPTED,IN_PROGRESS,PENDING_VERIFICATION,REOPENED',
  },
  { labelKey: 'filterClosed', value: 'CLOSED' },
];

export function MyComplaintsPage() {
  const { t } = useLanguage();
  const [complaints, setComplaints] = useState<ComplaintSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const fetchList = async (overrideStatus?: string, overrideSearch?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.listComplaints({
        status: (overrideStatus ?? statusFilter) || undefined,
        search: (overrideSearch ?? search).trim() || undefined,
      });
      setComplaints(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load complaints.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchList();
  }, [statusFilter]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            {t('myTitle')}
          </h1>
          <p className="mt-1 text-sm text-slate-600">{t('mySubtitle')}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchList()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('refreshBtn')}
          </button>
          <Link
            to="/submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-civic-600 px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-civic-700"
          >
            <FilePlus2 className="h-4 w-4" />
            {t('newGrievanceBtn')}
          </Link>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_FILTERS.map((f) => (
            <button
              key={f.labelKey}
              type="button"
              onClick={() => setStatusFilter(f.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                statusFilter === f.value
                  ? 'bg-civic-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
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
              className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-xs outline-none focus:border-civic-600"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            {t('searchBtn')}
          </button>
        </form>
      </div>

      {error && (
        <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="mt-16 flex items-center justify-center gap-2.5 text-sm font-semibold text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin text-civic-600" />
          {t('loadingComplaints')}
        </div>
      ) : complaints.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Sparkles className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">{t('noComplaintsTitle')}</h2>
          <p className="mt-1 text-sm text-slate-500">{t('noComplaintsSub')}</p>
          <Link
            to="/submit"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-civic-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-civic-700"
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
            return (
              <Link
                key={c.id}
                to={`/complaints/${c.id}`}
                className={`block rounded-2xl border bg-white p-5 shadow-sm transition hover:border-civic-600/50 hover:shadow-md ${
                  needsFeedback ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-extrabold text-civic-700">
                        {c.ticket_no}
                      </span>
                      <StatusBadge status={c.status} />
                      <PriorityBadge
                        band={c.priority_band}
                        score={c.priority_score}
                        isEmergency={c.is_emergency}
                      />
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
