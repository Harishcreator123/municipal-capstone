import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  MapPin,
  Phone,
  PhoneCall,
  Plus,
  Save,
  ShieldCheck,
  Siren,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { EmergencyContact, Municipality, Subdivision } from '../types/api';

const CATEGORY_OPTIONS = [
  { code: '', label: 'All Categories / Citywide' },
  { code: 'H', label: 'H — Fire & Emergency Rescue' },
  { code: 'A', label: 'A — Water Supply & Drainage' },
  { code: 'B', label: 'B — Solid Waste & Sanitation' },
  { code: 'C', label: 'C — Roads & Streetlights' },
  { code: 'D', label: 'D — Public Health & Hygiene' },
  { code: 'E', label: 'E — Parks & Public Spaces' },
  { code: 'F', label: 'F — Building & Street Rules' },
  { code: 'G', label: 'G — Certificates, Tax & Office Services' },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  municipalityId: number | null;
  municipalities: Municipality[];
  isAdmin: boolean;
  onContactsChanged?: () => void;
}

export function EmergencyContactsPanel({
  isOpen,
  onClose,
  municipalityId,
  municipalities,
  isAdmin,
  onContactsChanged,
}: Props) {
  const [mainOfficeContacts, setMainOfficeContacts] = useState<EmergencyContact[]>([]);
  const [subdivisionContacts, setSubdivisionContacts] = useState<EmergencyContact[]>([]);
  const [subdivisions, setSubdivisions] = useState<Subdivision[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Filter municipality inside modal for SYSTEM_ADMIN
  const [filterMuniId, setFilterMuniId] = useState<number | ''>(municipalityId ?? '');

  // New contact form state (supports both MAIN_OFFICE and SUBDIVISION creation)
  const [showAddForm, setShowAddForm] = useState(false);
  const [newOfficeLevel, setNewOfficeLevel] = useState<'MAIN_OFFICE' | 'SUBDIVISION'>('MAIN_OFFICE');
  const [newMuniId, setNewMuniId] = useState<number | ''>(municipalityId ?? '');
  const [newSubdivisionId, setNewSubdivisionId] = useState<number | ''>('');
  const [newCategory, setNewCategory] = useState('');
  const [newWingName, setNewWingName] = useState('');
  const [newContactPerson, setNewContactPerson] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  // Inline edit state
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editOfficeLevel, setEditOfficeLevel] = useState<'MAIN_OFFICE' | 'SUBDIVISION'>('MAIN_OFFICE');
  const [editSubdivisionId, setEditSubdivisionId] = useState<number | ''>('');
  const [editCategory, setEditCategory] = useState('');
  const [editWingName, setEditWingName] = useState('');
  const [editContactPerson, setEditContactPerson] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Approval busy state
  const [approvingId, setApprovingId] = useState<number | null>(null);

  useEffect(() => {
    setFilterMuniId(municipalityId ?? '');
    setNewMuniId(municipalityId ?? '');
  }, [municipalityId]);

  const effectiveMuni = isAdmin
    ? filterMuniId === ''
      ? null
      : Number(filterMuniId)
    : municipalityId;

  const loadAll = async () => {
    setLoading(true);
    setError(null);
    try {
      const [contactsData, subList] = await Promise.all([
        api.getEmergencyContacts({
          municipalityId: effectiveMuni,
          includeInactive: true,
          includePending: true,
        }),
        api.getSubdivisions(effectiveMuni).catch(() => [] as Subdivision[]),
      ]);
      setMainOfficeContacts(contactsData.main_office_contacts);
      setSubdivisionContacts(contactsData.subdivision_contacts);
      setSubdivisions(subList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load emergency duty contacts.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      setSuccess(null);
      setEditingId(null);
      loadAll();
    }
  }, [isOpen, effectiveMuni]);

  const pendingSubCount = useMemo(
    () => subdivisionContacts.filter((c) => c.approval_status === 'PENDING_APPROVAL').length,
    [subdivisionContacts]
  );

  const filteredSubdivisionsForNew = useMemo(() => {
    const targetMuni = isAdmin
      ? newMuniId === ''
        ? effectiveMuni
        : Number(newMuniId)
      : municipalityId;
    if (!targetMuni) return subdivisions;
    return subdivisions.filter((s) => s.municipality_id === targetMuni);
  }, [subdivisions, isAdmin, newMuniId, effectiveMuni, municipalityId]);

  if (!isOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (newOfficeLevel === 'SUBDIVISION' && newSubdivisionId === '') {
      setError('Please select the target Subdivision / Local Office.');
      return;
    }
    setSavingNew(true);
    try {
      const targetMuni = isAdmin
        ? newMuniId === ''
          ? effectiveMuni
          : Number(newMuniId)
        : municipalityId;
      await api.createEmergencyContact({
        municipality_id: targetMuni ?? null,
        subdivision_id: newOfficeLevel === 'SUBDIVISION' ? Number(newSubdivisionId) : null,
        office_level: newOfficeLevel,
        category_code: newCategory || null,
        wing_name: newWingName.trim(),
        contact_person: newContactPerson.trim() || null,
        phone_number: newPhone.trim(),
        notes: newNotes.trim() || null,
        is_active: true,
      });
      setNewWingName('');
      setNewContactPerson('');
      setNewPhone('');
      setNewNotes('');
      setNewSubdivisionId('');
      setShowAddForm(false);
      setSuccess(
        `${
          newOfficeLevel === 'MAIN_OFFICE' ? 'Main Office' : 'Subdivision'
        } emergency number approved & immediately live in Citizen SOS Mode.`
      );
      await loadAll();
      onContactsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create emergency contact.');
    } finally {
      setSavingNew(false);
    }
  };

  const startEdit = (c: EmergencyContact) => {
    setEditingId(c.id);
    setEditOfficeLevel(c.office_level);
    setEditSubdivisionId(c.subdivision_id ?? '');
    setEditCategory(c.category_code || '');
    setEditWingName(c.wing_name);
    setEditContactPerson(c.contact_person || '');
    setEditPhone(c.phone_number);
    setEditNotes(c.notes || '');
    setEditActive(c.is_active);
    setError(null);
    setSuccess(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId == null) return;
    setError(null);
    setSuccess(null);
    setSavingEdit(true);
    try {
      await api.updateEmergencyContact(editingId, {
        office_level: editOfficeLevel,
        subdivision_id:
          editOfficeLevel === 'SUBDIVISION' && editSubdivisionId !== ''
            ? Number(editSubdivisionId)
            : null,
        category_code: editCategory || null,
        wing_name: editWingName.trim(),
        contact_person: editContactPerson.trim() || null,
        phone_number: editPhone.trim(),
        notes: editNotes.trim() || null,
        is_active: editActive,
      });
      setEditingId(null);
      setSuccess('Emergency duty contact updated & published.');
      await loadAll();
      onContactsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update emergency contact.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleApproveDecision = async (c: EmergencyContact, action: 'APPROVED' | 'REJECTED') => {
    setError(null);
    setSuccess(null);
    setApprovingId(c.id);
    try {
      await api.approveEmergencyContact(c.id, { action });
      setSuccess(
        action === 'APPROVED'
          ? `"${c.wing_name}" (${c.phone_number}) approved & published live for citizens in this subdivision.`
          : `"${c.wing_name}" submission rejected and hidden from citizens.`
      );
      await loadAll();
      onContactsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process approval decision.');
    } finally {
      setApprovingId(null);
    }
  };

  const handleToggleActive = async (c: EmergencyContact) => {
    setError(null);
    setSuccess(null);
    try {
      await api.updateEmergencyContact(c.id, { is_active: !c.is_active });
      setSuccess(`${c.wing_name} marked ${!c.is_active ? 'LIVE for Citizen SOS' : 'PAUSED'}.`);
      await loadAll();
      onContactsChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update contact status.');
    }
  };

  const renderContactCard = (c: EmergencyContact) => {
    const isEditing = editingId === c.id;
    const isPending = c.approval_status === 'PENDING_APPROVAL';
    const isRejected = c.approval_status === 'REJECTED';
    const isBusyApprove = approvingId === c.id;

    if (isEditing) {
      return (
        <form
          key={c.id}
          onSubmit={handleSaveEdit}
          className="space-y-2.5 rounded-2xl border-2 border-command-600 bg-indigo-50/30 p-4"
        >
          <div className="flex items-center justify-between text-xs font-extrabold text-command-900">
            <span>
              Editing {editOfficeLevel === 'MAIN_OFFICE' ? 'Main Office' : 'Subdivision'} Contact #
              {c.id}
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              {c.municipality_code || 'STATEWIDE'}
            </span>
          </div>

          <input
            type="text"
            required
            value={editWingName}
            onChange={(e) => setEditWingName(e.target.value)}
            placeholder="Wing / Control Room Name"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="tel"
              required
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              placeholder="Phone Number"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold"
            />
            <select
              value={editCategory}
              onChange={(e) => setEditCategory(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.code ? `Cat ${opt.code}` : 'Citywide'}
                </option>
              ))}
            </select>
          </div>
          {editOfficeLevel === 'SUBDIVISION' && (
            <select
              value={editSubdivisionId}
              onChange={(e) => setEditSubdivisionId(e.target.value ? Number(e.target.value) : '')}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              <option value="">Corporation-wide Subdivision Fallback</option>
              {subdivisions.map((s) => (
                <option key={s.id} value={s.id}>
                  [{s.municipality_code}] {s.name}
                </option>
              ))}
            </select>
          )}
          <input
            type="text"
            value={editContactPerson}
            onChange={(e) => setEditContactPerson(e.target.value)}
            placeholder="Duty Officer / Shift Desk"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            value={editNotes}
            onChange={(e) => setEditNotes(e.target.value)}
            placeholder="Operational notes"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
          />
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={editActive}
              onChange={(e) => setEditActive(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300"
            />
            Active &amp; Approved (Live in Citizen SOS Mode)
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditingId(null)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="inline-flex items-center gap-1 rounded-lg bg-command-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-command-700 disabled:opacity-60"
            >
              {savingEdit ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
              Save &amp; Approve
            </button>
          </div>
        </form>
      );
    }

    return (
      <div
        key={c.id}
        className={`flex flex-col justify-between rounded-2xl border p-4 transition ${
          isPending
            ? 'border-amber-400 bg-amber-50/70 ring-1 ring-amber-200'
            : isRejected
              ? 'border-rose-200 bg-rose-50/40 opacity-80'
              : c.is_active
                ? 'border-slate-200 bg-white shadow-sm'
                : 'border-slate-200 bg-slate-50 opacity-70'
        }`}
      >
        <div>
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                {c.municipality_code || 'ALL'}
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                  c.category_code === 'H'
                    ? 'bg-red-100 text-red-800'
                    : c.category_code
                      ? 'bg-indigo-100 text-indigo-800'
                      : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {c.category_code ? `Cat ${c.category_code}` : 'General'}
              </span>
            </div>

            {isPending ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-200 px-2 py-0.5 text-[10px] font-extrabold text-amber-950">
                <Clock className="h-3 w-3" />
                PENDING APPROVAL
              </span>
            ) : isRejected ? (
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                REJECTED
              </span>
            ) : (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                  c.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {c.is_active ? 'APPROVED & LIVE' : 'PAUSED'}
              </span>
            )}
          </div>

          <div className="mt-2 text-sm font-extrabold text-slate-900">{c.wing_name}</div>
          {c.subdivision_name && (
            <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold text-command-700">
              <MapPin className="h-3 w-3" />
              {c.subdivision_name}
            </div>
          )}
          {c.contact_person && (
            <div className="text-xs font-medium text-slate-600">{c.contact_person}</div>
          )}
          {c.notes && <p className="mt-1 text-[11px] leading-relaxed text-slate-500">{c.notes}</p>}
        </div>

        <div className="mt-3 space-y-2 border-t border-slate-200/70 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <a
              href={`tel:${c.phone_number.replace(/[^+\d]/g, '')}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 font-mono text-xs font-extrabold text-red-800 ring-1 ring-red-200 hover:bg-red-100"
            >
              <PhoneCall className="h-3.5 w-3.5" />
              {c.phone_number}
            </a>

            <div className="flex items-center gap-1.5">
              {!isPending && (
                <button
                  type="button"
                  onClick={() => handleToggleActive(c)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
                >
                  {c.is_active ? 'Pause' : 'Activate'}
                </button>
              )}
              <button
                type="button"
                onClick={() => startEdit(c)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
              >
                <Edit3 className="h-3 w-3" />
                Edit
              </button>
            </div>
          </div>

          {isPending && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isBusyApprove}
                onClick={() => handleApproveDecision(c, 'APPROVED')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-60"
              >
                {isBusyApprove ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                Approve &amp; Publish
              </button>
              <button
                type="button"
                disabled={isBusyApprove}
                onClick={() => handleApproveDecision(c, 'REJECTED')}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-60"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1A26]/70 p-4 backdrop-blur-md">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-[#DCE3EC] bg-white shadow-2xl">
        {/* Header — Deep Muted Slate-Navy with Calm Bottom Accent Strip */}
        <div className="relative flex flex-wrap items-center justify-between gap-3 bg-[#0F1A26] px-6 py-4 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden select-none"
          >
            <div className="calm-command-sheen absolute -inset-y-6 left-0 w-36" />
            <div className="calm-accent-strip absolute inset-x-0 bottom-0 h-[2px] opacity-85" />
          </div>
          <div className="relative z-10 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CE8278]/40 bg-[#CE8278]/20 text-[#F2B5AD]">
              <Siren className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight">
                Two-Tier Emergency Contact Control Center
              </h2>
              <p className="text-xs text-sky-100/80">
                Manage Municipal Main Office emergency lines directly &amp; approve Subdivision
                office submissions before they go live to citizens.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="relative z-10 rounded-xl border border-white/10 bg-white/10 p-2 text-white transition hover:bg-white/20"
            aria-label="Close emergency contacts modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && municipalities.length > 0 ? (
              <select
                value={filterMuniId}
                onChange={(e) => setFilterMuniId(e.target.value ? Number(e.target.value) : '')}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 outline-none focus:border-command-600"
              >
                <option value="">All Tamil Nadu Corporations</option>
                {municipalities.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.code})
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-800">
                Corporation Scope #{municipalityId ?? 'All'}
              </span>
            )}
            {pendingSubCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-extrabold text-amber-950 ring-1 ring-amber-300">
                <Clock className="h-3.5 w-3.5 text-amber-700" />
                {pendingSubCount} Subdivision Submission{pendingSubCount === 1 ? '' : 's'} Awaiting
                Approval
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-start gap-3">
            <div className="flex flex-col items-start">
              <button
                type="button"
                onClick={() => {
                  setNewOfficeLevel('MAIN_OFFICE');
                  setShowAddForm(true);
                  setEditingId(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Main Office Number
              </button>
              <span className="mt-1 text-[10px] font-medium text-slate-500">
                Tier 1: City-wide line — published live immediately
              </span>
            </div>
            <div className="flex flex-col items-start">
              <button
                type="button"
                onClick={() => {
                  setNewOfficeLevel('SUBDIVISION');
                  setShowAddForm(true);
                  setEditingId(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-command-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-command-700"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Subdivision Number
              </button>
              <span className="mt-1 text-[10px] font-medium text-slate-500">
                Tier 2: Local zone line — officer submissions require approval
              </span>
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          {/* Create Form */}
          {showAddForm && (
            <form
              onSubmit={handleCreate}
              className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold uppercase tracking-wide text-indigo-950">
                  Add &amp; Publish{' '}
                  {newOfficeLevel === 'MAIN_OFFICE'
                    ? 'Municipal Main Office'
                    : 'Subdivision / Local Office'}{' '}
                  Emergency Contact
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setNewOfficeLevel('MAIN_OFFICE')}
                    className={`rounded-md px-2.5 py-1 ${
                      newOfficeLevel === 'MAIN_OFFICE'
                        ? 'bg-red-600 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Main Office
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewOfficeLevel('SUBDIVISION')}
                    className={`rounded-md px-2.5 py-1 ${
                      newOfficeLevel === 'SUBDIVISION'
                        ? 'bg-command-600 text-white'
                        : 'text-slate-600'
                    }`}
                  >
                    Subdivision Office
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {isAdmin && municipalities.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700">
                      Corporation / Municipality
                    </label>
                    <select
                      value={newMuniId}
                      onChange={(e) => {
                        setNewMuniId(e.target.value ? Number(e.target.value) : '');
                        setNewSubdivisionId('');
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                    >
                      <option value="">Statewide (All Corporations)</option>
                      {municipalities.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {newOfficeLevel === 'SUBDIVISION' && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700">
                      Target Subdivision / Local Office *
                    </label>
                    <select
                      required
                      value={newSubdivisionId}
                      onChange={(e) =>
                        setNewSubdivisionId(e.target.value ? Number(e.target.value) : '')
                      }
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                    >
                      <option value="">Select subdivision...</option>
                      {filteredSubdivisionsForNew.map((s) => (
                        <option key={s.id} value={s.id}>
                          [{s.municipality_code}] {s.name} ({s.department_name})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold text-slate-700">
                    Category Wing
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700">
                    Control Room / Desk Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={newWingName}
                    onChange={(e) => setNewWingName(e.target.value)}
                    placeholder="e.g. Municipal Main Office 24x7 Emergency Control"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700">
                    Live Emergency Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    minLength={3}
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="e.g. 044-25619206 or +91-9445190101"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700">
                    Duty Officer / Supervisor (Optional)
                  </label>
                  <input
                    type="text"
                    value={newContactPerson}
                    onChange={(e) => setNewContactPerson(e.target.value)}
                    placeholder="e.g. Chief Duty Control Officer"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Optional operational notes (e.g. 24x7 emergency dispatch line)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNew}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-60"
                >
                  {savingNew ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save &amp; Publish Live
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs font-semibold text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-command-600" />
              Loading two-tier emergency contacts...
            </div>
          ) : (
            <>
              {/* Section 1: Municipal Main Office Numbers */}
              <section>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                    <Building2 className="h-4 w-4 text-red-600" />
                    1. Municipal Main Office Numbers ({mainOfficeContacts.length})
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Set directly by Main Office • Immediately live on Citizen SOS screen
                  </span>
                </div>
                {mainOfficeContacts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                    No Main Office emergency numbers configured for this scope.
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {mainOfficeContacts.map(renderContactCard)}
                  </div>
                )}
              </section>

              {/* Section 2: Subdivision / Local Office Numbers (with Approval Queue) */}
              <section className="border-t border-slate-200 pt-5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                    <MapPin className="h-4 w-4 text-command-600" />
                    2. Subdivision / Local Office Numbers ({subdivisionContacts.length})
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Subdivision submissions appear first — approve to publish for citizens in those
                    wards
                  </span>
                </div>
                {subdivisionContacts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                    No Subdivision emergency numbers found for this scope yet.
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {subdivisionContacts.map(renderContactCard)}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3 text-[11px] text-slate-500">
          <span className="inline-flex items-center gap-1.5">
            <Phone className="h-3.5 w-3.5 text-red-600" />
            Citizens in SOS Mode always see approved Main Office + Local Subdivision numbers + 101 /
            112
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
