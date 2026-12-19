import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertOctagon,
  ArrowLeft,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  GitBranch,
  History,
  ImageOff,
  Layers,
  Loader2,
  Mail,
  MapPin,
  MessageSquarePlus,
  Navigation,
  Paperclip,
  Phone,
  PhoneCall,
  Radar,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Siren,
  Sparkles,
  User,
  Users,
  X,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import {
  ChannelBadge,
  PriorityBadge,
  SlaCountdown,
  StatusBadge,
  StatusGuidePopover,
  formatDateTime,
  getStatusLabel,
  toDateTimeLocalValue,
} from '../components/Badges';
import { api } from '../lib/api';
import type {
  AllowedTransition,
  ComplaintDetail,
  ComplaintMediaItem,
  LocalTeam,
  NearbyDuplicateCandidate,
  Subdivision,
} from '../types/api';

const UNASSIGNED_STATUSES = new Set(['SUBMITTED', 'UNDER_REVIEW', 'REOPENED']);
const ACTIVE_REASSIGN_STATUSES = new Set([
  'ASSIGNED',
  'ACCEPTED',
  'IN_PROGRESS',
  'BLOCKED',
  'RETURNED_FOR_REWORK',
]);

function isImageMedia(media: ComplaintMediaItem): boolean {
  if (media.mime_type?.toLowerCase().startsWith('image/')) return true;
  const name = (media.file_name || media.object_key || '').toLowerCase();
  return /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/.test(name);
}

function isVideoMedia(media: ComplaintMediaItem): boolean {
  if (media.mime_type?.toLowerCase().startsWith('video/')) return true;
  const name = (media.file_name || media.object_key || '').toLowerCase();
  return /\.(mp4|webm|mov|m4v|ogg)$/.test(name);
}

function MediaPreviewCard({
  media,
  onOpenLightbox,
  compact = false,
}: {
  media: ComplaintMediaItem;
  onOpenLightbox: (m: ComplaintMediaItem) => void;
  compact?: boolean;
}) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [media.preview_url]);

  const isImg = isImageMedia(media);
  const isVid = isVideoMedia(media);
  const hasGeoTag = media.capture_lat != null && media.capture_lng != null;
  const heightCls = compact ? 'h-32' : 'h-40';

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 transition hover:border-command-600/40">
      {isImg ? (
        broken ? (
          <div
            className={`flex ${heightCls} flex-col items-center justify-center gap-1.5 bg-slate-100 px-3 text-center text-slate-500`}
          >
            <ImageOff className="h-7 w-7 text-slate-400" />
            <span className="text-[11px] font-bold text-slate-600">Image preview unavailable</span>
            <span className="max-w-full truncate font-mono text-[10px] text-slate-400">
              {media.file_name || media.object_key}
            </span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onOpenLightbox(media)}
            className="group relative block w-full overflow-hidden bg-slate-200 focus:outline-none"
          >
            <img
              src={media.preview_url}
              alt={media.file_name || 'Evidence'}
              loading="lazy"
              onError={() => setBroken(true)}
              className={`${heightCls} w-full object-cover transition duration-200 group-hover:scale-[1.02]`}
            />
            {hasGeoTag && (
              <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2 py-0.5 text-[10px] font-extrabold text-white shadow">
                <MapPin className="h-2.5 w-2.5" />
                Geo-Tagged
              </span>
            )}
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/75 px-2 py-1 text-[10px] font-bold text-white opacity-0 backdrop-blur transition group-hover:opacity-100">
              <ZoomIn className="h-3 w-3" />
              Preview
            </span>
          </button>
        )
      ) : isVid ? (
        <div className="relative bg-black">
          <video
            src={media.preview_url}
            controls
            onError={() => setBroken(true)}
            className={`${heightCls} w-full bg-black`}
          />
          <button
            type="button"
            onClick={() => onOpenLightbox(media)}
            className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-lg bg-slate-900/80 px-2 py-1 text-[10px] font-bold text-white hover:bg-slate-900"
          >
            <ZoomIn className="h-3 w-3" />
            Expand
          </button>
        </div>
      ) : (
        <div className={`flex ${compact ? 'h-24' : 'h-28'} flex-col items-center justify-center gap-1 bg-indigo-50 text-indigo-700`}>
          <FileText className="h-8 w-8" />
          <span className="text-[10px] font-bold uppercase tracking-wider">
            {media.mime_type || 'Document'}
          </span>
        </div>
      )}

      <div className="p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded bg-command-100 px-2 py-0.5 text-[10px] font-extrabold text-command-800">
            {media.media_stage.replace(/_/g, ' ')}
          </span>
          <div className="flex items-center gap-2">
            {(isImg || isVid) && !broken && (
              <button
                type="button"
                onClick={() => onOpenLightbox(media)}
                className="font-semibold text-command-700 hover:underline"
              >
                Lightbox
              </button>
            )}
            <a
              href={media.preview_url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-slate-600 hover:text-command-600 hover:underline"
            >
              Open <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
        <div className="mt-1 truncate font-bold text-slate-800">
          {media.file_name || media.object_key}
        </div>
        {hasGeoTag && (
          <div className="mt-1 inline-flex flex-wrap items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800 ring-1 ring-emerald-200">
            <MapPin className="h-3 w-3 shrink-0 text-emerald-600" />
            <span>Geo-Tagged On-Site Proof</span>
            <span className="font-mono font-semibold text-emerald-700">
              ({media.capture_lat!.toFixed(5)}, {media.capture_lng!.toFixed(5)})
            </span>
          </div>
        )}
        <div className="mt-0.5 text-[11px] text-slate-500">
          {media.uploaded_by_name || 'User'} •{' '}
          {formatDateTime(media.captured_at || media.created_at)}
        </div>
      </div>
    </div>
  );
}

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

  // Assignment / Reassignment form state
  const [assignSubdivisionId, setAssignSubdivisionId] = useState<string>('');
  const [assignTeamId, setAssignTeamId] = useState<string>('');
  const [assignDeadline, setAssignDeadline] = useState<string>('');
  const [assignReason, setAssignReason] = useState<string>('');
  const [assigning, setAssigning] = useState(false);

  // Ticket status transition state
  const [selectedTransition, setSelectedTransition] = useState<AllowedTransition | null>(null);
  const [transitionReason, setTransitionReason] = useState<string>('');
  const [transitioning, setTransitioning] = useState(false);

  // Verification review state (Level 1 Office Check -> Level 2 Citizen Review)
  const [reviewRemarks, setReviewRemarks] = useState<string>('');
  const [moveToCitizenConfirm, setMoveToCitizenConfirm] = useState<boolean>(true);
  const [reviewingReportId, setReviewingReportId] = useState<string | null>(null);

  // Duplicate cluster review + on-demand PostGIS nearby scan + explicit merge confirmation
  const [reviewingLinkId, setReviewingLinkId] = useState<string | null>(null);
  const [scanningDuplicates, setScanningDuplicates] = useState(false);
  const [nearbyDuplicates, setNearbyDuplicates] = useState<NearbyDuplicateCandidate[] | null>(null);
  const [nearbyMeta, setNearbyMeta] = useState<{ radius: number; windowDays: number; hasGps: boolean } | null>(null);
  const [pendingMergeCandidate, setPendingMergeCandidate] = useState<NearbyDuplicateCandidate | null>(null);
  const [mergeReason, setMergeReason] = useState('');
  const [mergingDuplicate, setMergingDuplicate] = useState(false);

  // Official Update / Request Info message form
  const [msgType, setMsgType] = useState<'OFFICIAL_UPDATE' | 'INFO_REQUEST' | 'INTERNAL_NOTE'>(
    'OFFICIAL_UPDATE'
  );
  const [msgBody, setMsgBody] = useState('');
  const [msgVisibleToCitizen, setMsgVisibleToCitizen] = useState(true);
  const [sendingMsg, setSendingMsg] = useState(false);

  // Inline Media Lightbox Modal
  const [lightboxMedia, setLightboxMedia] = useState<ComplaintMediaItem | null>(null);

  const notifySidebarRefresh = () => {
    window.dispatchEvent(new CustomEvent('mpmrs:analytics-updated'));
  };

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
    setNearbyDuplicates(null);
    setPendingMergeCandidate(null);
    setLightboxMedia(null);
    loadAll();
  }, [id]);

  // Close lightbox on Escape key
  useEffect(() => {
    if (!lightboxMedia) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxMedia(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [lightboxMedia]);

  const filteredTeams = useMemo(() => {
    if (!assignSubdivisionId) return [];
    const sid = Number(assignSubdivisionId);
    return teams.filter((t) => t.subdivision_id === sid && t.is_active);
  }, [teams, assignSubdivisionId]);

  // Subcategory-filtered checklist items: show ONLY answers belonging to ticket's subcategory and hide null/empty/unrelated keys
  const filteredChecklistItems = useMemo(() => {
    const responses = detail?.checklist_responses || {};
    const schema = detail?.checklist_schema || [];
    const isPresent = (val: unknown) =>
      val !== null && val !== undefined && !(typeof val === 'string' && val.trim() === '');

    if (schema.length > 0) {
      const items: Array<{ key: string; label: string; value: unknown }> = [];
      const seen = new Set<string>();
      for (const q of schema) {
        const qKey = (q.id || q.key || '').trim();
        if (!qKey || seen.has(qKey)) continue;
        if (Object.prototype.hasOwnProperty.call(responses, qKey) && isPresent(responses[qKey])) {
          seen.add(qKey);
          items.push({
            key: qKey,
            label: q.label || qKey.replace(/_/g, ' '),
            value: responses[qKey],
          });
        }
      }
      return items;
    }

    return Object.entries(responses)
      .filter(([, val]) => isPresent(val))
      .map(([k, val]) => ({
        key: k,
        label: k.replace(/_/g, ' '),
        value: val,
      }));
  }, [detail?.checklist_responses, detail?.checklist_schema]);

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !assignSubdivisionId) return;
    setActionBanner(null);
    setAssigning(true);
    try {
      const deadlineIso = assignDeadline ? new Date(assignDeadline).toISOString() : null;
      const resp = await api.assignComplaint(detail.id, {
        subdivision_id: Number(assignSubdivisionId),
        local_team_id: assignTeamId ? Number(assignTeamId) : null,
        approved_deadline_at: deadlineIso,
        reason: assignReason.trim() || null,
        expected_version: detail.version,
      });
      setAssignReason('');
      setActionBanner({
        type: 'success',
        message: resp.is_reassignment
          ? `Ticket reassigned and SLA updated — active status preserved as ${getStatusLabel(resp.complaint.status)}.`
          : 'Office, team, and SLA deadline assigned successfully (status updated to Assigned to Office).',
      });
      await loadAll();
      notifySidebarRefresh();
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
        message: `A reason is required to move this ticket to ${getStatusLabel(selectedTransition.to_status)}.`,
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
        message: `Ticket ${resp.ticket_no} moved to ${getStatusLabel(resp.status)}.`,
      });
      await loadAll();
      notifySidebarRefresh();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Status update failed.',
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
        message: 'Please provide clear review remarks before sending work back for rework.',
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
            ? `Office check approved — ticket moved to ${getStatusLabel(resp.complaint.status)}.`
            : 'Work sent back to the subdivision crew for rework.',
      });
      await loadAll();
      notifySidebarRefresh();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Office verification review failed.',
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
            ? 'Duplicate confirmed — child ticket preserved and linked as Linked as Duplicate.'
            : 'Duplicate suggestion dismissed.',
      });
      await loadAll();
      notifySidebarRefresh();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to review duplicate link.',
      });
    } finally {
      setReviewingLinkId(null);
    }
  };

  const handleScanNearbyDuplicates = async () => {
    if (!detail) return;
    setActionBanner(null);
    setPendingMergeCandidate(null);
    setScanningDuplicates(true);
    try {
      const resp = await api.findNearbyDuplicates(detail.id, { radius_m: 100 });
      setNearbyDuplicates(resp.candidates);
      setNearbyMeta({
        radius: resp.radius_meters,
        windowDays: resp.window_days,
        hasGps: resp.has_gps,
      });
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Nearby duplicate scan failed.',
      });
    } finally {
      setScanningDuplicates(false);
    }
  };

  const handleConfirmMergeDuplicate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !pendingMergeCandidate) return;
    setActionBanner(null);
    setMergingDuplicate(true);
    try {
      const resp = await api.mergeDuplicate(detail.id, {
        child_complaint_id: pendingMergeCandidate.complaint_id,
        confirm: true,
        reason: mergeReason.trim() || null,
      });
      setPendingMergeCandidate(null);
      setMergeReason('');
      setActionBanner({
        type: 'success',
        message: `Ticket ${resp.linked_complaint.ticket_no} linked as a duplicate under ${detail.ticket_no} and preserved in audit records.`,
      });
      await loadAll();
      await handleScanNearbyDuplicates();
      notifySidebarRefresh();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Duplicate merge failed.',
      });
    } finally {
      setMergingDuplicate(false);
    }
  };

  const handleSendOfficialMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !msgBody.trim()) return;
    setActionBanner(null);
    setSendingMsg(true);
    try {
      await api.postComplaintMessage(detail.id, {
        body: msgBody.trim(),
        message_type: msgType,
        visible_to_citizen: msgType === 'INTERNAL_NOTE' ? false : msgVisibleToCitizen,
      });
      setMsgBody('');
      setActionBanner({
        type: 'success',
        message:
          msgType === 'INTERNAL_NOTE'
            ? 'Internal officer note saved.'
            : 'Official update posted — citizen can now see this message on My Complaints.',
      });
      await loadAll();
    } catch (err) {
      setActionBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to send official update.',
      });
    } finally {
      setSendingMsg(false);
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
  const pendingReports = detail.verification_reports.filter(
    (r) => r.verification_status === 'PENDING'
  );
  const intakeMedia = detail.media.filter((m) => m.media_stage === 'INTAKE');
  const completionAndInspectionMedia = detail.media.filter(
    (m) => m.media_stage === 'COMPLETION' || m.media_stage === 'INSPECTION'
  );
  const officialDocs = detail.media.filter((m) => m.media_stage === 'OFFICIAL_DOC');
  const hasCompletionPhoto = detail.media.some((m) => m.media_stage === 'COMPLETION');
  const hasInspectionEvidence =
    detail.verification_reports.length > 0 ||
    detail.media.some((m) => m.media_stage === 'INSPECTION');
  const hasOfficialDoc = officialDocs.length > 0;

  const isSosMode = Boolean(detail.is_sos_mode);
  const isCriticalFastTrack =
    isSosMode || reason.fast_track_tier === 'CRITICAL FAST-TRACK';
  const callbackPhone = detail.citizen_callback_phone || detail.citizen_phone;
  const activeBlockerReason =
    detail.blocker_reason ||
    [...detail.status_history].reverse().find((h) => h.to_status === 'BLOCKED')?.reason ||
    null;

  // Normalized DAA priority score components that sum transparently to priority_score
  const daaSeverityBase = Number(reason.category_base_score ?? reason.base_severity ?? 0);
  const daaEmergencyTriggers = Number(reason.emergency_trigger_score ?? 0);
  const daaProximityRisk = Number(reason.proximity_exposure_bonus ?? 0);
  const daaKeywordScore = Number(reason.keyword_score ?? 0);
  const daaDuplicateBoost = Number(reason.duplicate_boost ?? 0);
  const daaUrgentFloorBoost = Number(reason.emergency_floor_boost ?? reason.emergency_boost ?? 0);
  const daaRawSum =
    Math.round(
      (daaSeverityBase +
        daaEmergencyTriggers +
        daaProximityRisk +
        daaKeywordScore +
        daaDuplicateBoost +
        daaUrgentFloorBoost) *
        100
    ) / 100;
  const daaUpvoteDelta =
    detail.upvote_count && detail.upvote_count > 0 && detail.priority_score > daaRawSum
      ? Math.round((detail.priority_score - daaRawSum) * 100) / 100
      : 0;
  const daaPreCapSum = Math.round((daaRawSum + daaUpvoteDelta) * 100) / 100;
  const daaCappedAt100 = Boolean(
    reason.capped_at_100 || (daaPreCapSum > 100 && Number(detail.priority_score) >= 100)
  );
  const daaAddends: Array<{ label: string; value: number }> = [
    { label: 'Severity Base', value: daaSeverityBase },
    { label: 'Emergency Triggers', value: daaEmergencyTriggers },
    { label: 'Proximity / Risk', value: daaProximityRisk },
    { label: 'Keywords', value: daaKeywordScore },
    { label: 'Duplicates', value: daaDuplicateBoost },
    { label: 'Urgent Floor', value: daaUrgentFloorBoost },
    ...(daaUpvoteDelta > 0 ? [{ label: 'Citizen Upvotes', value: daaUpvoteDelta }] : []),
  ].filter((part) => part.value > 0);

  const isUnassignedState = UNASSIGNED_STATUSES.has(detail.status);
  const isActiveReassignState = ACTIVE_REASSIGN_STATUSES.has(detail.status);
  const canAssignOrReassign = isUnassignedState || isActiveReassignState;
  const messages = detail.messages || [];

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
          Refresh Ticket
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

      {/* Field Hold Alert Banner when BLOCKED by Subdivision / Local Crew (Calm Warm Sand / Soft Coral) */}
      {detail.status === 'BLOCKED' && (
        <section className="rounded-2xl border border-[#EAD6AE] bg-[#FBF5E8] p-5 shadow-calm">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#E8C9C4] bg-[#FBF0EE] text-[#9A3D3D]">
              <AlertOctagon className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[#E8C9C4] bg-[#FBF0EE] px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider text-[#9A3D3D]">
                  Field Hold Alert
                </span>
                <span className="text-xs font-bold text-[#8A5A12]">
                  Subdivision work order is currently on hold
                </span>
              </div>
              <p className="mt-1.5 text-sm font-bold text-[#0F1A26]">
                {activeBlockerReason || 'Hold reason recorded in status history below.'}
              </p>
              <p className="mt-1 text-xs text-[#8A5A12]">
                Coordinate external clearance or reassign this ticket to another equipped crew using the panel on the right.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Incident Header Card */}
      <section className="calm-card p-6">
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
            {detail.subcategory_name && (
              <div>
                Issue Type:{' '}
                <span className="font-semibold text-slate-700">
                  {detail.subcategory_code ? `[${detail.subcategory_code}] ` : ''}
                  {detail.subcategory_name}
                </span>
              </div>
            )}
            <div>Filed: {formatDateTime(detail.created_at)}</div>
          </div>
        </div>

        {/* Ticket Status & Actions Bar (expected_version passed silently) */}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-700">
              <GitBranch className="h-4 w-4 text-command-600" />
              Ticket Status &amp; Actions
            </div>
            <div className="flex items-center gap-3">
              <span className="text-[11px] text-slate-500">
                {detail.allowed_transitions.length} available action
                {detail.allowed_transitions.length === 1 ? '' : 's'}
              </span>
              <StatusGuidePopover align="right" />
            </div>
          </div>

          {detail.allowed_transitions.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              No direct status changes are available for your role while the ticket is{' '}
              <strong>{getStatusLabel(detail.status)}</strong>.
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
                      <span>→ {getStatusLabel(tr.to_status)}</span>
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
                      Action Notes{' '}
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
                      placeholder={`Enter remarks for moving to "${getStatusLabel(selectedTransition.to_status)}"...`}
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

      {/* Level-1 Office Check Panel with Side-by-Side Before vs. After Comparison */}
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
                Level 1 Office Check — Before &amp; After Review ({detail.verification_reports.length}{' '}
                Report{detail.verification_reports.length === 1 ? '' : 's'})
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Compare citizen intake proof against subdivision completion proof and inspection
                notes before approving Level 1 check (proceeds to Citizen Review) or sending back for
                rework.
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
                  {hasOfficialDoc ? '✓' : '✗'} Official Document
                </span>
              )}
            </div>
          </div>

          {/* Side-by-Side Before (Citizen Intake) vs. After (Subdivision Fix) Comparison */}
          <div className="mt-4 grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 md:grid-cols-2">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                  Before (Citizen Intake)
                </span>
                <span className="text-[11px] font-semibold text-slate-400">
                  {intakeMedia.length} file{intakeMedia.length === 1 ? '' : 's'}
                </span>
              </div>
              {intakeMedia.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {intakeMedia.map((m) => (
                    <MediaPreviewCard
                      key={m.id}
                      media={m}
                      compact
                      onOpenLightbox={setLightboxMedia}
                    />
                  ))}
                </div>
              ) : officialDocs.length > 0 ? (
                <div className="grid gap-3">
                  {officialDocs.map((m) => (
                    <MediaPreviewCard
                      key={m.id}
                      media={m}
                      compact
                      onOpenLightbox={setLightboxMedia}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                  {detail.requires_official_doc
                    ? 'Administrative / document-based request — no street photo required at intake.'
                    : 'No citizen intake photo attached (optional for this ticket).'}
                </div>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-extrabold uppercase tracking-wide text-emerald-800">
                  After (Subdivision Fix)
                </span>
                <span className="text-[11px] font-semibold text-slate-400">
                  {completionAndInspectionMedia.length} file
                  {completionAndInspectionMedia.length === 1 ? '' : 's'}
                </span>
              </div>
              {completionAndInspectionMedia.length > 0 ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {completionAndInspectionMedia.map((m) => (
                    <MediaPreviewCard
                      key={m.id}
                      media={m}
                      compact
                      onOpenLightbox={setLightboxMedia}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500">
                  {detail.requires_completion_photo
                    ? 'No completion photo attached yet — verify field report below before approving.'
                    : 'Photo proof optional for this category — review inspection notes & official documents below.'}
                </div>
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
                          Review Remarks (Required when Sending Back for Rework)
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
                        Advance to Level 2 (Awaiting Citizen Review) immediately after approving
                        Office Check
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
                          Approve Office Check
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReviewVerification(vr.id, 'RETURNED_FOR_REWORK')}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-4 py-2.5 text-xs font-bold text-orange-900 hover:bg-orange-100 disabled:opacity-60"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Send Back for Rework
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
          {/* Transparent DAA Priority Breakdown — Calm Color-Coded Sub-Cards */}
          <section className="calm-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-[#0F1A26]">
                <Sparkles className="h-4 w-4 text-[#2E859E]" />
                DAA Priority Score Explanation (
                <span className="tabular-nums">{detail.priority_score}</span>/100)
              </h2>
              {reason.subcategory_severity != null && (
                <span className="rounded-full border border-[#C8DFEE] bg-[#EBF4FA] px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-[#1D4E89]">
                  Severity {reason.subcategory_severity}/5
                </span>
              )}
            </div>

            {reason.emergency_reason && (
              <div className="mt-3 rounded-xl border border-[#E8C9C4] bg-[#FBF0EE] px-3.5 py-2.5 text-xs font-bold text-[#9A3D3D]">
                Emergency Override: {reason.emergency_reason}
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-xl border border-[#C8DFEE] bg-[#EBF4FA]/75 p-3">
                <div className="text-[11px] font-semibold text-[#1D4E89]">Severity Base</div>
                <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#1D4E89]">
                  +{daaSeverityBase}
                </div>
              </div>
              <div className="rounded-xl border border-[#E8C9C4] bg-[#FBF0EE]/80 p-3">
                <div className="text-[11px] font-semibold text-[#9A3D3D]">Emergency Triggers</div>
                <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#9A3D3D]">
                  +{daaEmergencyTriggers}
                </div>
              </div>
              <div className="rounded-xl border border-[#EAD6AE] bg-[#FBF5E8]/80 p-3">
                <div className="text-[11px] font-semibold text-[#8A5A12]">Proximity / Risk</div>
                <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#8A5A12]">
                  +{daaProximityRisk}
                </div>
              </div>
              <div className="rounded-xl border border-[#CED5EB] bg-[#EFF1F9]/80 p-3">
                <div className="text-[11px] font-semibold text-[#3F4E87]">Urgent Keywords</div>
                <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#3F4E87]">
                  +{daaKeywordScore}
                </div>
              </div>
              <div className="rounded-xl border border-[#DACCE8] bg-[#F4EFF9]/80 p-3">
                <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-[#5E477A]">
                  <span>Duplicate Boost</span>
                  {reason.duplicate_boost_capped && (
                    <span className="rounded bg-[#EAD6AE]/70 px-1 py-0.5 text-[9px] font-extrabold text-[#8A5A12]">
                      Capped
                    </span>
                  )}
                </div>
                <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#5E477A]">
                  +{daaDuplicateBoost}
                </div>
              </div>
              <div className="rounded-xl border border-[#C1E0E0] bg-[#E9F5F5]/80 p-3">
                <div className="text-[11px] font-semibold text-[#0F6B6E]">Urgent Floor / Boost</div>
                <div className="mt-0.5 font-mono text-base font-extrabold tabular-nums text-[#0F6B6E]">
                  +{daaUrgentFloorBoost}
                </div>
              </div>
            </div>

            {/* Transparent Arithmetic Summation Bar */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#DCE3EC] bg-[#F6F8FB] px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-700">
                <span className="font-bold text-slate-500">Score Formula:</span>
                {daaAddends.length > 0 ? (
                  <span className="font-mono font-semibold tabular-nums text-[#0F1A26]">
                    {daaAddends.map((p) => `${p.value} (${p.label})`).join(' + ')} ={' '}
                    {daaCappedAt100 ? (
                      <>
                        {daaPreCapSum} → <strong className="text-[#2E859E]">100/100 (Capped at 100)</strong>
                      </>
                    ) : (
                      <strong className="text-[#2E859E]">{detail.priority_score}/100</strong>
                    )}
                  </span>
                ) : (
                  <span className="font-mono font-bold tabular-nums text-[#0F1A26]">
                    {detail.priority_score}/100
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {reason.duplicate_boost_capped && (
                  <span className="rounded-full border border-[#EAD6AE] bg-[#FBF5E8] px-2 py-0.5 text-[10px] font-bold text-[#8A5A12]">
                    Duplicate Cap Applied
                  </span>
                )}
                {daaUrgentFloorBoost > 0 && (
                  <span className="rounded-full border border-[#E8C9C4] bg-[#FBF0EE] px-2 py-0.5 text-[10px] font-bold text-[#9A3D3D]">
                    Emergency Floor Applied
                  </span>
                )}
                {daaCappedAt100 && (
                  <span className="rounded-full border border-[#CED5EB] bg-[#EFF1F9] px-2 py-0.5 text-[10px] font-bold text-[#3F4E87]">
                    Max 100 Cap
                  </span>
                )}
              </div>
            </div>

            {((reason.matched_keywords && reason.matched_keywords.length > 0) ||
              (reason.checklist_factors && reason.checklist_factors.length > 0) ||
              (reason.factors && reason.factors.length > 0)) && (
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold text-slate-500">Signals:</span>
                {Array.from(
                  new Set([
                    ...(reason.matched_keywords || []),
                    ...(reason.checklist_factors || []),
                    ...(reason.factors || []),
                  ])
                ).map((sig) => (
                  <span
                    key={sig}
                    className="rounded-full border border-[#C8DFEE] bg-[#EBF4FA] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D4E89]"
                  >
                    {sig}
                  </span>
                ))}
              </div>
            )}
          </section>

          {/* Duplicate Cluster Review */}
          <section className="calm-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Layers className="h-4 w-4 text-amber-600" />
                Duplicate Cluster Review ({detail.complaint_links.length})
              </h2>
              <button
                type="button"
                onClick={handleScanNearbyDuplicates}
                disabled={scanningDuplicates}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 transition hover:bg-amber-100 disabled:opacity-60"
              >
                {scanningDuplicates ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Radar className="h-3.5 w-3.5" />
                )}
                {scanningDuplicates ? 'Scanning within 100 meters...' : 'Find Nearby Duplicates'}
              </button>
            </div>

            {/* Existing Suggested / Confirmed Links */}
            {detail.complaint_links.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No automatic duplicate links recorded yet. Click{' '}
                <strong>Find Nearby Duplicates</strong> to scan for similar complaints within 100
                meters.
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
                            {isPrimary ? 'Child Duplicate Ticket' : 'Master Primary Ticket'}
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

            {/* On-Demand Nearby Duplicate Results + Explicit Merge Confirmation */}
            {nearbyDuplicates !== null && (
              <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-extrabold text-indigo-950">
                    Similar Open Complaints Within 100m ({nearbyDuplicates.length})
                  </div>
                  {nearbyMeta && (
                    <span className="text-[11px] font-medium text-indigo-700">
                      Same municipality • Cat {detail.category_code} •{' '}
                      {nearbyMeta.hasGps ? `Within ${nearbyMeta.radius}m` : 'No GPS (text match)'} •
                      Last {nearbyMeta.windowDays}d
                    </span>
                  )}
                </div>

                {nearbyDuplicates.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-600">
                    No open duplicate candidates found within 100 m in this municipality and
                    category.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {nearbyDuplicates.map((cand) => {
                      const isConfirming =
                        pendingMergeCandidate?.complaint_id === cand.complaint_id;
                      return (
                        <div
                          key={cand.complaint_id}
                          className="rounded-xl border border-indigo-200/80 bg-white p-3.5 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                to={`/complaints/${cand.complaint_id}`}
                                className="font-mono font-extrabold text-command-700 hover:underline"
                              >
                                {cand.ticket_no}
                              </Link>
                              <StatusBadge status={cand.status} />
                              {cand.subcategory_match && (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                  Same Subcategory
                                </span>
                              )}
                            </div>
                            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-mono text-[11px] font-extrabold text-indigo-900">
                              {(cand.similarity_score * 100).toFixed(0)}% match
                            </span>
                          </div>
                          <div className="mt-1 font-bold text-slate-900">{cand.title}</div>
                          <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] text-slate-600">
                            {cand.distance_meters != null && (
                              <span className="rounded bg-slate-100 px-2 py-0.5">
                                Distance: <strong>{cand.distance_meters}m</strong>
                              </span>
                            )}
                            {cand.score_breakdown.text_score != null && (
                              <span className="rounded bg-slate-100 px-2 py-0.5">
                                Text:{' '}
                                <strong>{(cand.score_breakdown.text_score * 100).toFixed(0)}%</strong>
                              </span>
                            )}
                            {cand.landmark && (
                              <span className="truncate text-slate-500">• {cand.landmark}</span>
                            )}
                          </div>

                          {!isConfirming ? (
                            <div className="mt-2.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingMergeCandidate(cand);
                                  setMergeReason('');
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100"
                              >
                                <Layers className="h-3.5 w-3.5" />
                                Link as Duplicate of {detail.ticket_no}…
                              </button>
                            </div>
                          ) : (
                            <form
                              onSubmit={handleConfirmMergeDuplicate}
                              className="mt-3 space-y-2.5 rounded-xl border border-amber-300 bg-amber-50/80 p-3"
                            >
                              <div className="text-[11px] font-bold text-amber-950">
                                Confirm Safe Merge: <span className="font-mono">{cand.ticket_no}</span>{' '}
                                will be preserved in the database as{' '}
                                <strong>Linked as Duplicate</strong> under master ticket{' '}
                                <span className="font-mono">{detail.ticket_no}</span>.
                              </div>
                              <input
                                type="text"
                                value={mergeReason}
                                onChange={(e) => setMergeReason(e.target.value)}
                                placeholder="Optional officer merge reason (recorded in audit trail)..."
                                className="w-full rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs outline-none focus:border-command-600"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="submit"
                                  disabled={mergingDuplicate}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-amber-700 disabled:opacity-60"
                                >
                                  {mergingDuplicate ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                  )}
                                  Confirm &amp; Link Duplicate
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingMergeCandidate(null)}
                                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            </form>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Subcategory-Filtered Intake Checklist Responses */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">Intake Checklist Responses</h2>
              {detail.subcategory_code && (
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 font-mono text-[11px] font-bold text-indigo-800 ring-1 ring-indigo-200">
                  Subcategory {detail.subcategory_code}
                </span>
              )}
            </div>
            {filteredChecklistItems.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No subcategory checklist answers submitted for this ticket.
              </p>
            ) : (
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {filteredChecklistItems.map((item) => (
                  <div
                    key={item.key}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-semibold leading-snug text-slate-700">{item.label}</span>
                    <span
                      className={`shrink-0 rounded-md px-2 py-0.5 font-bold ${
                        item.value === true
                          ? 'bg-rose-100 text-rose-800'
                          : item.value === false
                            ? 'bg-slate-200 text-slate-700'
                            : 'bg-indigo-100 text-indigo-800'
                      }`}
                    >
                      {typeof item.value === 'boolean'
                        ? item.value
                          ? 'Yes'
                          : 'No'
                        : String(item.value)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Media Evidence Gallery (with Lightbox & Broken-Image Fallback) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Paperclip className="h-4 w-4 text-command-600" />
              Media Evidence Gallery ({detail.media.length})
            </h2>
            {detail.media.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No media files uploaded for this ticket yet.
              </p>
            ) : (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                {detail.media.map((m) => (
                  <MediaPreviewCard
                    key={m.id}
                    media={m}
                    onOpenLightbox={setLightboxMedia}
                  />
                ))}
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

        {/* Right 5 Cols: Assign/Reassign Form, Official Update Box, Citizen Metadata & Assignment History */}
        <div className="space-y-6 lg:col-span-5">
          {/* Assign / Reassign Office & SLA Form */}
          <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm ring-1 ring-indigo-100">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Building2 className="h-4 w-4 text-command-600" />
              {isActiveReassignState
                ? 'Reassign Office / Update SLA'
                : 'Assign Office & Set SLA'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {isActiveReassignState ? (
                <>
                  Ticket is currently <strong>{getStatusLabel(detail.status)}</strong>. Reassigning
                  updates the office, crew, or SLA deadline while preserving the active status and
                  logging a <strong>Reassigned</strong> audit entry.
                </>
              ) : isUnassignedState ? (
                <>
                  Pre-populated with the DAA spatial router&apos;s recommended subdivision.
                  Submitting dispatches the ticket to <strong>Assigned to Office</strong>.
                </>
              ) : (
                <>
                  Assignment is locked while this ticket is{' '}
                  <strong>{getStatusLabel(detail.status)}</strong>.
                </>
              )}
            </p>

            <form onSubmit={handleAssignSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  Subdivision Office *
                </label>
                <select
                  required
                  disabled={!canAssignOrReassign}
                  value={assignSubdivisionId}
                  onChange={(e) => {
                    setAssignSubdivisionId(e.target.value);
                    setAssignTeamId('');
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-semibold outline-none focus:border-command-600 disabled:bg-slate-100"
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
                  disabled={!canAssignOrReassign || !assignSubdivisionId}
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
                  disabled={!canAssignOrReassign}
                  value={assignDeadline}
                  onChange={(e) => setAssignDeadline(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold outline-none focus:border-command-600 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  {isActiveReassignState ? 'Reassignment Reason' : 'Dispatch Notes'}
                </label>
                <input
                  type="text"
                  disabled={!canAssignOrReassign}
                  value={assignReason}
                  onChange={(e) => setAssignReason(e.target.value)}
                  placeholder={
                    isActiveReassignState
                      ? 'e.g. Escalated to specialized crew / extended SLA for parts'
                      : 'e.g. Fast-track dispatch to local water repair crew'
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-xs outline-none focus:border-command-600 disabled:bg-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={assigning || !assignSubdivisionId || !canAssignOrReassign}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-command-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-command-700 disabled:opacity-50"
              >
                {assigning ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Users className="h-4 w-4" />
                )}
                {assigning
                  ? isActiveReassignState
                    ? 'Updating Assignment...'
                    : 'Assigning...'
                  : isActiveReassignState
                    ? 'Reassign Office / Update SLA'
                    : 'Assign Office & Set SLA'}
              </button>
            </form>
          </section>

          {/* Send Official Update / Request Info Box (Main Office -> Citizen) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <MessageSquarePlus className="h-4 w-4 text-command-600" />
              Send Official Update / Request Info
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Post a progress update or request additional details. Citizen-visible notes appear
              directly on the citizen&apos;s complaint page.
            </p>

            <form onSubmit={handleSendOfficialMessage} className="mt-3.5 space-y-3">
              <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 text-[11px] font-bold">
                {(
                  [
                    { id: 'OFFICIAL_UPDATE', label: 'Official Update' },
                    { id: 'INFO_REQUEST', label: 'Request Info' },
                    { id: 'INTERNAL_NOTE', label: 'Internal Note' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setMsgType(opt.id);
                      if (opt.id === 'INTERNAL_NOTE') setMsgVisibleToCitizen(false);
                      else setMsgVisibleToCitizen(true);
                    }}
                    className={`rounded-lg px-2 py-1.5 transition ${
                      msgType === opt.id
                        ? 'bg-white text-command-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={3}
                required
                minLength={2}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder={
                  msgType === 'INFO_REQUEST'
                    ? 'Ask the citizen for clarification (e.g. door number, preferred inspection time, or reference slip)...'
                    : msgType === 'INTERNAL_NOTE'
                      ? 'Record an internal coordination note for municipal officers only...'
                      : 'Share an official municipal status update with the citizen...'
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs outline-none focus:border-command-600"
              />

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={msgType === 'INTERNAL_NOTE' ? false : msgVisibleToCitizen}
                    disabled={msgType === 'INTERNAL_NOTE'}
                    onChange={(e) => setMsgVisibleToCitizen(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-command-600"
                  />
                  {msgType === 'INTERNAL_NOTE' || !msgVisibleToCitizen ? (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <EyeOff className="h-3 w-3" /> Officers only
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-emerald-700">
                      <Eye className="h-3 w-3" /> Visible to citizen
                    </span>
                  )}
                </label>

                <button
                  type="submit"
                  disabled={sendingMsg || msgBody.trim().length < 2}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-slate-800 disabled:opacity-50"
                >
                  {sendingMsg ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Send Message
                </button>
              </div>
            </form>

            {messages.length > 0 && (
              <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-4">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                  Message Log ({messages.length})
                </div>
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3 text-xs ${
                      m.message_type === 'INFO_REQUEST'
                        ? 'border-amber-200 bg-amber-50/60'
                        : m.visible_to_citizen
                          ? 'border-indigo-200 bg-indigo-50/40'
                          : 'border-slate-200 bg-slate-50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-bold text-slate-800">
                        {m.message_type === 'INFO_REQUEST'
                          ? 'Information Requested'
                          : m.message_type === 'INTERNAL_NOTE'
                            ? 'Internal Note'
                            : 'Official Update'}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          m.visible_to_citizen
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {m.visible_to_citizen ? 'Citizen Visible' : 'Officers Only'}
                      </span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-slate-700">{m.body}</p>
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                      <span>
                        {m.sender_name || 'Officer'} ({m.sender_role})
                      </span>
                      <span>{formatDateTime(m.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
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
                {detail.assignment_history.map((ah) => {
                  const isReassigned = ah.action_type === 'REASSIGNED';
                  return (
                    <div
                      key={ah.id}
                      className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-slate-900">
                          {ah.subdivision_name || 'Subdivision'}
                          {ah.local_team_name ? ` → ${ah.local_team_name}` : ''}
                        </div>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isReassigned
                              ? 'bg-indigo-100 text-indigo-900'
                              : 'bg-blue-100 text-blue-800'
                          }`}
                        >
                          {isReassigned ? 'Reassigned' : 'Assigned'}
                        </span>
                      </div>
                      {ah.reason && <p className="mt-1 text-slate-600">{ah.reason}</p>}
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                        <span>By {ah.assigned_by_name || 'Officer'}</span>
                        <span>{formatDateTime(ah.created_at)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Inline Media Preview Lightbox Modal */}
      {lightboxMedia && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1A26]/80 p-4 backdrop-blur-md"
          onClick={() => setLightboxMedia(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5 text-white">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="rounded-md bg-command-600 px-2 py-0.5 text-[10px] font-extrabold uppercase">
                  {lightboxMedia.media_stage.replace(/_/g, ' ')}
                </span>
                <span className="truncate text-xs font-bold">
                  {lightboxMedia.file_name || lightboxMedia.object_key}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={lightboxMedia.preview_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-700"
                >
                  Open Original <ExternalLink className="h-3 w-3" />
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxMedia(null)}
                  className="rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:bg-slate-700 hover:text-white"
                  aria-label="Close media preview"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-black p-4">
              {isVideoMedia(lightboxMedia) ? (
                <video
                  src={lightboxMedia.preview_url}
                  controls
                  autoPlay
                  className="max-h-[72vh] max-w-full rounded-xl"
                />
              ) : (
                <img
                  src={lightboxMedia.preview_url}
                  alt={lightboxMedia.file_name || 'Evidence preview'}
                  className="max-h-[72vh] max-w-full rounded-xl object-contain"
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 px-5 py-2.5 text-[11px] text-slate-400">
              <span>Uploaded by {lightboxMedia.uploaded_by_name || 'User'}</span>
              {lightboxMedia.capture_lat != null && lightboxMedia.capture_lng != null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                  <MapPin className="h-3 w-3" />
                  Geo-Tagged On-Site Proof ({lightboxMedia.capture_lat.toFixed(6)},{' '}
                  {lightboxMedia.capture_lng.toFixed(6)})
                </span>
              )}
              <span>{formatDateTime(lightboxMedia.captured_at || lightboxMedia.created_at)}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
