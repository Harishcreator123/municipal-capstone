import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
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
  ImageOff,
  Loader2,
  MapPin,
  Navigation,
  Paperclip,
  PauseCircle,
  PhoneCall,
  RefreshCw,
  Send,
  ShieldCheck,
  Siren,
  UploadCloud,
  Users,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  PriorityBadge,
  SlaCountdown,
  StatusBadge,
  formatDateTime,
  getStatusLabel,
} from '../components/Badges';
import { FieldTaskMap } from '../components/FieldTaskMap';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type {
  AllowedTransition,
  ComplaintDetail,
  ComplaintMediaItem,
  LocalTeam,
  MediaStage,
} from '../types/api';

const STRUCTURED_BLOCKER_REASONS = [
  'Awaiting Electricity Board (TNEB) Power Shutdown',
  'Awaiting Heavy Machinery (JCB / Super Sucker / Crane)',
  'Road-Cutting / Traffic Police Permission Pending',
  'Spare Parts / Pipe Material Procurement',
  'Private Property Access Denied / Legal Stay',
  'Other Field Dependency (Specify)',
] as const;

const OTHER_BLOCKER_OPTION = 'Other Field Dependency (Specify)';

function readDeviceGeoPosition(): Promise<{
  capture_lat: number;
  capture_lng: number;
  captured_at: string;
} | null> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          capture_lat: Number(pos.coords.latitude.toFixed(6)),
          capture_lng: Number(pos.coords.longitude.toFixed(6)),
          captured_at: new Date(pos.timestamp || Date.now()).toISOString(),
        });
      },
      () => {
        // Permission denied or unavailable — upload proceeds cleanly without GPS stamp
        resolve(null);
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 60000 }
    );
  });
}

function FieldMediaCard({
  media,
  onOpenLightbox,
}: {
  media: ComplaintMediaItem;
  onOpenLightbox: (m: ComplaintMediaItem) => void;
}) {
  const [broken, setBroken] = useState(false);
  const isImg = Boolean(media.mime_type?.startsWith('image/'));
  const isVid = Boolean(media.mime_type?.startsWith('video/'));
  const hasGeo = media.capture_lat != null && media.capture_lng != null;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
      {isImg ? (
        broken ? (
          <div className="flex h-40 flex-col items-center justify-center gap-1.5 bg-slate-100 px-3 text-center text-slate-500">
            <ImageOff className="h-7 w-7 text-slate-400" />
            <span className="text-[11px] font-bold text-slate-600">Image preview unavailable</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenLightbox(media)}
            className="group relative block w-full overflow-hidden bg-slate-200 focus:outline-none"
          >
            <img
              src={media.preview_url}
              alt={media.file_name || 'Field evidence'}
              onError={() => setBroken(true)}
              className="h-40 w-full object-cover transition group-hover:scale-[1.02]"
            />
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2 py-1 text-[10px] font-bold text-white opacity-0 transition group-hover:opacity-100">
              <ZoomIn className="h-3 w-3" />
              Preview
            </span>
          </button>
        )
      ) : isVid ? (
        <video src={media.preview_url} controls className="h-40 w-full bg-black" />
      ) : (
        <div className="flex h-28 items-center justify-center bg-emerald-50 text-emerald-700">
          <FileText className="h-9 w-9" />
        </div>
      )}

      <div className="space-y-1.5 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
            {media.media_stage.replace(/_/g, ' ')}
          </span>
          <a
            href={media.preview_url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-field-700 hover:underline"
          >
            Open <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        {hasGeo && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[10px] text-emerald-900">
            <div className="inline-flex items-center gap-1 font-extrabold text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Geo-Tagged On-Site Proof
            </div>
            <div className="mt-0.5 font-mono text-[10px] text-emerald-800/90">
              {media.capture_lat!.toFixed(5)}, {media.capture_lng!.toFixed(5)}
              {media.captured_at ? ` • ${formatDateTime(media.captured_at)}` : ''}
            </div>
          </div>
        )}

        <div className="truncate font-bold text-slate-800">
          {media.file_name || media.object_key}
        </div>
        <div className="text-[11px] text-slate-500">{formatDateTime(media.created_at)}</div>
      </div>
    </div>
  );
}

export function TaskExecutionPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const { user } = useAuth();

  const isSubdivisionSupervisor =
    user?.role === 'SUBDIVISION' || user?.role === 'SYSTEM_ADMIN';
  const isLocalTeam = user?.role === 'LOCAL_TEAM';

  const [detail, setDetail] = useState<ComplaintDetail | null>(null);
  const [localTeams, setLocalTeams] = useState<LocalTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Local Field Crew Assignment / Dispatch state (SUBDIVISION only)
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [dispatchInstructions, setDispatchInstructions] = useState('');
  const [assigningCrew, setAssigningCrew] = useState(false);

  // Field status transition state (+ structured BLOCKED hold reason)
  const [selectedTransition, setSelectedTransition] = useState<AllowedTransition | null>(null);
  const [blockerCategory, setBlockerCategory] = useState<string>('');
  const [otherBlockerDetail, setOtherBlockerDetail] = useState('');
  const [transitionReason, setTransitionReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Field evidence upload state (+ mobile camera GPS capture)
  const [uploadStage, setUploadStage] = useState<MediaStage>('COMPLETION');
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [capturingGeo, setCapturingGeo] = useState(false);

  // Verification report state
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [workSummary, setWorkSummary] = useState('');
  const [transitionOnSubmit, setTransitionOnSubmit] = useState(true);
  const [submittingReport, setSubmittingReport] = useState(false);

  // Media Lightbox Modal
  const [lightboxMedia, setLightboxMedia] = useState<ComplaintMediaItem | null>(null);

  const loadTask = async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const data = await api.getTask(id);
      setDetail(data);
      setSelectedTeamId(data.assigned_team_id != null ? String(data.assigned_team_id) : '');

      if (isSubdivisionSupervisor) {
        api
          .getLocalTeams()
          .then(setLocalTeams)
          .catch(() => setLocalTeams([]));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load work order.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setBanner(null);
    setSelectedTransition(null);
    setBlockerCategory('');
    setOtherBlockerDetail('');
    setTransitionReason('');
    loadTask();
  }, [id, isSubdivisionSupervisor]);

  // Support deep-link scroll to #proof-upload (e.g., from LOCAL_TEAM mobile card)
  useEffect(() => {
    if (!loading && location.hash === '#proof-upload') {
      const target = document.getElementById('proof-upload');
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }, [loading, location.hash]);

  useEffect(() => {
    if (!lightboxMedia) return;
    const onKey = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') setLightboxMedia(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightboxMedia]);

  const handleAssignCrewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !selectedTeamId) return;
    setBanner(null);
    setAssigningCrew(true);
    try {
      const resp = await api.assignLocalTeam(detail.id, {
        local_team_id: Number(selectedTeamId),
        instructions: dispatchInstructions.trim() || null,
        expected_version: detail.version,
      });
      setDispatchInstructions('');
      setBanner({
        type: 'success',
        message: resp.is_reassignment
          ? `Field crew reassigned to ${resp.complaint.assigned_team_name}.`
          : `Work order dispatched to ${resp.complaint.assigned_team_name}.`,
      });
      await loadTask();
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to assign local field crew.',
      });
    } finally {
      setAssigningCrew(false);
    }
  };

  // Execute status transition (with structured blocker reason when moving to BLOCKED)
  const executeTransition = async (
    tr: AllowedTransition,
    opts?: { reasonText?: string; blockerReasonText?: string | null }
  ) => {
    if (!detail) return;
    const isBlocked = tr.to_status === 'BLOCKED';
    const mustReason = tr.requires_reason || isBlocked;
    const cleanedReason = (opts?.reasonText ?? '').trim();
    const cleanedBlocker = (opts?.blockerReasonText ?? '').trim() || null;

    if (isBlocked && !cleanedBlocker) {
      setBanner({
        type: 'error',
        message: 'Please select a Blocker / Hold Reason before placing this work order on hold.',
      });
      return;
    }
    if (mustReason && !cleanedReason) {
      setBanner({
        type: 'error',
        message: `Please enter short remarks before moving to ${getStatusLabel(tr.to_status)}.`,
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
        blocker_reason: isBlocked ? cleanedBlocker : null,
      });
      setSelectedTransition(null);
      setBlockerCategory('');
      setOtherBlockerDetail('');
      setTransitionReason('');
      setBanner({
        type: 'success',
        message: `Work order ${resp.ticket_no} updated to ${getStatusLabel(resp.status)}.`,
      });
      await loadTask();
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update work order status.',
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleFieldFileUpload = async (files: FileList | null, attemptGeoStamp: boolean) => {
    if (!detail || !files || files.length === 0) return;
    setBanner(null);
    setUploadingMedia(true);
    try {
      let geoStamp: { capture_lat: number; capture_lng: number; captured_at: string } | null = null;
      if (attemptGeoStamp) {
        setCapturingGeo(true);
        geoStamp = await readDeviceGeoPosition();
        setCapturingGeo(false);
      }

      const fileArray = Array.from(files);
      for (const file of fileArray) {
        const uploaded = await api.uploadMedia(file, uploadStage, detail.id, geoStamp);
        await api.attachComplaintMedia(detail.id, {
          media_stage: uploaded.media_stage,
          storage_bucket: uploaded.storage_bucket,
          object_key: uploaded.object_key,
          file_name: uploaded.file_name,
          mime_type: uploaded.mime_type,
          file_size_bytes: uploaded.file_size_bytes,
          is_restricted: false,
          capture_lat: uploaded.capture_lat ?? geoStamp?.capture_lat ?? null,
          capture_lng: uploaded.capture_lng ?? geoStamp?.capture_lng ?? null,
          captured_at: uploaded.captured_at ?? geoStamp?.captured_at ?? null,
        });
      }
      setBanner({
        type: 'success',
        message: `Uploaded ${fileArray.length} ${uploadStage.replace(/_/g, ' ').toLowerCase()} proof file${
          fileArray.length === 1 ? '' : 's'
        } to secure municipal evidence storage${
          geoStamp ? ' with verified on-site GPS geo-stamp.' : '.'
        }`,
      });
      await loadTask();
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Evidence upload failed.',
      });
    } finally {
      setCapturingGeo(false);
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
        message: `Completion report submitted! Current status: ${getStatusLabel(
          resp.complaint_status
        )} (awaiting Main Office Level 1 Check).`,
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

  const checklistEntries = Object.entries(detail.checklist_responses || {}).filter(
    ([, val]) => val !== null && val !== undefined && !(typeof val === 'string' && val.trim() === '')
  );
  const hasCompletionPhoto = detail.media.some((m) => m.media_stage === 'COMPLETION');
  const hasInspectionEvidence =
    detail.verification_reports.length > 0 ||
    detail.media.some((m) => m.media_stage === 'INSPECTION');
  const hasOfficialDoc = detail.media.some((m) => m.media_stage === 'OFFICIAL_DOC');

  const latestReworkReport = detail.verification_reports.find(
    (vr) => vr.verification_status === 'RETURNED_FOR_REWORK' && vr.review_remarks
  );
  const latestReworkHistory = [...detail.status_history]
    .reverse()
    .find((sh) => sh.to_status === 'RETURNED_FOR_REWORK' && sh.reason);

  // Enforce two-level verification: neither SUBDIVISION nor LOCAL_TEAM can skip directly to VERIFIED/CLOSED
  const fieldTransitions = detail.allowed_transitions.filter(
    (tr) => !['VERIFIED', 'AWAITING_CITIZEN_CONFIRMATION', 'CLOSED'].includes(tr.to_status)
  );
  const acceptTransition = fieldTransitions.find((tr) => tr.to_status === 'ACCEPTED');

  const canSubmitVerification = ['IN_PROGRESS', 'ACCEPTED', 'RETURNED_FOR_REWORK'].includes(
    detail.status
  );
  const canDispatchCrew =
    isSubdivisionSupervisor &&
    !['PENDING_VERIFICATION', 'VERIFIED', 'AWAITING_CITIZEN_CONFIRMATION', 'CLOSED', 'CANCELLED', 'DUPLICATE_LINKED'].includes(
      detail.status
    );

  const isSosMode = Boolean(detail.is_sos_mode);
  const isCriticalFastTrack =
    isSosMode || detail.priority_reason?.fast_track_tier === 'CRITICAL FAST-TRACK';
  const callbackPhone = detail.citizen_callback_phone || detail.citizen_phone;
  const mapsDirectionsUrl =
    detail.latitude != null && detail.longitude != null
      ? `https://www.google.com/maps/dir/?api=1&destination=${detail.latitude},${detail.longitude}`
      : null;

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
          Refresh
        </button>
      </div>

      {/* LOCAL_TEAM Mobile-First Quick Action Bar (Large min-h-[44px] Tap Targets) */}
      {isLocalTeam && (
        <section className="calm-card p-4">
          <div className="mb-2.5 text-[11px] font-extrabold uppercase tracking-wider text-[#158068]">
            Field Crew Quick Actions
          </div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {mapsDirectionsUrl && (
              <a
                href={mapsDirectionsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#C6E0D1] bg-[#EDF6F1] px-3 py-2.5 text-xs font-extrabold text-[#2D6A4F] shadow-sm transition hover:bg-[#dfefe6]"
              >
                <Navigation className="h-4 w-4 text-[#2D6A4F]" />
                Google Maps Directions
              </a>
            )}
            {callbackPhone && (
              <a
                href={`tel:${callbackPhone.replace(/[^+\d]/g, '')}`}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#E8C9C4] bg-[#FBF0EE] px-3 py-2.5 text-xs font-extrabold text-[#9A3D3D] shadow-sm transition hover:bg-[#f5e1dd]"
              >
                <PhoneCall className="h-4 w-4 text-[#9A3D3D]" />
                Call Citizen
              </a>
            )}
            {acceptTransition && (
              <button
                type="button"
                disabled={updatingStatus}
                onClick={() => executeTransition(acceptTransition)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#158068] px-3 py-2.5 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#0D9488] disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4" />
                Accept Task
              </button>
            )}
            <a
              href="#proof-upload"
              onClick={() => setUploadStage('COMPLETION')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#CED5EB] bg-[#EFF1F9] px-3 py-2.5 text-xs font-extrabold text-[#3F4E87] shadow-sm transition hover:bg-[#e4e8f5]"
            >
              <Camera className="h-4 w-4 text-[#3F4E87]" />
              Upload Completion Photo
            </a>
          </div>
        </section>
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
                      href={mapsDirectionsUrl || '#'}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-white/25"
                    >
                      <Navigation className="h-3 w-3" />
                      Google Maps Directions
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

      {/* Active Field Hold Banner (Calm Amber-Sand Notice when status === BLOCKED) */}
      {detail.status === 'BLOCKED' && (
        <div className="flex items-start gap-3.5 rounded-2xl border border-[#EAD6AE] bg-[#FBF5E8] p-5 text-[#8A5A12] shadow-calm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#EAD6AE] bg-white text-[#8A5A12]">
            <PauseCircle className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold uppercase tracking-wide text-[#8A5A12]">
              Field Hold Active — Main Office Alerted
            </div>
            <p className="mt-1 text-sm font-bold text-[#0D2420]">
              {detail.blocker_reason || 'External field dependency hold recorded.'}
            </p>
            <p className="mt-1 text-xs text-[#8A5A12]">
              Once the dependency is cleared, click <strong>Move to In Progress</strong> below to
              resume field work.
            </p>
          </div>
        </div>
      )}

      {/* Main Office Rework Remarks Banner */}
      {detail.status === 'RETURNED_FOR_REWORK' && (
        <div className="flex items-start gap-3.5 rounded-2xl border border-[#E8C9C4] bg-[#FBF0EE] p-5 text-[#9A3D3D] shadow-calm">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E8C9C4] bg-white text-[#9A3D3D]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold uppercase tracking-wide text-[#9A3D3D]">
              Returned for Rework by Main Office
            </div>
            <p className="mt-1 text-sm font-semibold text-[#0D2420]">
              {latestReworkReport?.review_remarks ||
                latestReworkHistory?.reason ||
                'Main Office requested additional field work or clearer completion proof before verification.'}
            </p>
            <p className="mt-1 text-xs text-[#9A3D3D]">
              Click <strong>Move to In Progress</strong> below, complete the required fix, upload
              updated proof, and resubmit your Completion Report.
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

      {/* Work Order Header, Subdivision Crew Dispatch Card, & Field Execution Actions */}
      <section className="calm-card p-6">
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
            <div>
              Assigned Crew:{' '}
              <span className="font-bold text-slate-800">
                {detail.assigned_team_name || 'Unassigned (Subdivision Pool)'}
              </span>
            </div>
          </div>
        </div>

        {/* Assign / Dispatch Local Field Crew Card (SUBDIVISION ONLY — Calm Slate-Indigo Tint) */}
        {isSubdivisionSupervisor && (
          <div className="mt-6 rounded-2xl border border-[#CED5EB] bg-[#EFF1F9]/65 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-[#3F4E87]">
                <Users className="h-4 w-4 text-[#3F4E87]" />
                Assign / Dispatch Local Field Crew
              </div>
              <span className="text-[11px] font-semibold text-[#3F4E87]">
                Current Crew: <strong>{detail.assigned_team_name || 'Not assigned yet'}</strong>
              </span>
            </div>

            {!canDispatchCrew ? (
              <p className="mt-2 text-xs text-slate-600">
                Crew assignment is locked while the ticket is{' '}
                <strong>{getStatusLabel(detail.status)}</strong>.
              </p>
            ) : (
              <form
                onSubmit={handleAssignCrewSubmit}
                className="mt-3 grid gap-3 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-700">
                    Active Field Crew in Your Subdivision *
                  </label>
                  <select
                    required
                    value={selectedTeamId}
                    onChange={(e) => setSelectedTeamId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-field-600"
                  >
                    <option value="">
                      {localTeams.length > 0
                        ? 'Select a local field crew...'
                        : 'No active crews configured for this subdivision'}
                    </option>
                    {localTeams.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name}
                        {team.specialty ? ` — ${team.specialty}` : ''} (
                        {team.open_tasks_count ?? 0} active)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-bold uppercase tracking-wide text-slate-700">
                    Dispatch Instructions for Crew (Optional)
                  </label>
                  <input
                    type="text"
                    value={dispatchInstructions}
                    onChange={(e) => setDispatchInstructions(e.target.value)}
                    placeholder="e.g. Carry 6-inch pipe collar & safety cones"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs outline-none focus:border-field-600"
                  />
                </div>

                <div className="sm:col-span-3">
                  <button
                    type="submit"
                    disabled={assigningCrew || !selectedTeamId}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {assigningCrew ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Users className="h-3.5 w-3.5" />
                    )}
                    {assigningCrew
                      ? 'Saving...'
                      : detail.assigned_team_id
                        ? 'Reassign Crew'
                        : 'Assign Crew'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Field Execution Actions */}
        <div className="mt-5 rounded-2xl border border-[#C6E0D1] bg-[#EDF6F1]/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-field-900">
              <GitBranch className="h-4 w-4 text-field-600" />
              Field Execution Actions
            </div>
            <span className="text-[11px] font-medium text-slate-500">
              Completion reports go to Main Office for Level 1 Check
            </span>
          </div>

          {fieldTransitions.length === 0 ? (
            <p className="mt-2 text-xs text-slate-600">
              No field status changes are available while this work order is{' '}
              <strong>{getStatusLabel(detail.status)}</strong>.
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
                          setBlockerCategory('');
                          setOtherBlockerDetail('');
                          setTransitionReason('');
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
                      <span>Move to {getStatusLabel(tr.to_status)}</span>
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
                          Proof Required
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
                    const isBlocked = selectedTransition.to_status === 'BLOCKED';
                    const resolvedBlocker = isBlocked
                      ? blockerCategory === OTHER_BLOCKER_OPTION
                        ? otherBlockerDetail.trim()
                        : blockerCategory
                      : null;
                    executeTransition(selectedTransition, {
                      reasonText: transitionReason,
                      blockerReasonText: resolvedBlocker,
                    });
                  }}
                  className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                >
                  {selectedTransition.to_status === 'BLOCKED' && (
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-rose-900">
                        <PauseCircle className="h-4 w-4 text-rose-600" />
                        Structured Field Hold — Alerts Main Office Immediately
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-700">
                          Blocker / Hold Reason *
                        </label>
                        <select
                          required
                          value={blockerCategory}
                          onChange={(e) => setBlockerCategory(e.target.value)}
                          className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-rose-600"
                        >
                          <option value="">Select hold dependency reason...</option>
                          {STRUCTURED_BLOCKER_REASONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>

                      {blockerCategory === OTHER_BLOCKER_OPTION && (
                        <div>
                          <label className="block text-xs font-bold text-slate-700">
                            Specify Other Field Dependency *
                          </label>
                          <input
                            type="text"
                            required
                            minLength={4}
                            value={otherBlockerDetail}
                            onChange={(e) => setOtherBlockerDetail(e.target.value)}
                            placeholder="Describe the exact dependency blocking work..."
                            className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-rose-600"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-bold text-slate-700">
                      {selectedTransition.to_status === 'BLOCKED'
                        ? 'Short Field Remarks (Required) *'
                        : `Remarks for ${getStatusLabel(selectedTransition.to_status)} *`}
                    </label>
                    <input
                      type="text"
                      required
                      value={transitionReason}
                      onChange={(e) => setTransitionReason(e.target.value)}
                      placeholder={
                        selectedTransition.to_status === 'BLOCKED'
                          ? 'e.g. TNEB shutdown request ref #4821 logged; expected clearance by 10 AM'
                          : 'Provide clear field remarks for this status change...'
                      }
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-field-600"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="submit"
                      disabled={updatingStatus}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white shadow-sm disabled:opacity-60 ${
                        selectedTransition.to_status === 'BLOCKED'
                          ? 'bg-rose-600 hover:bg-rose-700'
                          : 'bg-field-700 hover:bg-field-800'
                      }`}
                    >
                      {updatingStatus ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      {selectedTransition.to_status === 'BLOCKED'
                        ? 'Place on Hold & Alert Main Office'
                        : 'Confirm Update'}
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
          {/* Inspection & Completion Evidence Uploader with Mobile Camera + GPS Geo-Stamp */}
          <section
            id="proof-upload"
            className="scroll-mt-20 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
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
              {(
                [
                  { id: 'COMPLETION', label: 'Stage: Completion Proof' },
                  { id: 'INSPECTION', label: 'Stage: Site Inspection' },
                  { id: 'OFFICIAL_DOC', label: 'Stage: Official Document' },
                ] as Array<{ id: MediaStage; label: string }>
              ).map((stage) => (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setUploadStage(stage.id)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    uploadStage === stage.id
                      ? 'border-field-600 bg-field-600 text-white shadow-sm'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {stage.label}
                </button>
              ))}
            </div>

            {/* Dual Upload Controls: Mobile Camera Capture + Standard Device File Picker */}
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-emerald-400 bg-emerald-50 px-4 py-6 text-center shadow-sm transition hover:bg-emerald-100">
                {uploadingMedia ? (
                  <Loader2 className="h-7 w-7 animate-spin text-field-700" />
                ) : (
                  <Camera className="h-7 w-7 text-field-700" />
                )}
                <div className="mt-2 text-xs font-extrabold text-field-950">
                  {capturingGeo
                    ? 'Acquiring on-site GPS...'
                    : uploadingMedia
                      ? 'Uploading photo...'
                      : 'Take On-Site Photo (Camera + GPS)'}
                </div>
                <div className="mt-1 text-[11px] text-emerald-800">
                  Auto-attaches GPS geo-stamp &amp; time
                </div>
                <input
                  type="file"
                  disabled={uploadingMedia}
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    handleFieldFileUpload(e.target.files, true);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>

              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center transition hover:border-field-600 hover:bg-emerald-50/40">
                {uploadingMedia ? (
                  <Loader2 className="h-7 w-7 animate-spin text-field-600" />
                ) : (
                  <UploadCloud className="h-7 w-7 text-slate-600" />
                )}
                <div className="mt-2 text-xs font-extrabold text-slate-800">
                  {uploadingMedia ? 'Uploading file...' : 'Choose Photo / Video / PDF'}
                </div>
                <div className="mt-1 text-[11px] text-slate-500">
                  Uploaded to secure municipal evidence storage
                </div>
                <input
                  type="file"
                  multiple
                  disabled={uploadingMedia}
                  accept="image/*,video/*,.pdf"
                  onChange={(e) => {
                    handleFieldFileUpload(e.target.files, uploadStage === 'COMPLETION');
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </label>
            </div>
            <p className="mt-2.5 text-[11px] text-slate-500">
              All uploaded files are stored in secure municipal evidence storage. When location
              permission is enabled, photos receive a verified <strong>Geo-Tagged On-Site Proof</strong>{' '}
              badge for Main Office review.
            </p>
          </section>

          {/* Submit Resolution & Verification Report Form */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <ClipboardCheck className="h-5 w-5 text-field-600" />
              2. Submit Resolution &amp; Verification Report
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Record field inspection findings and completed work summary. Submitting moves the
              ticket to <strong>Submitted for Review</strong> for Main Office Level 1 Check.
            </p>

            {!canSubmitVerification && detail.status === 'ASSIGNED' && (
              <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs font-semibold text-blue-900">
                Accept this work order and move it to <strong>In Progress</strong> first before
                submitting it for Main Office review.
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
                Move status to Submitted for Review upon submission (requires In Progress &amp;
                required proof)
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
                  : 'Submit Completion Report for Main Office Review'}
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
                {detail.media.map((m) => (
                  <FieldMediaCard key={m.id} media={m} onOpenLightbox={setLightboxMedia} />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Cols: Site Pin Map, Checklist Responses, Previous Reports & Activity Log */}
        <div className="space-y-6 lg:col-span-5">
          {/* Site Location Map */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <MapPin className="h-4 w-4 text-rose-600" />
                Field Site Location
              </h2>
              {mapsDirectionsUrl && (
                <a
                  href={mapsDirectionsUrl}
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
                {detail.ward_number
                  ? `Ward ${detail.ward_number} — ${detail.ward_name}`
                  : detail.municipality_name}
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
            <h2 className="text-sm font-bold text-slate-900">Citizen Intake Details</h2>
            {checklistEntries.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">No extra intake details provided.</p>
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

          {/* Activity Log (with Supervisor Name & Timestamps for Status & Crew Dispatch) */}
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
                  {item.changed_by_name && (
                    <div className="mt-0.5 text-[10px] font-medium text-slate-400">
                      By {item.changed_by_name}
                      {item.changed_role ? ` (${item.changed_role.replace(/_/g, ' ')})` : ''}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      {/* Media Preview Lightbox Modal */}
      {lightboxMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
          onClick={() => setLightboxMedia(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5 text-white">
              <div className="flex min-w-0 items-center gap-2">
                <span className="rounded-md bg-field-600 px-2 py-0.5 text-[10px] font-extrabold uppercase">
                  {lightboxMedia.media_stage.replace(/_/g, ' ')}
                </span>
                <span className="truncate text-xs font-bold">
                  {lightboxMedia.file_name || lightboxMedia.object_key}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLightboxMedia(null)}
                className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto bg-black p-4">
              <img
                src={lightboxMedia.preview_url}
                alt={lightboxMedia.file_name || 'Field evidence'}
                className="max-h-[72vh] max-w-full rounded-xl object-contain"
              />
            </div>
            {lightboxMedia.capture_lat != null && lightboxMedia.capture_lng != null && (
              <div className="flex items-center justify-between border-t border-slate-800 px-5 py-2.5 text-[11px] text-emerald-300">
                <span className="inline-flex items-center gap-1.5 font-bold">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Geo-Tagged On-Site Proof ({lightboxMedia.capture_lat.toFixed(5)},{' '}
                  {lightboxMedia.capture_lng.toFixed(5)})
                </span>
                <span>{formatDateTime(lightboxMedia.captured_at || lightboxMedia.created_at)}</span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
