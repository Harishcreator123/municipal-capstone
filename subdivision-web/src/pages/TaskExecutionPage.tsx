import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileText,
  GitBranch,
  Loader2,
  MapPin,
  Navigation,
  Paperclip,
  PhoneCall,
  RefreshCw,
  Send,
  Siren,
  UploadCloud,
} from 'lucide-react';
import { PriorityBadge, SlaCountdown, StatusBadge, formatDateTime } from '../components/Badges';
import { FieldTaskMap } from '../components/FieldTaskMap';
import { api } from '../lib/api';
import type { AllowedTransition, ComplaintDetail, MediaStage } from '../types/api';

export function TaskExecutionPage() {
  const { id } = useParams<{ id: string }>();

  const [detail, setDetail] = useState<ComplaintDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // FSM status transition state
  const [selectedTransition, setSelectedTransition] = useState<AllowedTransition | null>(null);
  const [transitionReason, setTransitionReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Field evidence upload state
  const [uploadStage, setUploadStage] = useState<MediaStage>('COMPLETION');
  const [uploadingMedia, setUploadingMedia] = useState(false);

  // Verification report state
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [workSummary, setWorkSummary] = useState('');
  const [transitionOnSubmit, setTransitionOnSubmit] = useState(true);
  const [submittingReport, setSubmittingReport] = useState(false);

  const loadTask = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getTask(id);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load work order.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setBanner(null);
    setSelectedTransition(null);
    setTransitionReason('');
    loadTask();
  }, [id]);

  // Execute FSM transition (immediate when no reason needed, or via reason box when required/BLOCKED)
  const executeTransition = async (tr: AllowedTransition, reasonText?: string) => {
    if (!detail) return;
    const mustReason = tr.requires_reason || tr.to_status === 'BLOCKED';
    const cleanedReason = (reasonText ?? '').trim();
    if (mustReason && !cleanedReason) {
      setBanner({
        type: 'error',
        message: `A reason is mandatory when moving a task to ${tr.to_status.replace(/_/g, ' ')}.`,
      });
      return;
    }

    setBanner(null);
    setUpdatingStatus(true);
    try {
      const resp = await api.transitionStatus(detail.id, {
        to_status: tr.to_status,
        expected_version: detail.version,
        reason: cleanedReason || null,
      });
      setSelectedTransition(null);
      setTransitionReason('');
      setBanner({
        type: 'success',
        message: `Work order ${resp.ticket_no} updated to ${resp.status} (v${resp.version}).`,
      });
      await loadTask();
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update task status.',
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleFieldFileUpload = async (files: FileList | null) => {
    if (!detail || !files || files.length === 0) return;
    setBanner(null);
    setUploadingMedia(true);
    try {
      const fileArray = Array.from(files);
      for (const file of fileArray) {
        const uploaded = await api.uploadMedia(file, uploadStage, detail.id);
        await api.attachComplaintMedia(detail.id, {
          media_stage: uploaded.media_stage,
          storage_bucket: uploaded.storage_bucket,
          object_key: uploaded.object_key,
          file_name: uploaded.file_name,
          mime_type: uploaded.mime_type,
          file_size_bytes: uploaded.file_size_bytes,
          is_restricted: false,
        });
      }
      setBanner({
        type: 'success',
        message: `Uploaded & attached ${fileArray.length} ${uploadStage} proof file${
          fileArray.length === 1 ? '' : 's'
        } to ${detail.ticket_no}.`,
      });
      await loadTask();
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Evidence upload failed.',
      });
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleVerificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setBanner(null);
    setSubmittingReport(true);
    try {
      const resp = await api.submitVerificationReport(detail.id, {
        inspection_notes: inspectionNotes.trim() || null,
        work_summary: workSummary.trim(),
        transition_to_pending_verification: transitionOnSubmit,
        expected_version: detail.version,
      });
      setInspectionNotes('');
      setWorkSummary('');
      setBanner({
        type: 'success',
        message: `Verification report saved! Complaint status is now ${resp.complaint_status} (v${resp.complaint_version}).`,
      });
      await loadTask();
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Could not submit verification report.',
      });
    } finally {
      setSubmittingReport(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2.5 py-24 text-sm font-semibold text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin text-field-600" />
        Loading work order details...
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="mx-auto max-w-3xl py-8">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-field-700 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Work-Order Queue
        </Link>
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <span>{error || 'Work order not found.'}</span>
        </div>
      </div>
    );
  }

  const checklistEntries = Object.entries(detail.checklist_responses || {});
  const hasCompletionPhoto = detail.media.some((m) => m.media_stage === 'COMPLETION');
  const hasInspectionEvidence =
    detail.verification_reports.length > 0 ||
    detail.media.some((m) => m.media_stage === 'INSPECTION');
  const hasOfficialDoc = detail.media.some((m) => m.media_stage === 'OFFICIAL_DOC');

  // Surface latest Main Office rework remarks clearly when RETURNED_FOR_REWORK
  const latestReworkReport = detail.verification_reports.find(
    (vr) => vr.verification_status === 'RETURNED_FOR_REWORK' && vr.review_remarks
  );
  const latestReworkHistory = [...detail.status_history]
    .reverse()
    .find((sh) => sh.to_status === 'RETURNED_FOR_REWORK' && sh.reason);

  // Exclude PENDING_VERIFICATION from quick action buttons when user submits via verification report form (still keep visible if they want direct status check)
  const fieldTransitions = detail.allowed_transitions;

  const canSubmitVerification = ['IN_PROGRESS', 'ACCEPTED', 'RETURNED_FOR_REWORK'].includes(
    detail.status
  );
  const isSosMode = Boolean(detail.is_sos_mode);
  const isCriticalFastTrack =
    isSosMode || detail.priority_reason?.fast_track_tier === 'CRITICAL FAST-TRACK';
  const callbackPhone = detail.citizen_callback_phone || detail.citizen_phone;

  return (
    <div className="space-y-6">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-500 hover:text-field-700"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Work-Order Queue
        </Link>
        <button
          type="button"
          onClick={loadTask}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh (v{detail.version})
        </button>
      </div>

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
                    ? 'Immediate Citizen SOS Emergency — call reporter for exact on-site verification and mobilize crew.'
                    : 'Auto-escalated CRITICAL FAST-TRACK work order — prioritize immediate field response.'}
                </p>
                {detail.latitude != null && detail.longitude != null && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-red-100">
                    <span className="inline-flex items-center gap-1 font-mono font-bold">
                      <MapPin className="h-3.5 w-3.5" />
                      GPS: {detail.latitude.toFixed(6)}, {detail.longitude.toFixed(6)}
                    </span>
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${detail.latitude},${detail.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/25"
                    >
                      <Navigation className="h-3 w-3" />
                      Navigate to Live Pin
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
                  Call Citizen: <span className="font-mono">{callbackPhone}</span>
                </span>
              </a>
            )}
          </div>
        </section>
      )}

      {/* Main Office Rework Remarks Banner */}
      {detail.status === 'RETURNED_FOR_REWORK' && (
        <div className="flex items-start gap-3.5 rounded-2xl border-2 border-orange-400 bg-orange-50 p-5 text-orange-950 shadow-sm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-white">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold uppercase tracking-wide text-orange-900">
              Returned for Rework by Main Office
            </div>
            <p className="mt-1 text-sm font-semibold text-orange-950">
              {latestReworkReport?.review_remarks ||
                latestReworkHistory?.reason ||
                'Main Office requested additional field work or clearer completion proof before verification.'}
            </p>
            <p className="mt-1 text-xs text-orange-800">
              Click <strong>IN PROGRESS</strong> below, complete the required fix, upload updated
              proof, and resubmit your Verification Report.
            </p>
          </div>
        </div>
      )}

      {/* Action Feedback Banner */}
      {banner && (
        <div
          className={`flex items-start gap-2.5 rounded-2xl border p-4 text-sm font-semibold ${
            banner.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Work Order Header & FSM Field Actions */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-field-50 px-2.5 py-1 font-mono text-xs font-extrabold text-field-800 ring-1 ring-emerald-200">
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
              SLA Deadline:{' '}
              <span className="font-bold text-slate-800">{formatDateTime(detail.deadline_at)}</span>
            </div>
            <div>
              Category:{' '}
              <span className="font-bold text-slate-800">
                {detail.category_code} — {detail.category_name}
              </span>
            </div>
          </div>
        </div>

        {/* FSM Field Action Buttons */}
        <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-field-900">
              <GitBranch className="h-4 w-4 text-field-600" />
              Field Execution Actions (Optimistic Lock v{detail.version})
            </div>
            <span className="text-[11px] font-medium text-slate-500">
              Transitions enforced by FSM matrix
            </span>
          </div>

          {fieldTransitions.length === 0 ? (
            <p className="mt-2 text-xs text-slate-600">
              No direct field status transitions available while ticket is{' '}
              <strong>{detail.status}</strong>.
            </p>
          ) : (
            <>
              <div className="mt-3 flex flex-wrap gap-2.5">
                {fieldTransitions.map((tr) => {
                  const isBlocked = tr.to_status === 'BLOCKED';
                  const isSelected = selectedTransition?.to_status === tr.to_status;
                  const needsInput = tr.requires_reason || isBlocked;

                  return (
                    <button
                      key={tr.to_status}
                      type="button"
                      disabled={updatingStatus}
                      onClick={() => {
                        if (needsInput) {
                          setSelectedTransition(isSelected ? null : tr);
                        } else {
                          executeTransition(tr);
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-bold shadow-sm transition disabled:opacity-60 ${
                        isSelected
                          ? 'border-field-700 bg-field-700 text-white'
                          : isBlocked
                            ? 'border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100'
                            : tr.to_status === 'ACCEPTED' || tr.to_status === 'IN_PROGRESS'
                              ? 'border-field-600 bg-field-600 text-white hover:bg-field-700'
                              : 'border-slate-300 bg-white text-slate-800 hover:border-field-600 hover:bg-field-50'
                      }`}
                    >
                      <span>Move to {tr.to_status.replace(/_/g, ' ')}</span>
                      {needsInput && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            isSelected ? 'bg-white/20 text-white' : 'bg-white/80 text-slate-700'
                          }`}
                        >
                          Reason Required
                        </span>
                      )}
                      {tr.requires_proof_check && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            isSelected ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'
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
                  onSubmit={(e) => {
                    e.preventDefault();
                    executeTransition(selectedTransition, transitionReason);
                  }}
                  className="mt-4 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end"
                >
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-slate-700">
                      Mandatory Reason for {selectedTransition.to_status.replace(/_/g, ' ')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={transitionReason}
                      onChange={(e) => setTransitionReason(e.target.value)}
                      placeholder={
                        selectedTransition.to_status === 'BLOCKED'
                          ? 'e.g. Awaiting utility power shutoff or heavy crane clearance'
                          : 'Provide clear field remarks for this status change...'
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-field-600"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={updatingStatus}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-field-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-field-800 disabled:opacity-60"
                    >
                      {updatingStatus ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      Confirm Update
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

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: Proof Uploader, Verification Report Form, Media Gallery */}
        <div className="space-y-6 lg:col-span-7">
          {/* Inspection & Completion Evidence Uploader */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
                <Camera className="h-4 w-4 text-field-600" />
                1. Upload Inspection &amp; Completion Proof
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                {detail.requires_completion_photo && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 ${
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
                    className={`rounded-full px-2.5 py-0.5 ${
                      hasInspectionEvidence
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {hasInspectionEvidence ? '✓' : '•'} Inspection Report
                  </span>
                )}
                {detail.requires_official_doc && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 ${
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

            <div className="mt-4 flex flex-wrap gap-2">
              {(['INSPECTION', 'COMPLETION', 'OFFICIAL_DOC'] as MediaStage[]).map((stage) => (
                <button
                  key={stage}
                  type="button"
                  onClick={() => setUploadStage(stage)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    uploadStage === stage
                      ? 'border-field-600 bg-field-600 text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  Stage: {stage}
                </button>
              ))}
            </div>

            <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 px-6 py-7 text-center transition hover:border-field-600 hover:bg-emerald-50">
              {uploadingMedia ? (
                <Loader2 className="h-8 w-8 animate-spin text-field-600" />
              ) : (
                <UploadCloud className="h-8 w-8 text-field-600" />
              )}
              <div className="mt-2 text-sm font-bold text-slate-800">
                {uploadingMedia
                  ? `Uploading & attaching ${uploadStage} proof...`
                  : `Click to upload ${uploadStage} photo / document`}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Uploads to <code className="font-mono">/api/media/upload</code> &amp; attaches via{' '}
                <code className="font-mono">/api/complaints/{detail.id.slice(0, 8)}.../media</code>
              </div>
              <input
                type="file"
                multiple
                disabled={uploadingMedia}
                accept="image/*,video/*,.pdf"
                onChange={(e) => {
                  handleFieldFileUpload(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
          </section>

          {/* Submit Resolution & Verification Report Form */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <ClipboardCheck className="h-5 w-5 text-field-600" />
              2. Submit Resolution &amp; Verification Report
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Record field inspection findings and completed work summary. When transitioning to{' '}
              <strong>PENDING_VERIFICATION</strong>, required proof artifacts above must be attached
              first.
            </p>

            {!canSubmitVerification && detail.status === 'ASSIGNED' && (
              <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs font-semibold text-blue-900">
                Accept this work order and move it to <strong>IN PROGRESS</strong> first before
                transitioning to <strong>PENDING_VERIFICATION</strong>.
              </div>
            )}

            <form onSubmit={handleVerificationSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Field Inspection Notes
                </label>
                <textarea
                  rows={2}
                  value={inspectionNotes}
                  onChange={(e) => setInspectionNotes(e.target.value)}
                  placeholder="Describe site findings, root cause, valve/pole identifiers, or safety checks..."
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-field-600 focus:ring-2 focus:ring-field-600/20"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Work Completed Summary *
                </label>
                <textarea
                  required
                  minLength={5}
                  rows={3}
                  value={workSummary}
                  onChange={(e) => setWorkSummary(e.target.value)}
                  placeholder="Summarize repair work executed, materials replaced, sanitization completed, and restoration verified..."
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-field-600 focus:ring-2 focus:ring-field-600/20"
                />
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={transitionOnSubmit}
                  onChange={(e) => setTransitionOnSubmit(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-field-600"
                />
                Transition status to PENDING_VERIFICATION upon submission (requires IN_PROGRESS +
                proof)
              </label>

              <button
                type="submit"
                disabled={submittingReport}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-field-700 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-field-800 disabled:opacity-60"
              >
                {submittingReport ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ClipboardCheck className="h-4 w-4" />
                )}
                {submittingReport
                  ? 'Submitting Report...'
                  : 'Submit Verification Report for Main Office Review'}
              </button>
            </form>
          </section>

          {/* Attached Media Gallery */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Paperclip className="h-4 w-4 text-field-600" />
              Attached Media Gallery ({detail.media.length})
            </h2>
            {detail.media.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No citizen or field media attached yet.</p>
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
                            alt={m.file_name || 'Media'}
                            className="h-40 w-full object-cover"
                          />
                        </a>
                      ) : isVid ? (
                        <video src={m.preview_url} controls className="h-40 w-full bg-black" />
                      ) : (
                        <div className="flex h-28 items-center justify-center bg-emerald-50 text-emerald-700">
                          <FileText className="h-9 w-9" />
                        </div>
                      )}
                      <div className="p-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                            {m.media_stage}
                          </span>
                          <a
                            href={m.preview_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-field-700 hover:underline"
                          >
                            Open <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                        <div className="mt-1 truncate font-bold text-slate-800">
                          {m.file_name || m.object_key}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatDateTime(m.created_at)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Cols: Site Pin Map, Checklist Responses, Previous Reports & Timeline */}
        <div className="space-y-6 lg:col-span-5">
          {/* Site Location Map */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <MapPin className="h-4 w-4 text-rose-600" />
                Field Site Location
              </h2>
              {detail.latitude != null && detail.longitude != null && (
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${detail.latitude},${detail.longitude}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-field-50 px-2.5 py-1 text-[11px] font-bold text-field-800 ring-1 ring-emerald-200 hover:bg-field-100"
                >
                  <Navigation className="h-3 w-3" />
                  Directions
                </a>
              )}
            </div>

            <div className="mt-2 text-xs text-slate-700">
              <div className="font-bold">
                {detail.ward_number ? `Ward ${detail.ward_number} — ${detail.ward_name}` : detail.municipality_name}
              </div>
              {detail.landmark && <p className="mt-0.5 text-slate-600">{detail.landmark}</p>}
              {detail.latitude != null && detail.longitude != null && (
                <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                  {detail.latitude.toFixed(6)}, {detail.longitude.toFixed(6)}
                </p>
              )}
              {callbackPhone && (
                <div className="mt-2">
                  <a
                    href={`tel:${callbackPhone.replace(/[^+\d]/g, '')}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 font-mono text-xs font-extrabold text-red-800 ring-1 ring-red-200 hover:bg-red-100"
                  >
                    <PhoneCall className="h-3.5 w-3.5" />
                    {detail.citizen_callback_phone ? 'SOS Callback: ' : 'Reporter: '}
                    {callbackPhone}
                  </a>
                </div>
              )}
            </div>

            {detail.latitude != null && detail.longitude != null ? (
              <div className="mt-3">
                <FieldTaskMap tasks={[detail]} heightClass="h-56" showLegend={false} />
              </div>
            ) : (
              <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
                No GPS coordinates pinned. Use the landmark above to locate the site.
              </p>
            )}
          </section>

          {/* Intake Checklist Responses */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Citizen Diagnostic Checklist</h2>
            {checklistEntries.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No checklist answers provided.</p>
            ) : (
              <div className="mt-3 space-y-2">
                {checklistEntries.map(([k, v]) => (
                  <div
                    key={k}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-600">{k.replace(/_/g, ' ')}</span>
                    <span className="rounded bg-white px-2 py-0.5 font-bold text-slate-900 ring-1 ring-slate-200">
                      {typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Past Verification Reports */}
          {detail.verification_reports.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-bold text-slate-900">
                Submitted Verification Reports ({detail.verification_reports.length})
              </h2>
              <div className="mt-3 space-y-3">
                {detail.verification_reports.map((vr) => (
                  <div
                    key={vr.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <StatusBadge status={vr.verification_status} />
                      <span className="text-[11px] text-slate-400">
                        {formatDateTime(vr.created_at)}
                      </span>
                    </div>
                    <p className="mt-2 font-medium text-slate-800">{vr.work_summary}</p>
                    {vr.review_remarks && (
                      <p className="mt-1.5 rounded-lg bg-orange-50 px-2.5 py-1.5 font-semibold text-orange-900 ring-1 ring-orange-200">
                        Main Office: {vr.review_remarks}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Status History */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Clock className="h-4 w-4 text-field-600" />
              Activity Log ({detail.status_history.length})
            </h2>
            <ol className="mt-3 space-y-3.5 border-l-2 border-slate-200 pl-4">
              {detail.status_history.map((item) => (
                <li key={item.id} className="relative text-xs">
                  <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-field-600 ring-4 ring-white" />
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={item.to_status} />
                    <span className="text-[10px] text-slate-400">
                      {formatDateTime(item.created_at)}
                    </span>
                  </div>
                  {item.reason && <p className="mt-1 text-slate-700">{item.reason}</p>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}
