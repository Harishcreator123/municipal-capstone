import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  PhoneCall,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { PriorityBadge, SlaCountdown, StatusBadge, formatDateTime } from '../components/Badges';
import { WardMapPicker } from '../components/WardMapPicker';
import { useLanguage } from '../context/LanguageContext';
import { api } from '../lib/api';
import type { VoiceEvidenceUploadResponse, VoiceTicketLookup, Ward } from '../types/api';

export function VoiceEvidenceUploadPage() {
  const { ticketNo } = useParams<{ ticketNo: string }>();
  const { t } = useLanguage();
  const [ticket, setTicket] = useState<VoiceTicketLookup | null>(null);
  const [wards, setWards] = useState<Ward[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [landmark, setLandmark] = useState('');

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<VoiceEvidenceUploadResponse | null>(null);

  const loadTicket = async () => {
    if (!ticketNo) return;
    setLoading(true);
    setError(null);
    try {
      const [ticketData, wardList] = await Promise.all([
        api.lookupVoiceTicket(ticketNo),
        api.getWards().catch(() => [] as Ward[]),
      ]);
      setTicket(ticketData);
      setWards(wardList);
      if (ticketData.landmark) {
        setLandmark(ticketData.landmark);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to locate this voice ticket.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTicket();
  }, [ticketNo]);

  useEffect(() => {
    return () => {
      if (localPreview) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  const handleFileChange = (file: File | null) => {
    if (localPreview) URL.revokeObjectURL(localPreview);
    setSelectedFile(file);
    setLocalPreview(file && file.type.startsWith('image/') ? URL.createObjectURL(file) : null);
    setUploadError(null);
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ticketNo || !selectedFile) {
      setUploadError('Please select a photo, video, or supporting file to upload.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    setUploadSuccess(null);
    try {
      const resp = await api.uploadVoiceTicketEvidence(ticketNo, selectedFile, {
        latitude,
        longitude,
        landmark,
      });
      setUploadSuccess(resp);
      handleFileChange(null);
      await loadTicket();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Evidence upload failed.');
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto flex max-w-3xl items-center justify-center gap-2.5 px-4 py-24 text-sm font-semibold text-slate-600">
        <Loader2 className="h-5 w-5 animate-spin text-civic-600" />
        Verifying voice complaint link {ticketNo}...
      </div>
    );
  }

  if (error || !ticket) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-14">
        <div className="rounded-3xl border border-rose-200 bg-white p-8 text-center shadow-sm">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="mt-3 text-xl font-extrabold text-slate-900">{t('evidenceNotFound')}</h1>
          <p className="mt-2 text-sm text-slate-600">{error || 'Invalid ticket number.'}</p>
          <Link
            to="/voice-helpline"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-civic-600 px-5 py-2.5 text-sm font-bold text-white hover:bg-civic-700"
          >
            Back to AI Voice Helpline
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      {/* Secure Token-Free Banner */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-3.5">
        <div className="flex items-center gap-2.5 text-xs font-semibold text-emerald-900">
          <ShieldCheck className="h-5 w-5 text-emerald-600" />
          <span>{t('evidenceBanner')}</span>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-purple-700 ring-1 ring-purple-200">
          <PhoneCall className="h-3 w-3" />
          {ticket.channel}
        </span>
      </div>

      {/* Ticket Summary Card */}
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-lg bg-civic-50 px-2.5 py-1 font-mono text-sm font-extrabold text-civic-800 ring-1 ring-civic-200">
                {ticket.ticket_no}
              </span>
              <StatusBadge status={ticket.status} />
              <PriorityBadge
                band={ticket.priority_band}
                score={ticket.priority_score}
                isEmergency={ticket.is_emergency}
              />
            </div>
            <h1 className="mt-3 text-xl font-extrabold text-slate-900">{ticket.title}</h1>
            <p className="mt-1.5 text-sm text-slate-600">{ticket.description}</p>
          </div>
          <div className="flex flex-col items-end gap-1.5 text-xs text-slate-500">
            <SlaCountdown deadlineAt={ticket.deadline_at} status={ticket.status} />
            <div>Caller: {ticket.caller_name || 'Citizen'} ({ticket.caller_phone_masked || 'Verified'})</div>
            <div>Filed {formatDateTime(ticket.created_at)}</div>
          </div>
        </div>

        <div className="mt-4 grid gap-3 rounded-2xl bg-slate-50 p-4 text-xs sm:grid-cols-3">
          <div>
            <span className="font-semibold uppercase text-slate-400">Category</span>
            <div className="mt-0.5 font-bold text-slate-800">
              {ticket.category_code} — {ticket.category_name}
            </div>
          </div>
          <div>
            <span className="font-semibold uppercase text-slate-400">Ward & Municipality</span>
            <div className="mt-0.5 font-bold text-slate-800">
              {ticket.ward_number
                ? `Ward ${ticket.ward_number} (${ticket.ward_name})`
                : ticket.municipality_name || 'Pending GPS Pin'}
            </div>
          </div>
          <div>
            <span className="font-semibold uppercase text-slate-400">Subdivision</span>
            <div className="mt-0.5 font-bold text-slate-800">
              {ticket.subdivision_name || 'Main Office Triage'}
            </div>
          </div>
        </div>
      </div>

      {/* Upload Success Banner */}
      {uploadSuccess && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
          <div>
            <div className="font-bold">
              Evidence attached successfully to {uploadSuccess.ticket_no}!
            </div>
            <div className="mt-0.5 text-xs text-emerald-800">
              Uploaded <span className="font-semibold">{uploadSuccess.media.file_name}</span>.
              {uploadSuccess.location_updated && uploadSuccess.routed_ward?.ward_name
                ? ` GPS location proof also routed this ticket to Ward ${uploadSuccess.routed_ward.ward_number} (${uploadSuccess.routed_ward.ward_name}).`
                : uploadSuccess.location_updated
                  ? ' Location proof updated on the ticket.'
                  : ''}
            </div>
          </div>
        </div>
      )}

      {/* Upload Form */}
      {ticket.can_upload_evidence ? (
        <form
          onSubmit={handleUpload}
          className="mt-6 space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Camera className="h-4 w-4 text-civic-600" />
              {t('evidenceStep1')}
            </h2>
            <label className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition hover:border-civic-600 hover:bg-civic-50/40">
              <UploadCloud className="h-8 w-8 text-civic-600" />
              <div className="mt-2 text-sm font-bold text-slate-800">
                {selectedFile ? selectedFile.name : 'Tap to capture or choose photo / video'}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Supports JPG, PNG, WebP, MP4, PDF (up to 15 MB)
              </div>
              <input
                type="file"
                accept="image/*,video/*,.pdf"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>

            {localPreview && (
              <div className="mt-3 overflow-hidden rounded-xl border border-slate-200">
                <img src={localPreview} alt="Selected preview" className="max-h-60 w-full object-cover" />
              </div>
            )}
          </div>

          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <MapPin className="h-4 w-4 text-rose-600" />
              {t('evidenceStep2')}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Tap "Use Current GPS" or click on the ward map to pinpoint the exact spot for field
              crews.
            </p>
            <div className="mt-3">
              <WardMapPicker
                wards={wards}
                latitude={latitude}
                longitude={longitude}
                onChange={({ latitude: lat, longitude: lng }) => {
                  setLatitude(lat);
                  setLongitude(lng);
                }}
                heightClass="h-64"
              />
            </div>

            <div className="mt-3">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Updated Landmark Note (Optional)
              </label>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Nearest shop, door number, or cross-street"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600"
              />
            </div>
          </div>

          {uploadError && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{uploadError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-civic-600 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-civic-700 disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UploadCloud className="h-4 w-4" />
            )}
            {uploading ? t('evidenceUploading') : t('evidenceUploadBtn')}
          </button>
        </form>
      ) : (
        <div className="mt-6 rounded-2xl border border-slate-200 bg-slate-100 p-5 text-center text-sm font-semibold text-slate-600">
          This ticket is currently <span className="font-bold">{ticket.status}</span> and no longer
          accepts new evidence uploads.
        </div>
      )}

      {/* Existing Attached Evidence */}
      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-bold text-slate-900">
          {t('evidenceExisting')} ({ticket.existing_media.length})
        </h2>
        {ticket.existing_media.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No photos or videos uploaded yet. Use the form above to attach proof.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {ticket.existing_media.map((m) => {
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
                      <FileText className="h-8 w-8" />
                    </div>
                  )}
                  <div className="flex items-center justify-between gap-2 p-3 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-slate-800">{m.file_name}</div>
                      <div className="text-[11px] text-slate-500">{formatDateTime(m.created_at)}</div>
                    </div>
                    <a
                      href={m.preview_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 font-semibold text-civic-600 hover:underline"
                    >
                      View <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
