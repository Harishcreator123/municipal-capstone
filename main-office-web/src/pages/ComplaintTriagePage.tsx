import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  GitBranch,
  History,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Navigation,
  Paperclip,
  Phone,
  PhoneCall,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Siren,
  Sparkles,
  User,
  Users,
  XCircle,
} from 'lucide-react';
import {
  ChannelBadge,
  PriorityBadge,
  SlaCountdown,
  StatusBadge,
  formatDateTime,
  toDateTimeLocalValue,
} from '../components/Badges';
import { api } from '../lib/api';
import type {
  AllowedTransition,
  ComplaintDetail,
  LocalTeam,
  Subdivision,
} from '../types/api';

export function ComplaintTriagePage() {
  const { id } = useParams<{ id: string }>();

  const [detail, setDetail] = useState<ComplaintDetail | null>(null);
  const [subdivisions, setSubdivisions] = useState<Subdivision[]>([]);
  const [teams, setTeams] = useState<LocalTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Action feedback banner
  const [actionBanner, setActionBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Assignment form state
  const [assignSubdivisionId, setAssignSubdivisionId] = useState<string>('');
  const [assignTeamId, setAssignTeamId] = useState<string>('');
  const [assignDeadline, setAssignDeadline] = useState<string>('');
  const [assignReason, setAssignReason] = useState<string>('');
  const [assigning, setAssigning] = useState(false);

  // FSM status transition state
  const [selectedTransition, setSelectedTransition] = useState<AllowedTransition | null>(null);
  const [transitionReason, setTransitionReason] = useState<string>('');
  const [transitioning, setTransitioning] = useState(false);

  // Verification review state
  const [reviewRemarks, setReviewRemarks] = useState<string>('');
  const [moveToCitizenConfirm, setMoveToCitizenConfirm] = useState<boolean>(true);
  const [reviewingReportId, setReviewingReportId] = useState<string | null>(null);

  // Duplicate link review state
  const [reviewingLinkId, setReviewingLinkId] = useState<string | null>(null);

  const loadAll = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const complaintData = await api.getComplaint(id);
      setDetail(complaintData);

      const [subList, teamList] = await Promise.all([
        api.getSubdivisions(complaintData.municipality_id ?? null),
        api.getTeams({ municipalityId: complaintData.municipality_id ?? null }),
      ]);
      setSubdivisions(subList);
      setTeams(teamList);

      // Pre-fill assignment form with DAA-routed subdivision & current team/deadline
      setAssignSubdivisionId(
        complaintData.subdivision_id != null ? String(complaintData.subdivision_id) : ''
      );
      setAssignTeamId(
        complaintData.assigned_team_id != null ? String(complaintData.assigned_team_id) : ''
      );
      setAssignDeadline(toDateTimeLocalValue(complaintData.deadline_at));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load incident triage record.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setActionBanner(null);
    setSelectedTransition(null);
    setTransitionReason('');
    loadAll();
  }, [id]);

  const filteredTeams = useMemo(() => {
    if (!assignSubdivisionId) return [];
    const sid = Number(assignSubdivisionId);
    return teams.filter((t) => t.subdivision_id === sid && t.is_active);
  }, [teams, assignSubdivisionId]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !assignSubdivisionId) return;
    setActionBanner(null);
    setAssigning(true);
    try {
      const deadlineIso = assignDeadline ? new Date(assignDeadline).toISOString() : null;
      await api.assignComplaint(detail.id, {
        subdivision_id: Number(assignSubdivisionId),
        local_team_id: assignTeamId ? Number(assignTeamId) : null,
        approved_deadline_at: deadlineIso,
        reason: assignReason.trim() || null,
        expected_version: detail.version,
      });
      setAssignReason('');
      setActionBanner({
        type: 'success',
        message: 'Office, team, and SLA deadline assigned successfully (status updated to ASSIGNED).',
      });
      await loadAll();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Assignment failed.',
      });
    } finally {
      setAssigning(false);
    }
  };

  const handleStatusTransition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !selectedTransition) return;
    if (selectedTransition.requires_reason && !transitionReason.trim()) {
      setActionBanner({
        type: 'error',
        message: `A reason is required to transition to ${selectedTransition.to_status}.`,
      });
      return;
    }

    setActionBanner(null);
    setTransitioning(true);
    try {
      const resp = await api.transitionStatus(detail.id, {
        to_status: selectedTransition.to_status,
        expected_version: detail.version,
        reason: transitionReason.trim() || null,
      });
      setSelectedTransition(null);
      setTransitionReason('');
      setActionBanner({
        type: 'success',
        message: `Ticket ${resp.ticket_no} transitioned to ${resp.status} (version v${resp.version}).`,
      });
      await loadAll();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Status transition failed.',
      });
    } finally {
      setTransitioning(false);
    }
  };

  const handleReviewVerification = async (
    reportId: string,
    decision: 'VERIFIED' | 'RETURNED_FOR_REWORK'
  ) => {
    if (!detail) return;
    if (decision === 'RETURNED_FOR_REWORK' && !reviewRemarks.trim()) {
      setActionBanner({
        type: 'error',
        message: 'Please provide clear review remarks before returning work for rework.',
      });
      return;
    }
    setActionBanner(null);
    setReviewingReportId(reportId);
    try {
      const resp = await api.reviewVerificationReport(detail.id, reportId, {
        verification_status: decision,
        review_remarks: reviewRemarks.trim() || null,
        move_to_citizen_confirmation: decision === 'VERIFIED' ? moveToCitizenConfirm : false,
      });
      setReviewRemarks('');
      setActionBanner({
        type: 'success',
        message:
          decision === 'VERIFIED'
            ? `Verification approved — ticket moved to ${resp.complaint.status}.`
            : 'Verification rejected — ticket returned to field team (RETURNED_FOR_REWORK).',
      });
      await loadAll();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Verification review failed.',
      });
    } finally {
      setReviewingReportId(null);
    }
  };

  const handleReviewLink = async (linkId: string, action: 'CONFIRMED' | 'DISMISSED') => {
    if (!detail) return;
    setActionBanner(null);
    setReviewingLinkId(linkId);
    try {
      await api.reviewDuplicateLink(detail.id, linkId, {
        action,
        reason:
          action === 'CONFIRMED'
            ? 'Confirmed duplicate by Main Office triage officer.'
            : 'Dismissed as distinct incident by Main Office triage officer.',
      });
      setActionBanner({
        type: 'success',
        message:
          action === 'CONFIRMED'
            ? 'Duplicate confirmed — linked complaint marked as DUPLICATE_LINKED.'
            : 'Duplicate suggestion dismissed.',
      });
      await loadAll();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to review duplicate link.',
      });
    } finally {
      setReviewingLinkId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2.5 py-24 text-sm font-semibold text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-command-600" />
        Loading full incident triage workspace...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <Link
          to="/complaints"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-command-600 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Priority Triage Queue
        </Link>
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{error || 'Complaint not found.'}</span>
        </div>
      </div>
    );
  }

  const reason = detail.priority_reason || {};
  const checklistEntries = Object.entries(detail.checklist_responses || {});
  const pendingReports = detail.verification_reports.filter(
    (r) => r.verification_status === 'PENDING'
  );
  const hasCompletionPhoto = detail.media.some((m) => m.media_stage === 'COMPLETION');
  const hasInspectionEvidence =
    detail.verification_reports.length > 0 ||
    detail.media.some((m) => m.media_stage === 'INSPECTION');
  const hasOfficialDoc = detail.media.some((m) => m.media_stage === 'OFFICIAL_DOC');
  const isSosMode = Boolean(detail.is_sos_mode);
  const isCriticalFastTrack =
    isSosMode || reason.fast_track_tier === 'CRITICAL FAST-TRACK';
  const callbackPhone = detail.citizen_callback_phone || detail.citizen_phone;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {/* Top Breadcrumb + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/complaints"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 hover:text-command-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Priority Triage Queue
        </Link>
        <button
          type="button"
          onClick={loadAll}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync Latest State (v{detail.version})
        </button>
      </div>

      {/* Action Feedback Banner */}
      {actionBanner && (
        <div
          className={`flex items-start gap-2.5 rounded-2xl border p-4 text-sm font-semibold ${
            actionBanner.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          {actionBanner.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          )}
          <span>{actionBanner.message}</span>
        </div>
      )}

      {/* SOS / CRITICAL FAST-TRACK Dispatch Banner */}
      {isCriticalFastTrack && (
        <section className="rounded-3xl border-2 border-red-600 bg-gradient-to-r from-red-700 via-red-600 to-rose-700 p-5 text-white shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/30">
                <Siren className="h-6 w-6 animate-pulse text-white" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-red-700">
                    {isSosMode ? 'SOS FAST-TRACK' : 'CRITICAL FAST-TRACK'}
                  </span>
                  <span className="font-mono text-xs font-bold text-red-100">
                    Priority {detail.priority_score}/100 • Cat {detail.category_code}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-bold text-white">
                  {isSosMode
                    ? 'Submitted via 1-Tap Citizen Emergency SOS Mode — initiate immediate officer callback and field dispatch.'
                    : 'Auto-escalated to CRITICAL FAST-TRACK by DAA priority engine.'}
                </p>
                {detail.latitude != null && detail.longitude != null && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-red-100">
                    <span className="inline-flex items-center gap-1 font-mono font-bold">
                      <MapPin className="h-3.5 w-3.5" />
                      Live GPS: {detail.latitude.toFixed(6)}, {detail.longitude.toFixed(6)}
                    </span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${detail.latitude},${detail.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/25"
                    >
                      <Navigation className="h-3 w-3" />
                      Open Live Pin
                    </a>
                  </div>
                )}
              </div>
            </div>

            {callbackPhone && (
              <a
                href={`tel:${callbackPhone.replace(/[^+\d]/g, '')}`}
                className="inline-flex items-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-extrabold text-red-700 shadow-md transition hover:bg-red-50"
              >
                <PhoneCall className="h-4 w-4" />
                <span>
                  {detail.citizen_callback_phone ? 'Call SOS Citizen: ' : 'Call Citizen: '}
                  <span className="font-mono">{callbackPhone}</span>
                </span>
              </a>
            )}
          </div>
        </section>
      )}

      {/* Incident Header Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-command-50 px-2.5 py-1 font-mono text-xs font-extrabold text-command-800 ring-1 ring-command-100">
                {detail.ticket_no}
              </span>
              {isSosMode && (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[11px] font-extrabold text-white">
                  <Siren className="h-3 w-3" />
                  SOS FAST-TRACK
                </span>
              )}
              <StatusBadge status={detail.status} />
              <PriorityBadge
                band={detail.priority_band}
                score={detail.priority_score}
                isEmergency={detail.is_emergency}
              />
              <ChannelBadge channel={detail.channel} />
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-600">
                v{detail.version}
              </span>
            </div>

            <h1 className="mt-3 text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
              {detail.title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{detail.description}</p>
          </div>

          <div className="flex flex-col items-end gap-1.5 text-xs text-slate-500">
            <SlaCountdown deadlineAt={detail.deadline_at} status={detail.status} />
            <div>
              Deadline:{' '}
              <span className="font-bold text-slate-800">{formatDateTime(detail.deadline_at)}</span>
            </div>
            <div>
              Category:{' '}
              <span className="font-bold text-slate-800">
                {detail.category_code} — {detail.category_name}
              </span>
            </div>
            <div>Filed: {formatDateTime(detail.created_at)}</div>
          </div>
        </div>

        {/* FSM Status Action Bar (Optimistic Locking) */}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-700">
              <GitBranch className="h-4 w-4 text-command-600" />
              FSM Status Action Bar (Optimistic Lock v{detail.version})
            </div>
            <span className="text-[11px] text-slate-500">
              {detail.allowed_transitions.length} role-permitted transition
              {detail.allowed_transitions.length === 1 ? '' : 's'}
            </span>
          </div>

          {detail.allowed_transitions.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              No direct status transitions available for your role from{' '}
              <strong>{detail.status}</strong>.
            </p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-2">
                {detail.allowed_transitions.map((tr) => {
                  const isSelected = selectedTransition?.to_status === tr.to_status;
                  return (
                    <button
                      key={tr.to_status}
                      type="button"
                      onClick={() => setSelectedTransition(isSelected ? null : tr)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        isSelected
                          ? 'border-command-600 bg-command-600 text-white shadow'
                          : 'border-slate-300 bg-white text-slate-800 hover:border-command-600 hover:bg-command-50'
                      }`}
                    >
                      <span>→ {tr.to_status.replace(/_/g, ' ')}</span>
                      {tr.requires_reason && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          Reason
                        </span>
                      )}
                      {tr.requires_proof_check && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            isSelected
                              ? 'bg-white/20 text-white'
                              : 'bg-indigo-100 text-indigo-800'
                          }`}
                        >
                          Proof Check
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {selectedTransition && (
                <form
                  onSubmit={handleStatusTransition}
                  className="mt-4 flex flex-col gap-3 rounded-xl border border-indigo-200 bg-white p-4 sm:flex-row sm:items-end"
                >
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Transition Reason{' '}
                      {selectedTransition.requires_reason ? (
                        <span className="text-rose-600">* (Required)</span>
                      ) : (
                        <span className="font-normal text-slate-400">(Optional)</span>
                      )}
                    </label>
                    <input
                      type="text"
                      required={selectedTransition.requires_reason}
                      value={transitionReason}
                      onChange={(e) => setTransitionReason(e.target.value)}
                      placeholder={`Enter remarks for transitioning to ${selectedTransition.to_status}...`}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-command-600"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={transitioning}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-command-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-command-700 disabled:opacity-60"
                    >
                      {transitioning ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Apply Transition
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedTransition(null)}
                      className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </section>

      {/* Verification Review Panel (Prominent when PENDING_VERIFICATION or pending reports exist) */}
      {(detail.verification_reports.length > 0 || detail.status === 'PENDING_VERIFICATION') && (
        <section
          className={`rounded-3xl border p-6 shadow-sm ${
            pendingReports.length > 0 || detail.status === 'PENDING_VERIFICATION'
              ? 'border-amber-300 bg-amber-50/50 ring-1 ring-amber-200'
              : 'border-slate-200 bg-white'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <ClipboardCheck className="h-5 w-5 text-amber-700" />
                Verification Review Panel ({detail.verification_reports.length} Report
                {detail.verification_reports.length === 1 ? '' : 's'})
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Inspect field work summary, inspection notes, and uploaded proof before approving
                resolution or returning for rework.
              </p>
            </div>

            {/* Category Proof Policy Indicators */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              {detail.requires_completion_photo && (
                <span
                  className={`rounded-full px-2.5 py-1 ${
                    hasCompletionPhoto
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {hasCompletionPhoto ? '✓' : '✗'} Completion Photo
                </span>
              )}
              {detail.requires_inspection_report && (
                <span
                  className={`rounded-full px-2.5 py-1 ${
                    hasInspectionEvidence
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {hasInspectionEvidence ? '✓' : '✗'} Inspection Report
                </span>
              )}
              {detail.requires_official_doc && (
                <span
                  className={`rounded-full px-2.5 py-1 ${
                    hasOfficialDoc
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                >
                  {hasOfficialDoc ? '✓' : '✗'} Official Doc
                </span>
              )}
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {detail.verification_reports.map((vr) => {
              const isPending = vr.verification_status === 'PENDING';
              const isBusy = reviewingReportId === vr.id;
              return (
                <div
                  key={vr.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {vr.subdivision_name || 'Subdivision Field Report'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Submitted by {vr.submitted_by_name || 'Officer'} on{' '}
                        {formatDateTime(vr.created_at)}
                      </div>
                    </div>
                    <StatusBadge status={vr.verification_status} />
                  </div>

                  <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                    <div className="rounded-xl bg-slate-50 p-3.5">
                      <div className="font-bold uppercase tracking-wide text-slate-400">
                        Work Summary
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-800">{vr.work_summary}</p>
                    </div>
                    <div className="rounded-xl bg-slate-50 p-3.5">
                      <div className="font-bold uppercase tracking-wide text-slate-400">
                        Inspection Notes
                      </div>
                      <p className="mt-1 leading-relaxed text-slate-800">
                        {vr.inspection_notes || 'No separate inspection notes recorded.'}
                      </p>
                    </div>
                  </div>

                  {vr.review_remarks && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                      <span className="font-bold">Main Office Review ({vr.verified_by_name}):</span>{' '}
                      {vr.review_remarks}
                    </div>
                  )}

                  {isPending && (
                    <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700">
                          Review Remarks (Required if Returning for Rework)
                        </label>
                        <textarea
                          rows={2}
                          value={reviewRemarks}
                          onChange={(e) => setReviewRemarks(e.target.value)}
                          placeholder="Confirm proof quality or explain specific rework needed..."
                          className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs outline-none focus:border-command-600"
                        />
                      </div>

                      <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                        <input
                          type="checkbox"
                          checked={moveToCitizenConfirm}
                          onChange={(e) => setMoveToCitizenConfirm(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-emerald-600"
                        />
                        Move straight to AWAITING_CITIZEN_CONFIRMATION after approving
                      </label>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReviewVerification(vr.id, 'VERIFIED')}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <ShieldCheck className="h-4 w-4" />
                          )}
                          Approve Resolution (VERIFIED)
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReviewVerification(vr.id, 'RETURNED_FOR_REWORK')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2.5 text-xs font-bold text-orange-900 hover:bg-orange-100 disabled:opacity-60"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Return for Rework
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: DAA Breakdown, Duplicate Cluster, Checklist, Media, Timelines */}
        <div className="space-y-6 lg:col-span-7">
          {/* Transparent DAA Priority Breakdown */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Sparkles className="h-4 w-4 text-command-600" />
              DAA Priority Score Explanation ({detail.priority_score}/100)
            </h2>

            {reason.emergency_reason && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-800">
                Emergency Override: {reason.emergency_reason}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-[11px] font-medium text-slate-500">Severity Base</div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
                  +{reason.category_base_score ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-red-50/70 p-3">
                <div className="text-[11px] font-medium text-red-700">Emergency Triggers</div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-red-800">
                  +{reason.emergency_trigger_score ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-amber-50/70 p-3">
                <div className="text-[11px] font-medium text-amber-800">Proximity / Risk</div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-amber-900">
                  +{reason.proximity_exposure_bonus ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-[11px] font-medium text-slate-500">Urgent Keywords</div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
                  +{reason.keyword_score ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-[11px] font-medium text-slate-500">Checklist Risk</div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
                  +{reason.checklist_score ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-[11px] font-medium text-slate-500">Duplicate Boost</div>
                <div className="mt-0.5 font-mono text-base font-extrabold text-slate-900">
                  +{reason.duplicate_boost ?? 0}
                </div>
              </div>
            </div>

            {((reason.matched_keywords && reason.matched_keywords.length > 0) ||
              (reason.factors && reason.factors.length > 0)) && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-slate-500">Signals:</span>
                {[...(reason.matched_keywords || []), ...(reason.factors || [])].map((sig) => (
                  <span
                    key={sig}
                    className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800 ring-1 ring-indigo-200"
                  >
                    {sig}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Duplicate Cluster Review Panel */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Layers className="h-4 w-4 text-amber-600" />
              Duplicate Cluster Review ({detail.complaint_links.length})
            </h2>
            {detail.complaint_links.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No spatial or semantic duplicate links suggested for this ticket.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {detail.complaint_links.map((lk) => {
                  const isPrimary = lk.primary_complaint_id === detail.id;
                  const otherId = isPrimary ? lk.linked_complaint_id : lk.primary_complaint_id;
                  const otherTicket = isPrimary ? lk.linked_ticket_no : lk.primary_ticket_no;
                  const otherTitle = isPrimary ? lk.linked_title : lk.primary_title;
                  const otherStatus = isPrimary ? lk.linked_status : lk.primary_status;
                  const bd = lk.score_breakdown || {};
                  const busy = reviewingLinkId === lk.id;

                  return (
                    <div
                      key={lk.id}
                      className={`rounded-2xl border p-4 text-xs ${
                        lk.status === 'SUGGESTED'
                          ? 'border-amber-300 bg-amber-50/50'
                          : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/complaints/${otherId}`}
                            className="font-mono text-sm font-extrabold text-command-700 hover:underline"
                          >
                            {otherTicket}
                          </Link>
                          <StatusBadge status={otherStatus} />
                          <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                            {isPrimary ? 'Newer Duplicate Candidate' : 'Earlier Primary Ticket'}
                          </span>
                        </div>
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-mono text-xs font-extrabold text-amber-900">
                          {lk.similarity_score != null
                            ? `${(lk.similarity_score * 100).toFixed(1)}% match`
                            : lk.link_type}
                        </span>
                      </div>

                      <div className="mt-1.5 font-bold text-slate-900">{otherTitle}</div>

                      <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
                        {bd.distance_meters != null && (
                          <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">
                            Distance: <strong>{bd.distance_meters}m</strong>
                          </span>
                        )}
                        {bd.spatial_score != null && (
                          <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">
                            Spatial: <strong>{(bd.spatial_score * 100).toFixed(0)}%</strong>
                          </span>
                        )}
                        {bd.text_score != null && (
                          <span className="rounded bg-white px-2 py-0.5 ring-1 ring-slate-200">
                            Text Similarity: <strong>{(bd.text_score * 100).toFixed(0)}%</strong>
                          </span>
                        )}
                        <span className="rounded bg-white px-2 py-0.5 font-bold ring-1 ring-slate-200">
                          Link Status: {lk.status}
                        </span>
                      </div>

                      {lk.status === 'SUGGESTED' && (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewLink(lk.id, 'CONFIRMED')}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Confirm Duplicate
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleReviewLink(lk.id, 'DISMISSED')}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            Dismiss
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Checklist Responses */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">Intake Checklist Responses</h2>
            {checklistEntries.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No diagnostic checklist fields submitted.</p>
            ) : (
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {checklistEntries.map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-semibold text-slate-600">
                      {k.replace(/_/g, ' ')}
                    </span>
                    <span
                      className={`rounded-md px-2 py-0.5 font-bold ${
                        v === true
                          ? 'bg-rose-100 text-rose-800'
                          : v === false
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Media Evidence Gallery */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Paperclip className="h-4 w-4 text-command-600" />
              Media Evidence Gallery ({detail.media.length})
            </h2>
            {detail.media.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No media files uploaded yet.</p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {detail.media.map((m) => {
                  const isImg = m.mime_type?.startsWith('image/');
                  const isVid = m.mime_type?.startsWith('video/');
                  return (
                    <div
                      key={m.id}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50"
                    >
                      {isImg ? (
                        <a href={m.preview_url} target="_blank" rel="noreferrer">
                          <img
                            src={m.preview_url}
                            alt={m.file_name || 'Evidence'}
                            className="h-40 w-full object-cover"
                          />
                        </a>
                      ) : isVid ? (
                        <video src={m.preview_url} controls className="h-40 w-full bg-black" />
                      ) : (
                        <div className="flex h-28 items-center justify-center bg-indigo-50 text-indigo-700">
                          <FileText className="h-9 w-9" />
                        </div>
                      )}
                      <div className="p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-command-100 px-2 py-0.5 text-[10px] font-extrabold text-command-800">
                            {m.media_stage}
                          </span>
                          <a
                            href={m.preview_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-command-600 hover:underline"
                          >
                            Open <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                        <div className="mt-1 truncate font-bold text-slate-800">
                          {m.file_name || m.object_key}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {m.uploaded_by_name || 'User'} • {formatDateTime(m.created_at)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Status History Timeline */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Clock className="h-4 w-4 text-command-600" />
              Status History Timeline ({detail.status_history.length})
            </h2>
            <ol className="mt-4 space-y-4 border-l-2 border-slate-200 pl-5">
              {detail.status_history.map((item, idx) => (
                <li key={item.id} className="relative">
                  <span
                    className={`absolute -left-[27px] top-1 h-3.5 w-3.5 rounded-full ring-4 ring-white ${
                      idx === detail.status_history.length - 1 ? 'bg-command-600' : 'bg-slate-400'
                    }`}
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={item.to_status} />
                    <span className="text-[11px] text-slate-500">
                      {formatDateTime(item.created_at)}
                    </span>
                  </div>
                  {item.reason && <p className="mt-1 text-xs text-slate-700">{item.reason}</p>}
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {item.changed_by_name || 'System'} ({item.changed_role || 'SYSTEM'})
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        {/* Right 5 Cols: Assign/Reassign Office Form, Citizen Metadata & Assignment History */}
        <div className="space-y-6 lg:col-span-5">
          {/* Assign / Reassign Office & Deadline Form */}
          <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm ring-1 ring-indigo-100">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Building2 className="h-4 w-4 text-command-600" />
              Assign / Reassign Office &amp; SLA Deadline
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Pre-populated with the DAA spatial router&apos;s recommended subdivision. Submitting
              transitions ticket to <strong>ASSIGNED</strong> and records assignment history.
            </p>

            <form onSubmit={handleAssignSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Subdivision Office *
                </label>
                <select
                  required
                  value={assignSubdivisionId}
                  onChange={(e) => {
                    setAssignSubdivisionId(e.target.value);
                    setAssignTeamId('');
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-command-600"
                >
                  <option value="">Select target subdivision...</option>
                  {subdivisions.map((s) => (
                    <option key={s.id} value={s.id}>
                      [{s.municipality_code}] {s.name} ({s.department_name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Local Field Team (Optional)
                </label>
                <select
                  value={assignTeamId}
                  onChange={(e) => setAssignTeamId(e.target.value)}
                  disabled={!assignSubdivisionId}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-command-600 disabled:bg-slate-100"
                >
                  <option value="">
                    {filteredTeams.length > 0
                      ? 'Let Subdivision Supervisor choose crew'
                      : 'No active local teams in this subdivision'}
                  </option>
                  {filteredTeams.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.specialty ? `— ${t.specialty}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                  <CalendarClock className="h-3.5 w-3.5 text-command-600" />
                  Approved SLA Deadline
                </label>
                <input
                  type="datetime-local"
                  value={assignDeadline}
                  onChange={(e) => setAssignDeadline(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold outline-none focus:border-command-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Dispatch / Reassignment Notes
                </label>
                <input
                  type="text"
                  value={assignReason}
                  onChange={(e) => setAssignReason(e.target.value)}
                  placeholder="e.g. Fast-track emergency dispatch to water repair crew"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs outline-none focus:border-command-600"
                />
              </div>

              <button
                type="submit"
                disabled={assigning || !assignSubdivisionId}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-command-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-command-700 disabled:opacity-60"
              >
                {assigning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Users className="h-4 w-4" />
                )}
                {assigning ? 'Assigning...' : 'Assign Office & Update SLA'}
              </button>
            </form>
          </section>

          {/* Citizen & Location Metadata */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <User className="h-4 w-4 text-command-600" />
              Citizen &amp; Jurisdiction Metadata
            </h2>
            <dl className="mt-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-slate-500">Reporter</dt>
                <dd className="font-bold text-slate-900">{detail.citizen_name || 'Citizen'}</dd>
              </div>
              {detail.citizen_callback_phone && (
                <div className="flex items-center justify-between rounded-lg bg-red-50 px-2.5 py-2 ring-1 ring-red-200">
                  <dt className="inline-flex items-center gap-1 font-bold text-red-700">
                    <PhoneCall className="h-3.5 w-3.5" /> SOS Callback
                  </dt>
                  <dd>
                    <a
                      href={`tel:${detail.citizen_callback_phone.replace(/[^+\d]/g, '')}`}
                      className="font-mono font-extrabold text-red-800 hover:underline"
                    >
                      {detail.citizen_callback_phone}
                    </a>
                  </dd>
                </div>
              )}
              {detail.citizen_phone && (
                <div className="flex items-center justify-between">
                  <dt className="inline-flex items-center gap-1 text-slate-500">
                    <Phone className="h-3 w-3" /> Phone
                  </dt>
                  <dd>
                    <a
                      href={`tel:${detail.citizen_phone.replace(/[^+\d]/g, '')}`}
                      className="font-mono font-semibold text-slate-800 hover:underline"
                    >
                      {detail.citizen_phone}
                    </a>
                  </dd>
                </div>
              )}
              {detail.citizen_email && (
                <div className="flex items-center justify-between">
                  <dt className="inline-flex items-center gap-1 text-slate-500">
                    <Mail className="h-3 w-3" /> Email
                  </dt>
                  <dd className="truncate font-medium text-slate-800">{detail.citizen_email}</dd>
                </div>
              )}
              <div className="border-t border-slate-100 pt-3">
                <dt className="font-semibold uppercase text-slate-400">Municipality / Zone / Ward</dt>
                <dd className="mt-1 font-bold text-slate-900">
                  {detail.municipality_name || 'Unrouted'}
                  {detail.zone_name ? ` • ${detail.zone_name}` : ''}
                  {detail.ward_number ? ` • Ward ${detail.ward_number} (${detail.ward_name})` : ''}
                </dd>
              </div>
              <div>
                <dt className="inline-flex items-center gap-1 font-semibold uppercase text-slate-400">
                  <MapPin className="h-3 w-3 text-rose-500" /> Landmark &amp; Coordinates
                </dt>
                <dd className="mt-1 text-slate-700">{detail.landmark || 'No landmark given'}</dd>
                {detail.latitude != null && detail.longitude != null && (
                  <dd className="mt-0.5 font-mono text-[11px] font-semibold text-slate-500">
                    {detail.latitude.toFixed(6)}, {detail.longitude.toFixed(6)}
                  </dd>
                )}
              </div>
            </dl>
          </section>

          {/* Assignment History */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <History className="h-4 w-4 text-command-600" />
              Assignment History ({detail.assignment_history.length})
            </h2>
            {detail.assignment_history.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No formal assignments logged yet.</p>
            ) : (
              <div className="mt-3 space-y-3">
                {detail.assignment_history.map((ah) => (
                  <div
                    key={ah.id}
                    className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="font-bold text-slate-900">
                      {ah.subdivision_name || 'Subdivision'}
                      {ah.local_team_name ? ` → ${ah.local_team_name}` : ''}
                    </div>
                    {ah.reason && <p className="mt-1 text-slate-600">{ah.reason}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span>By {ah.assigned_by_name || 'Officer'}</span>
                      <span>{formatDateTime(ah.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
