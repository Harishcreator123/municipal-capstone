import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  Loader2,
  MapPin,
  MessageSquare,
  PhoneCall,
  Send,
  Smartphone,
  Sparkles,
  User,
} from 'lucide-react';
import { PriorityBadge } from '../components/Badges';
import { api } from '../lib/api';
import type { Category, VoiceIntakeResponse, Ward } from '../types/api';

interface TranscriptMessage {
  speaker: 'AI' | 'CALLER';
  text: string;
}

export function VoiceHelplinePage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [loadingMaster, setLoadingMaster] = useState(true);

  const [callerName, setCallerName] = useState('');
  const [callerPhone, setCallerPhone] = useState('');
  const [categoryCode, setCategoryCode] = useState('C');
  const [subcategoryId, setSubcategoryId] = useState<number | ''>('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [landmark, setLandmark] = useState('');
  const [wardId, setWardId] = useState<number | ''>('');
  const [isEmergency, setIsEmergency] = useState(false);
  const [needsEvidenceLink, setNeedsEvidenceLink] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [intakeResult, setIntakeResult] = useState<VoiceIntakeResponse | null>(null);

  useEffect(() => {
    Promise.all([api.getCategories(), api.getWards()])
      .then(([cList, wList]) => {
        setCategories(cList);
        setWards(wList);
      })
      .catch(() => {
        // Handled on submit if backend unavailable
      })
      .finally(() => setLoadingMaster(false));
  }, []);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.code === categoryCode) || null,
    [categories, categoryCode]
  );

  const selectedWard = useMemo(
    () => wards.find((w) => w.id === Number(wardId)) || null,
    [wards, wardId]
  );

  // Live simulated call conversation transcript synced to guided form answers
  const transcript: TranscriptMessage[] = useMemo(() => {
    const lines: TranscriptMessage[] = [
      {
        speaker: 'AI',
        text: 'Vanakkam! Welcome to Multi-Portal Municipal Routing System 24/7 Voice Helpline (1913). May I know your name and mobile number?',
      },
    ];

    if (callerName.trim() || callerPhone.trim()) {
      lines.push({
        speaker: 'CALLER',
        text: `My name is ${callerName.trim() || '...'}, calling from ${callerPhone.trim() || '...'}.`,
      });
      lines.push({
        speaker: 'AI',
        text: 'Thank you. What civic issue would you like to report today, and where is it located?',
      });
    }

    if (title.trim() || description.trim()) {
      lines.push({
        speaker: 'CALLER',
        text: `${title.trim()}${description.trim() ? ` — ${description.trim()}` : ''}${
          landmark.trim() ? ` near ${landmark.trim()}` : ''
        }.`,
      });
      lines.push({
        speaker: 'AI',
        text: needsEvidenceLink
          ? 'Got it. Once I register your grievance, I will send a secure SMS/WhatsApp link so you can upload a photo or GPS location without logging in.'
          : 'Got it. I am ready to log your complaint and route it automatically.',
      });
    }

    if (intakeResult) {
      lines.push({
        speaker: 'AI',
        text: `Your grievance is registered as ${intakeResult.ticket_no} (${intakeResult.priority_band} priority) and routed to ${
          intakeResult.routed_ward.ward_name
            ? `Ward ${intakeResult.routed_ward.ward_number} (${intakeResult.routed_ward.ward_name})`
            : 'Main Office Triage'
        }.`,
      });
    }
    return lines;
  }, [callerName, callerPhone, title, description, landmark, needsEvidenceLink, intakeResult]);

  const applyDemoPreset = (preset: 'streetlight' | 'water') => {
    setIntakeResult(null);
    setError(null);
    if (preset === 'streetlight') {
      setCallerName('Lakshmi Narasimhan');
      setCallerPhone('+91-9840211223');
      setCategoryCode('C');
      setSubcategoryId('');
      setTitle('Broken streetlights & open junction box near school bus stop');
      setDescription(
        'Four consecutive streetlamps near Adyar bus stand have been out since Monday, and a live wire box cover is open near the school crossing.'
      );
      setLandmark('Gandhi Nagar Bus Stop, Sardar Patel Road, Adyar');
      const adyar = wards.find((w) => w.ward_number === 173);
      setWardId(adyar ? adyar.id : '');
      setIsEmergency(true);
      setNeedsEvidenceLink(true);
    } else {
      setCallerName('Senthil Kumar');
      setCallerPhone('+91-9443188990');
      setCategoryCode('A');
      setSubcategoryId('');
      setTitle('Sewage overflow blocking entrance of KK Nagar clinic');
      setDescription(
        'Blocked underground sewer line causing sewage overflow onto Alagar Kovil Main Road right outside the hospital clinic entrance.'
      );
      setLandmark('Opposite KK Nagar Primary Clinic, Madurai');
      const mdu = wards.find((w) => w.ward_number === 24);
      setWardId(mdu ? mdu.id : '');
      setIsEmergency(false);
      setNeedsEvidenceLink(true);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const resp = await api.submitVoiceIntake({
        caller_name: callerName.trim(),
        caller_phone: callerPhone.trim(),
        category_code: categoryCode,
        subcategory_id: subcategoryId === '' ? null : Number(subcategoryId),
        title: title.trim(),
        description: description.trim(),
        latitude: selectedWard?.center_lat ?? null,
        longitude: selectedWard?.center_lng ?? null,
        landmark: landmark.trim() || null,
        municipality_id: selectedWard?.municipality_id ?? null,
        ward_id: selectedWard?.id ?? null,
        is_emergency: isEmergency,
        checklist_responses: {},
        needs_evidence_link: needsEvidenceLink,
      });
      setIntakeResult(resp);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Voice intake submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-purple-50 px-3 py-1 text-xs font-bold text-purple-700 ring-1 ring-purple-200">
            <PhoneCall className="h-3.5 w-3.5" />
            Toll-Free 1913 AI Voice Helpline Simulator (No Login Needed)
          </div>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Simulated AI Voice Call & SMS Evidence Link
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Experience how citizens without smartphones or app accounts file grievances by phone and
            receive a one-tap WhatsApp/SMS evidence upload link.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => applyDemoPreset('streetlight')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:border-civic-600 hover:text-civic-700"
          >
            <Sparkles className="h-3.5 w-3.5 text-civic-600" />
            Load Chennai Live Wire Demo
          </button>
          <button
            type="button"
            onClick={() => applyDemoPreset('water')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:border-civic-600 hover:text-civic-700"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
            Load Madurai Sewage Demo
          </button>
        </div>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        {/* Left: Guided Voice Call Intake Form */}
        <form
          onSubmit={handleSubmit}
          className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600 text-white shadow-sm">
                <PhoneCall className="h-5 w-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">Guided Caller Intake</div>
                <div className="text-xs text-slate-500">
                  Submits directly to <code className="font-mono">POST /api/voice/intake</code>
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" />
              Call Active
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Caller Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={callerName}
                onChange={(e) => setCallerName(e.target.value)}
                placeholder="e.g. Lakshmi Narasimhan"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-600/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Caller Mobile Number *
              </label>
              <input
                type="tel"
                required
                minLength={6}
                value={callerPhone}
                onChange={(e) => setCallerPhone(e.target.value)}
                placeholder="+91-9840211223"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-600/20"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Category (A–H) *
              </label>
              <select
                value={categoryCode}
                onChange={(e) => {
                  setCategoryCode(e.target.value);
                  setSubcategoryId('');
                }}
                disabled={loadingMaster}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-purple-600"
              >
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Subcategory
              </label>
              <select
                value={subcategoryId}
                onChange={(e) => setSubcategoryId(e.target.value ? Number(e.target.value) : '')}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-purple-600"
              >
                <option value="">Optional issue subtype...</option>
                {selectedCategory?.subcategories.map((sc) => (
                  <option key={sc.id} value={sc.id}>
                    {sc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Spoken Issue Summary *
            </label>
            <input
              type="text"
              required
              minLength={4}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Streetlights out along Sardar Patel Road"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-600/20"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
              Spoken Complaint Transcript / Details *
            </label>
            <textarea
              required
              rows={3}
              minLength={10}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the civic issue as the caller would report it over the phone..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-purple-600 focus:ring-2 focus:ring-purple-600/20"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Spoken Landmark / Area
              </label>
              <input
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="Near bus stop, school, or temple"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-purple-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Approx. Area / Ward (Optional)
              </label>
              <select
                value={wardId}
                onChange={(e) => setWardId(e.target.value ? Number(e.target.value) : '')}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-purple-600"
              >
                <option value="">Caller didn't know ward (attach GPS via SMS)</option>
                {wards.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.municipality_code} — Ward {w.ward_number}: {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-xs font-bold text-rose-900">
                <AlertTriangle className="h-4 w-4 text-rose-600" />
                Emergency Voice Escalation
              </span>
              <input
                type="checkbox"
                checked={isEmergency}
                onChange={(e) => setIsEmergency(e.target.checked)}
                className="h-4 w-4 rounded border-rose-300 text-rose-600"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                <MessageSquare className="h-4 w-4 text-emerald-600" />
                Send SMS/WhatsApp Evidence Link
              </span>
              <input
                type="checkbox"
                checked={needsEvidenceLink}
                onChange={(e) => setNeedsEvidenceLink(e.target.checked)}
                className="h-4 w-4 rounded border-emerald-300 text-emerald-600"
              />
            </label>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-semibold text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-purple-600 px-5 py-3 text-sm font-bold text-white shadow-md transition hover:bg-purple-700 disabled:opacity-60"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            {submitting ? 'Registering Voice Grievance...' : 'Complete Call & Register Grievance'}
          </button>
        </form>

        {/* Right: Live AI Transcript & Simulated SMS/WhatsApp Phone Preview */}
        <div className="space-y-6 lg:col-span-5">
          {/* Transcript Card */}
          <div className="rounded-3xl border border-slate-200 bg-slate-900 p-5 text-white shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                <Bot className="h-4 w-4" />
                Live AI Helpline Transcript
              </div>
              <span className="font-mono text-[11px] text-slate-400">CHANNEL: VOICE_BOT</span>
            </div>

            <div className="mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
              {transcript.map((msg, i) => (
                <div
                  key={i}
                  className={`flex gap-2.5 ${msg.speaker === 'CALLER' ? 'flex-row-reverse' : ''}`}
                >
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                      msg.speaker === 'AI' ? 'bg-sky-500/20 text-sky-300' : 'bg-purple-500/30 text-purple-200'
                    }`}
                  >
                    {msg.speaker === 'AI' ? <Bot className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                  </div>
                  <div
                    className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      msg.speaker === 'AI'
                        ? 'bg-slate-800 text-slate-100'
                        : 'bg-purple-600 text-white'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Simulated SMS/WhatsApp Card on Success */}
          {intakeResult && (
            <div className="overflow-hidden rounded-3xl border-2 border-emerald-400 bg-white shadow-xl">
              <div className="flex items-center justify-between bg-emerald-600 px-5 py-3.5 text-white">
                <div className="flex items-center gap-2 text-sm font-bold">
                  <Smartphone className="h-4 w-4" />
                  Simulated SMS / WhatsApp Received
                </div>
                <CheckCircle2 className="h-4 w-4 text-emerald-100" />
              </div>

              <div className="space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-base font-extrabold text-civic-800">
                    {intakeResult.ticket_no}
                  </span>
                  <PriorityBadge
                    band={intakeResult.priority_band}
                    score={intakeResult.priority_score}
                  />
                </div>

                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs leading-relaxed text-emerald-950">
                  <div className="font-bold text-emerald-800">Multi-Portal Municipal Routing System (SMS/WhatsApp)</div>
                  <p className="mt-1">{intakeResult.sms_preview}</p>
                </div>

                <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <MapPin className="h-3.5 w-3.5 text-civic-600" />
                    Routed Jurisdiction
                  </div>
                  <div className="mt-1">
                    {intakeResult.routed_ward.ward_number
                      ? `Ward ${intakeResult.routed_ward.ward_number} (${intakeResult.routed_ward.ward_name}) • ${
                          intakeResult.routed_ward.subdivision_name || intakeResult.routed_ward.municipality_name
                        }`
                      : 'Pending GPS pin — caller can drop GPS pin on the evidence link below!'}
                  </div>
                </div>

                {intakeResult.evidence_upload_link && (
                  <Link
                    to={intakeResult.evidence_upload_link}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-emerald-700"
                  >
                    Open Token-Free Evidence Upload Link
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
