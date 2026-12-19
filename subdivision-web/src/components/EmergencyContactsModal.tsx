import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  Phone,
  PhoneCall,
  Plus,
  Save,
  Siren,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { EmergencyContact } from '../types/api';

const CATEGORY_OPTIONS = [
  { code: '', label: 'All Categories / Local Office General' },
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
  subdivisionId: number | null;
  canEdit: boolean;
}

function ApprovalBadge({ contact }: { contact: EmergencyContact }) {
  if (contact.approval_status === 'PENDING_APPROVAL') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-extrabold text-amber-900 ring-1 ring-amber-300">
        <Clock className="h-3 w-3" />
        Pending Main Office Approval
      </span>
    );
  }
  if (contact.approval_status === 'REJECTED') {
    return (
      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-extrabold text-rose-800">
        Rejected
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
        contact.is_active
          ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
          : 'bg-slate-200 text-slate-600'
      }`}
    >
      {contact.is_active ? (
        <>
          <CheckCircle2 className="h-3 w-3" />
          Approved &amp; Live
        </>
      ) : (
        'Paused'
      )}
    </span>
  );
}

export function EmergencyContactsModal({
  isOpen,
  onClose,
  municipalityId,
  subdivisionId,
  canEdit,
}: Props) {
  const [mainOfficeContacts, setMainOfficeContacts] = useState<EmergencyContact[]>([]);
  const [subdivisionContacts, setSubdivisionContacts] = useState<EmergencyContact[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const [newWingName, setNewWingName] = useState('');
  const [newContactPerson, setNewContactPerson] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [savingNew, setSavingNew] = useState(false);

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editCategory, setEditCategory] = useState('');
  const [editWingName, setEditWingName] = useState('');
  const [editContactPerson, setEditContactPerson] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadContacts = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getEmergencyContacts({
        municipalityId,
        subdivisionId: subdivisionId ?? undefined,
        includeInactive: canEdit,
        includePending: canEdit,
      });
      setMainOfficeContacts(data.main_office_contacts);
      setSubdivisionContacts(data.subdivision_contacts);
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
      loadContacts();
    }
  }, [isOpen, municipalityId, subdivisionId]);

  if (!isOpen) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setError(null);
    setSuccess(null);
    setSavingNew(true);
    try {
      await api.createEmergencyContact({
        municipality_id: municipalityId,
        subdivision_id: subdivisionId,
        office_level: 'SUBDIVISION',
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
      setShowAddForm(false);
      setSuccess(
        'Submitted! Your local subdivision emergency number is now Pending Main Office Approval before going live to citizens.'
      );
      await loadContacts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit subdivision contact.');
    } finally {
      setSavingNew(false);
    }
  };

  const startEdit = (c: EmergencyContact) => {
    setEditingId(c.id);
    setEditCategory(c.category_code || '');
    setEditWingName(c.wing_name);
    setEditContactPerson(c.contact_person || '');
    setEditPhone(c.phone_number);
    setEditNotes(c.notes || '');
    setError(null);
    setSuccess(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId == null || !canEdit) return;
    setError(null);
    setSuccess(null);
    setSavingEdit(true);
    try {
      await api.updateEmergencyContact(editingId, {
        office_level: 'SUBDIVISION',
        subdivision_id: subdivisionId,
        category_code: editCategory || null,
        wing_name: editWingName.trim(),
        contact_person: editContactPerson.trim() || null,
        phone_number: editPhone.trim(),
        notes: editNotes.trim() || null,
      });
      setEditingId(null);
      setSuccess(
        'Update submitted! Main Office must re-approve the updated number before it goes live to citizens.'
      );
      await loadContacts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update subdivision contact.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D2420]/70 p-4 backdrop-blur-md">
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-[#D9E6E2] bg-white shadow-2xl">
        {/* Header — Deep Pine-Slate with Calm Accent Strip */}
        <div className="relative flex items-center justify-between gap-3 bg-[#0D2420] px-6 py-4 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden select-none"
          >
            <div className="calm-field-sheen absolute -inset-y-6 left-0 w-36" />
            <div className="calm-accent-strip absolute inset-x-0 bottom-0 h-[2px] opacity-85" />
          </div>
          <div className="relative z-10 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#CE8278]/40 bg-[#CE8278]/20 text-[#F2B5AD]">
              <Siren className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold tracking-tight">
                Two-Tier Emergency Control Room Contacts
              </h2>
              <p className="text-xs text-emerald-100/80">
                {canEdit
                  ? 'Submit or update your Local Subdivision emergency number (requires Main Office approval to publish).'
                  : 'Quick-dial Main Office and Local Subdivision emergency numbers for your corporation.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="relative z-10 rounded-xl border border-white/10 bg-white/10 p-2 text-white hover:bg-white/20"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3">
          <span className="text-xs font-bold text-slate-600">
            Corporation #{municipalityId ?? '—'} • Subdivision #{subdivisionId ?? '—'}
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setShowAddForm((prev) => !prev);
                setEditingId(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-field-700 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-field-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {showAddForm ? 'Close Submission Form' : 'Submit Local Emergency Number'}
            </button>
          )}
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

          {canEdit && showAddForm && (
            <form
              onSubmit={handleCreate}
              className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold uppercase tracking-wide text-field-900">
                  Submit Subdivision / Local Office Emergency Number
                </div>
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900">
                  Sent to Main Office for Approval
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700">
                    Local Emergency Desk / Wing Name *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={newWingName}
                    onChange={(e) => setNewWingName(e.target.value)}
                    placeholder="e.g. Zone Water & Drainage Rapid Desk"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700">
                    Emergency Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    minLength={3}
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="e.g. +91-9445190199"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-xs font-bold"
                  />
                </div>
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
                    Duty Officer / Supervisor
                  </label>
                  <input
                    type="text"
                    value={newContactPerson}
                    onChange={(e) => setNewContactPerson(e.target.value)}
                    placeholder="e.g. Assistant Engineer on Duty"
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Optional shift notes (e.g. 24x7 rapid local dispatch desk)"
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNew}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-field-700 px-4 py-1.5 text-xs font-bold text-white hover:bg-field-800 disabled:opacity-60"
                >
                  {savingNew ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Submit for Main Office Approval
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs font-semibold text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-field-600" />
              Loading two-tier emergency contacts...
            </div>
          ) : (
            <>
              {/* Section 1: Subdivision / Local Office Numbers */}
              <section>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                    <PhoneCall className="h-4 w-4 text-field-600" />
                    Your Subdivision / Local Office Emergency Numbers ({subdivisionContacts.length})
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Shown to citizens inside your local wards after Main Office approval
                  </span>
                </div>

                {subdivisionContacts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                    No local subdivision emergency numbers submitted yet.
                    {canEdit ? ' Click "Submit Local Emergency Number" above to add one.' : ''}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {subdivisionContacts.map((c) => {
                      const isEditing = canEdit && editingId === c.id;
                      if (isEditing) {
                        return (
                          <form
                            key={c.id}
                            onSubmit={handleSaveEdit}
                            className="space-y-2 rounded-2xl border-2 border-field-600 bg-emerald-50/40 p-4"
                          >
                            <div className="text-[11px] font-bold text-amber-800">
                              Saving changes sends this number back for Main Office re-approval.
                            </div>
                            <input
                              type="text"
                              required
                              value={editWingName}
                              onChange={(e) => setEditWingName(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="tel"
                                required
                                value={editPhone}
                                onChange={(e) => setEditPhone(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-bold"
                              />
                              <select
                                value={editCategory}
                                onChange={(e) => setEditCategory(e.target.value)}
                                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
                              >
                                {CATEGORY_OPTIONS.map((opt) => (
                                  <option key={opt.code} value={opt.code}>
                                    {opt.code ? `Cat ${opt.code}` : 'General'}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <input
                              type="text"
                              value={editContactPerson}
                              onChange={(e) => setEditContactPerson(e.target.value)}
                              placeholder="Duty Officer"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <input
                              type="text"
                              value={editNotes}
                              onChange={(e) => setEditNotes(e.target.value)}
                              placeholder="Notes"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                            />
                            <div className="flex justify-end gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={savingEdit}
                                className="inline-flex items-center gap-1 rounded-lg bg-field-700 px-3 py-1 text-xs font-bold text-white"
                              >
                                {savingEdit ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Save className="h-3 w-3" />
                                )}
                                Resubmit
                              </button>
                            </div>
                          </form>
                        );
                      }

                      return (
                        <div
                          key={c.id}
                          className={`flex flex-col justify-between rounded-2xl border p-4 ${
                            c.approval_status === 'PENDING_APPROVAL'
                              ? 'border-amber-300 bg-amber-50/40'
                              : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div>
                            <div className="flex flex-wrap items-center justify-between gap-1.5">
                              <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900">
                                {c.category_code ? `Cat ${c.category_code}` : 'Local Office'}
                              </span>
                              <ApprovalBadge contact={c} />
                            </div>
                            <div className="mt-2 text-sm font-extrabold text-slate-900">
                              {c.wing_name}
                            </div>
                            {c.contact_person && (
                              <div className="text-xs font-medium text-slate-600">
                                {c.contact_person}
                              </div>
                            )}
                            {c.notes && <p className="mt-1 text-[11px] text-slate-500">{c.notes}</p>}
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                            <a
                              href={`tel:${c.phone_number.replace(/[^+\d]/g, '')}`}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-2.5 py-1.5 font-mono text-xs font-extrabold text-red-800 ring-1 ring-red-200 hover:bg-red-100"
                            >
                              <PhoneCall className="h-3.5 w-3.5" />
                              {c.phone_number}
                            </a>
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => startEdit(c)}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-slate-800"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Section 2: Municipal Main Office Emergency Numbers (Read-Only Reference) */}
              <section className="border-t border-slate-200 pt-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
                    <Building2 className="h-4 w-4 text-red-600" />
                    Municipal Main Office Emergency Numbers ({mainOfficeContacts.length})
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Managed by Main Office • Quick-dial escalation lines
                  </span>
                </div>

                {mainOfficeContacts.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No Main Office emergency numbers found for this corporation.
                  </p>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    {mainOfficeContacts.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3.5"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-extrabold text-slate-900">
                            {c.wing_name}
                          </div>
                          <div className="truncate text-[11px] text-slate-600">
                            {c.contact_person || c.municipality_name || 'Main Office Duty Desk'}
                          </div>
                          <div className="mt-0.5 font-mono text-xs font-bold text-red-700">
                            {c.phone_number}
                          </div>
                        </div>
                        <a
                          href={`tel:${c.phone_number.replace(/[^+\d]/g, '')}`}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-red-700"
                        >
                          <Phone className="h-3 w-3" />
                          Call
                        </a>
                      </div>
                    ))}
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
            National Helplines: 101 (Fire) • 112 (Emergency)
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
