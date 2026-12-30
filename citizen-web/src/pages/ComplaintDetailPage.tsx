import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  ImageOff,
  Layers,
  Loader2,
  MapPin,
  MessageSquare,
  Paperclip,
  RefreshCw,
  RotateCcw,
  Star,
  ThumbsUp,
  Users,
} from 'lucide-react';
import { PriorityBadge, SlaCountdown, StatusBadge, formatDateTime } from '../components/Badges';
import { WardMapPicker } from '../components/WardMapPicker';
import { useLanguage } from '../context/LanguageContext';
import { useNotifications } from '../context/NotificationsContext';
import { api } from '../lib/api';
import type { ComplaintDetail, ComplaintMediaItem } from '../types/api';

function CitizenMediaCard({
  media,
  openLabel,
  unavailableLabel,
}: {
  media: ComplaintMediaItem;
  openLabel: string;
  unavailableLabel: string;
}) {
  const [broken, setBroken] = useState(false);
  const isImage = Boolean(media.mime_type?.startsWith('image/'));
  const isVideo = Boolean(media.mime_type?.startsWith('video/'));

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
      {isImage ? (
        broken ? (
          <div className="flex h-44 flex-col items-center justify-center gap-1.5 bg-slate-100 px-3 text-center text-slate-500">
            <ImageOff className="h-7 w-7 text-slate-400" />
            <span className="text-xs font-semibold text-slate-600">{unavailableLabel}</span>
          </div>
        ) : (
          <a href={media.preview_url} target="_blank" rel="noreferrer" className="block">
            <img
              src={media.preview_url}
              alt={media.file_name || 'Evidence'}
              onError={() => setBroken(true)}
              className="h-44 w-full object-cover transition hover:opacity-95"
            />
          </a>
        )
      ) : isVideo ? (
        <video src={media.preview_url} controls className="h-44 w-full bg-black" />
      ) : (
        <div className="flex h-32 items-center justify-center bg-indigo-50 text-indigo-700">
          <FileText className="h-10 w-10" />
        </div>
      )}
      <div className="p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded bg-civic-100 px-2 py-0.5 text-[10px] font-extrabold text-civic-800">
            {media.media_stage.replace(/_/g, ' ')}
          </span>
          <a
            href={media.preview_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-civic-600 hover:underline"
          >
            {openLabel}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        <div className="mt-1.5 truncate text-xs font-bold text-slate-800">
          {media.file_name || media.object_key}
        </div>
        <div className="mt-0.5 text-[11px] text-slate-500">{formatDateTime(media.created_at)}</div>
      </div>
    </div>
  );
}

export function ComplaintDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useLanguage();
  const { markComplaintRead, refreshNow } = useNotifications();
  const [detail, setDetail] = useState<ComplaintDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Feedback form state
  const [rating, setRating] = useState<number>(5);
  const [comments, setComments] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const loadDetail = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!id) return;
      if (silent) {
        setSyncing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const data = await api.getComplaint(id);
        setDetail(data);
        setLastUpdatedAt(new Date());
      } catch (err) {
        if (!silent) {
          setError(err instanceof Error ? err.message : 'Failed to load complaint details.');
        }
      } finally {
        setLoading(false);
        setSyncing(false);
      }
    },
    [id]
  );

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (detail?.id) {
      markComplaintRead(detail.id);
    }
  }, [detail?.id, markComplaintRead]);

  // Gentle 25s active-tab polling + instant refresh on window focus
  useEffect(() => {
    if (!id) return;
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        loadDetail({ silent: true });
      }
    }, 25000);

    const onFocusOrVisible = () => {
      if (!document.hidden) {
        loadDetail({ silent: true });
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [id, loadDetail]);

  const handleFeedback = async (isResolved: boolean, e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setFeedbackError(null);
    setFeedbackMessage(null);
    setSubmittingFeedback(true);
    try {
      await api.submitFeedback(id, {
        is_resolved: isResolved,
        rating,
        comments: comments.trim() || undefined,
      });
      setFeedbackMessage(
        isResolved ? t('feedbackClosedMsg') : t('feedbackReopenedMsg')
      );
      setComments('');
      await loadDetail();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Could not submit feedback.');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto flex max-w-5xl items-center justify-center gap-2.5 px-4 py-24 text-sm font-semibold text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-civic-600" />
        {t('loadingTicketDetail')}
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-12">
        <Link
          to="/my-complaints"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-civic-600 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          {t('backToMyComplaints')}
        </Link>
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{error || 'Complaint not found.'}</span>
        </div>
      </div>
    );
  }

  const canConfirmResolution =
    detail.status === 'VERIFIED' || detail.status === 'AWAITING_CITIZEN_CONFIRMATION';
  const infoRequestMessages = (detail.messages || []).filter(
    (m) => m.message_type === 'INFO_REQUEST'
  );
  const latestInfoRequest =
    infoRequestMessages.length > 0 ? infoRequestMessages[infoRequestMessages.length - 1] : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/my-complaints"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 hover:text-civic-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('backToMyComplaints')}
        </Link>

        <div className="flex items-center gap-2">
          {lastUpdatedAt && (
            <span
              title={t('notifLiveSyncLabel')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE6E9] bg-white px-2.5 py-1 text-[11px] font-medium text-slate-500 shadow-sm"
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
              loadDetail({ silent: true });
              refreshNow();
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE6E9] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-[#ECF6F6]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {t('refreshBtn')}
          </button>
        </div>
      </div>

      {/* Above-the-Fold Calm Banner when Main Office sent an Information Requested message */}
      {latestInfoRequest && (
        <div className="mt-4 flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-[#EAD6AE] bg-[#FBF5E8] p-4 shadow-calm">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#EAD6AE] bg-white text-[#8A5A12]">
              <MessageSquare className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-extrabold uppercase tracking-wide text-[#8A5A12]">
                {t('notifInfoBannerTitle')}
              </div>
              <p className="mt-1 text-sm font-semibold text-[#0E222B]">
                {latestInfoRequest.body}
              </p>
              <p className="mt-0.5 text-[11px] text-[#8A5A12]/90">
                {t('notifInfoBannerSub')} • {formatDateTime(latestInfoRequest.created_at)}
              </p>
            </div>
          </div>
          <a
            href="#official-updates"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#EAD6AE] bg-white px-3 py-1.5 text-xs font-bold text-[#8A5A12] shadow-sm transition hover:bg-[#f7edd8]"
          >
            {t('notifInfoBannerJump')} →
          </a>
        </div>
      )}

      {/* Top Header Card */}
      <div className="calm-card mt-4 p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg border border-[#C1E0E0] bg-[#E9F5F5] px-2.5 py-1 font-mono text-xs font-extrabold tabular-nums text-[#0F6B6E]">
                {detail.ticket_no}
              </span>
              <StatusBadge status={detail.status} />
              <PriorityBadge
                band={detail.priority_band}
                score={detail.priority_score}
                isEmergency={detail.is_emergency}
              />
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                {t('channelWord')} {t('webPortalChannel')}
              </span>
            </div>

            <h1 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              {detail.title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{detail.description}</p>
          </div>

          <div className="flex flex-col items-end gap-2">
            <SlaCountdown deadlineAt={detail.deadline_at} status={detail.status} />
            <div className="text-xs text-slate-500">
              {t('deadlineWord')}{' '}
              <span className="font-semibold text-slate-700">{formatDateTime(detail.deadline_at)}</span>
            </div>
            <div className="text-xs text-slate-500">
              {t('submittedWord')}{' '}
              <span className="font-semibold text-slate-700">{formatDateTime(detail.created_at)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Citizen Confirmation & Star Rating Form */}
      {canConfirmResolution && (
        <div className="mt-6 overflow-hidden rounded-2xl border border-[#C6E0D1] bg-gradient-to-br from-[#EDF6F1] to-[#E9F5F5] p-6 shadow-calm">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2D6A4F] text-white shadow-sm">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="flex-1">
              <h2 className="text-lg font-extrabold text-emerald-950">{t('confirmResTitle')}</h2>
              <p className="mt-1 text-xs leading-relaxed text-emerald-900/80">
                {t('confirmResDesc')}
              </p>

              <form className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-emerald-900">
                    {t('ratingLabel')} ({rating}/5)
                  </label>
                  <div className="mt-2 flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((starVal) => (
                      <button
                        key={starVal}
                        type="button"
                        onClick={() => setRating(starVal)}
                        className="rounded-lg p-1 transition hover:scale-110"
                        aria-label={`Rate ${starVal} stars`}
                      >
                        <Star
                          className={`h-7 w-7 ${
                            starVal <= rating
                              ? 'fill-amber-400 text-amber-500'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-emerald-900">
                    {t('remarksLabel')}
                  </label>
                  <textarea
                    rows={3}
                    value={comments}
                    onChange={(e) => setComments(e.target.value)}
                    placeholder={t('remarksPlaceholder')}
                    className="mt-1.5 w-full rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
                  />
                </div>

                {feedbackError && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700">
                    {feedbackError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    disabled={submittingFeedback}
                    onClick={(e) => handleFeedback(true, e)}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <ThumbsUp className="h-4 w-4" />
                    {submittingFeedback ? t('savingBtn') : t('confirmClosedBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={submittingFeedback}
                    onClick={(e) => handleFeedback(false, e)}
                    className="inline-flex items-center gap-2 rounded-xl border border-rose-300 bg-white px-5 py-2.5 text-sm font-bold text-rose-700 shadow-sm transition hover:bg-rose-50 disabled:opacity-60"
                  >
                    <RotateCcw className="h-4 w-4" />
                    {t('reopenBtn')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {feedbackMessage && (
        <div className="mt-6 flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          <span>{feedbackMessage}</span>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {/* Left Column: Official Updates, Timeline & Media */}
        <div className="space-y-6 lg:col-span-2">
          {/* Official Updates & Information Requests from Municipal Office */}
          {detail.messages && detail.messages.length > 0 && (
            <section
              id="official-updates"
              className="scroll-mt-20 rounded-2xl border border-[#C8DFEE] bg-[#EBF4FA]/45 p-6 shadow-calm"
            >
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <MessageSquare className="h-4 w-4 text-civic-600" />
                {t('officialUpdatesTitle')} ({detail.messages.length})
              </h2>
              <div className="mt-4 space-y-3">
                {detail.messages.map((msg) => {
                  const isInfoReq = msg.message_type === 'INFO_REQUEST';
                  return (
                    <div
                      key={msg.id}
                      className={`rounded-xl border p-4 text-sm ${
                        isInfoReq
                          ? 'border-amber-300 bg-amber-50'
                          : 'border-civic-200 bg-white'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                            isInfoReq
                              ? 'bg-amber-200 text-amber-950'
                              : 'bg-civic-100 text-civic-900'
                          }`}
                        >
                          {isInfoReq ? t('infoRequestBadge') : t('officialUpdateBadge')}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500">
                          {formatDateTime(msg.created_at)}
                        </span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                        {msg.body}
                      </p>
                      <div className="mt-2 text-[11px] font-semibold text-slate-500">
                        {msg.sender_name || 'Municipal Officer'}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Step-by-step Status History Timeline */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Clock className="h-4 w-4 text-civic-600" />
              {t('timelineTitle')} ({detail.status_history.length} {t('eventsWord')})
            </h2>

            <ol className="mt-5 space-y-5 border-l-2 border-slate-200 pl-5">
              {detail.status_history.map((item, idx) => {
                const isLatest = idx === detail.status_history.length - 1;
                return (
                  <li key={item.id} className="relative">
                    <span
                      className={`absolute -left-[27px] top-1 flex h-3.5 w-3.5 rounded-full ring-4 ring-white ${
                        isLatest ? 'bg-civic-600' : 'bg-slate-400'
                      }`}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={item.to_status} />
                      <span className="text-xs font-medium text-slate-500">
                        {formatDateTime(item.created_at)}
                      </span>
                    </div>
                    {item.reason && (
                      <p className="mt-1.5 text-sm text-slate-700">{item.reason}</p>
                    )}
                    <div className="mt-1 text-[11px] font-medium text-slate-500">
                      {t('updatedByWord')} {item.changed_by_name || 'System'}
                      {item.changed_role ? ` (${item.changed_role})` : ''}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>

          {/* Uploaded Media Gallery */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Paperclip className="h-4 w-4 text-civic-600" />
              {t('evidenceTitle')} ({detail.media.length})
            </h2>

            {detail.media.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">{t('noMediaYet')}</p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {detail.media.map((m) => (
                  <CitizenMediaCard
                    key={m.id}
                    media={m}
                    openLabel={t('openLink')}
                    unavailableLabel={t('mediaPreviewUnavailable')}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Verification Reports & Citizen Feedback History */}
          {detail.verification_reports.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">{t('verificationReportsTitle')}</h2>
              <div className="mt-4 space-y-3">
                {detail.verification_reports.map((vr) => (
                  <div
                    key={vr.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">
                        {vr.subdivision_name || 'Municipal Field Inspection'}
                      </span>
                      <StatusBadge status={vr.verification_status} />
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-slate-700">
                      <span className="font-semibold">{t('workSummaryLabel')}</span> {vr.work_summary}
                    </p>
                    {vr.inspection_notes && (
                      <p className="mt-1 text-xs text-slate-600">
                        <span className="font-semibold">{t('inspectionNotesLabel')}</span>{' '}
                        {vr.inspection_notes}
                      </p>
                    )}
                    {vr.review_remarks && (
                      <p className="mt-1.5 rounded-lg bg-white px-3 py-1.5 text-xs text-slate-700 ring-1 ring-slate-200">
                        <span className="font-semibold">{t('mainOfficeRemarksLabel')}</span>{' '}
                        {vr.review_remarks}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {detail.citizen_feedback.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">{t('yourFeedbackTitle')}</h2>
              <div className="mt-3 space-y-3">
                {detail.citizen_feedback.map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">
                        {fb.is_resolved ? t('confirmedResolvedLabel') : t('reportedUnresolvedLabel')}
                      </span>
                      <span className="font-bold text-amber-600">{'★'.repeat(fb.rating)}</span>
                    </div>
                    {fb.comments && <p className="mt-1.5 text-slate-700">{fb.comments}</p>}
                    <div className="mt-1 text-[11px] text-slate-500">
                      {formatDateTime(fb.created_at)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Assigned Office, Location & Duplicate Info */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Building2 className="h-4 w-4 text-civic-600" />
              {t('assignedOfficeTitle')}
            </h2>
            <dl className="mt-4 space-y-3 text-xs">
              <div>
                <dt className="font-semibold uppercase text-slate-400">{t('categoryWord')}</dt>
                <dd className="mt-0.5 font-bold text-slate-900">
                  {detail.category_code} — {detail.category_name}
                  {detail.subcategory_name ? ` / ${detail.subcategory_name}` : ''}
                </dd>
              </div>
              <div>
                <dt className="font-semibold uppercase text-slate-400">{t('muniWardLabel')}</dt>
                <dd className="mt-0.5 font-bold text-slate-900">
                  {detail.municipality_name || 'Pending'}
                  {detail.ward_number
                    ? ` • ${t('wardWord')} ${detail.ward_number} (${detail.ward_name})`
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="font-semibold uppercase text-slate-400">{t('deptSubLabel')}</dt>
                <dd className="mt-0.5 font-bold text-slate-900">
                  {detail.subdivision_name || detail.department_name || 'Pending Main Office Triage'}
                </dd>
              </div>
              <div className="flex items-start gap-2 rounded-xl bg-slate-50 p-3">
                <Users className="mt-0.5 h-4 w-4 text-civic-600" />
                <div>
                  <dt className="font-semibold uppercase text-slate-400">{t('localTeamLabel')}</dt>
                  <dd className="mt-0.5 font-bold text-slate-900">
                    {detail.assigned_team_name || t('notDispatchedYet')}
                  </dd>
                </div>
              </div>
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <MapPin className="h-4 w-4 text-rose-600" />
              {t('incidentLocationTitle')}
            </h2>
            {detail.landmark && (
              <p className="mt-2 text-xs font-medium text-slate-700">{detail.landmark}</p>
            )}
            {detail.latitude != null && detail.longitude != null ? (
              <div className="mt-3">
                <WardMapPicker
                  wards={[]}
                  latitude={detail.latitude}
                  longitude={detail.longitude}
                  readOnly
                  heightClass="h-52"
                />
              </div>
            ) : (
              <p className="mt-2 text-xs text-slate-500">{t('noGpsRecorded')}</p>
            )}
          </section>

          {detail.complaint_links.length > 0 && (
            <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm">
              <h2 className="flex items-center gap-2 text-sm font-bold text-amber-950">
                <Layers className="h-4 w-4 text-amber-700" />
                {t('linkedReportsTitle')}
              </h2>
              <div className="mt-3 space-y-2 text-xs">
                {detail.complaint_links.map((lk) => (
                  <div key={lk.id} className="rounded-xl border border-amber-200 bg-white p-3">
                    <div className="flex items-center justify-between font-bold">
                      <span className="font-mono text-civic-700">
                        {lk.primary_complaint_id === detail.id
                          ? lk.linked_ticket_no
                          : lk.primary_ticket_no}
                      </span>
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900">
                        {lk.status}
                      </span>
                    </div>
                    <div className="mt-1 text-slate-600">
                      {lk.primary_complaint_id === detail.id ? lk.linked_title : lk.primary_title}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
