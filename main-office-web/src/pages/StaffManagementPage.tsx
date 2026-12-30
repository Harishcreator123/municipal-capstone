import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Info,
  Loader2,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { api } from '../lib/api';
import type {
  CreatableStaffRole,
  LocalTeam,
  Municipality,
  StaffRoleName,
  StaffUser,
  Subdivision,
} from '../types/api';

const PAGE_SIZE = 25;

function getRoleTierBadge(role: StaffRoleName): { label: string; className: string } {
  switch (role) {
    case 'SYSTEM_ADMIN':
      return {
        label: 'Statewide Admin',
        className: 'border-[#DACCE8] bg-[#F4EFF9] text-[#5E477A]',
      };
    case 'MAIN_OFFICE':
      return {
        label: 'Tier 1 • Main Office',
        className: 'border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]',
      };
    case 'SUBDIVISION':
      return {
        label: 'Tier 2 • Subdivision',
        className: 'border-[#CED5EB] bg-[#EFF1F9] text-[#3F4E87]',
      };
    case 'LOCAL_TEAM':
      return {
        label: 'Tier 3 • Field Crew',
        className: 'border-[#C6E0D1] bg-[#EDF6F1] text-[#2D6A4F]',
      };
  }
}

export function StaffManagementPage() {
  const { user } = useAuth();
  const { scopeLabel } = useNotifications();
  const isSystemAdmin = user?.role === 'SYSTEM_ADMIN';

  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [countsByRole, setCountsByRole] = useState<Record<string, number>>({});
  const [demoMode, setDemoMode] = useState<boolean>(true);
  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);

  const [filterMunicipalityId, setFilterMunicipalityId] = useState<number | ''>('');
  const [filterRole, setFilterRole] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Add Officer / Field Crew modal state
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [createRole, setCreateRole] = useState<CreatableStaffRole>('SUBDIVISION');
  const [createMuniId, setCreateMuniId] = useState<number | ''>('');
  const [createSubId, setCreateSubId] = useState<number | ''>('');
  const [createTeamId, setCreateTeamId] = useState<number | ''>('');
  const [createFullName, setCreateFullName] = useState<string>('');
  const [createEmail, setCreateEmail] = useState<string>('');
  const [createPhone, setCreatePhone] = useState<string>('');
  const [createPassword, setCreatePassword] = useState<string>('');
  const [createSubdivisions, setCreateSubdivisions] = useState<Subdivision[]>([]);
  const [createTeams, setCreateTeams] = useState<LocalTeam[]>([]);
  const [loadingCreateSubs, setLoadingCreateSubs] = useState<boolean>(false);
  const [loadingCreateTeams, setLoadingCreateTeams] = useState<boolean>(false);
  const [createBusy, setCreateBusy] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Officer modal state
  const [editingStaff, setEditingStaff] = useState<StaffUser | null>(null);
  const [editFullName, setEditFullName] = useState<string>('');
  const [editPhone, setEditPhone] = useState<string>('');
  const [editSubId, setEditSubId] = useState<number | ''>('');
  const [editTeamId, setEditTeamId] = useState<number | ''>('');
  const [editSubdivisions, setEditSubdivisions] = useState<Subdivision[]>([]);
  const [editTeams, setEditTeams] = useState<LocalTeam[]>([]);
  const [editBusy, setEditBusy] = useState<boolean>(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getMunicipalities()
      .then((list) => setMunicipalities(list))
      .catch(() => {
        // Non-blocking
      });
  }, []);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await api.listStaffUsers({
        municipality_id: isSystemAdmin && filterMunicipalityId !== '' ? filterMunicipalityId : null,
        role: filterRole || null,
        include_inactive: true,
      });
      setStaff(resp.items);
      setCountsByRole(resp.counts_by_role || {});
      setDemoMode(resp.demo_mode);
      setPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load staff accounts.');
    } finally {
      setLoading(false);
    }
  }, [isSystemAdmin, filterMunicipalityId, filterRole]);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  // Client-side instant search across fetched staff list
  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return staff;
    return staff.filter((item) => {
      return (
        item.full_name.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        (item.municipality_code || '').toLowerCase().includes(q) ||
        (item.municipality_name || '').toLowerCase().includes(q) ||
        (item.subdivision_name || '').toLowerCase().includes(q) ||
        (item.local_team_name || '').toLowerCase().includes(q)
      );
    });
  }, [staff, search]);

  const totalPages = Math.max(1, Math.ceil(filteredStaff.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStaff.slice(start, start + PAGE_SIZE);
  }, [filteredStaff, safePage]);

  useEffect(() => {
    setPage(1);
  }, [search]);

  // Load subdivisions whenever create modal's corporation changes
  useEffect(() => {
    if (!createOpen || createMuniId === '') {
      setCreateSubdivisions([]);
      return;
    }
    let active = true;
    setLoadingCreateSubs(true);
    api
      .getSubdivisions(createMuniId)
      .then((list) => {
        if (!active) return;
        setCreateSubdivisions(list);
      })
      .catch(() => {
        if (active) setCreateSubdivisions([]);
      })
      .finally(() => {
        if (active) setLoadingCreateSubs(false);
      });
    return () => {
      active = false;
    };
  }, [createOpen, createMuniId]);

  // Load local teams whenever create modal's subdivision changes
  useEffect(() => {
    if (!createOpen || createRole !== 'LOCAL_TEAM' || createSubId === '') {
      setCreateTeams([]);
      return;
    }
    let active = true;
    setLoadingCreateTeams(true);
    api
      .getTeams({ subdivisionId: createSubId })
      .then((list) => {
        if (!active) return;
        setCreateTeams(list);
      })
      .catch(() => {
        if (active) setCreateTeams([]);
      })
      .finally(() => {
        if (active) setLoadingCreateTeams(false);
      });
    return () => {
      active = false;
    };
  }, [createOpen, createRole, createSubId]);

  // Load subdivisions & teams when editing a Tier 2 or Tier 3 staff account
  useEffect(() => {
    if (!editingStaff || !editingStaff.municipality_id) {
      setEditSubdivisions([]);
      return;
    }
    if (editingStaff.role !== 'SUBDIVISION' && editingStaff.role !== 'LOCAL_TEAM') {
      setEditSubdivisions([]);
      return;
    }
    let active = true;
    api
      .getSubdivisions(editingStaff.municipality_id)
      .then((list) => {
        if (active) setEditSubdivisions(list);
      })
      .catch(() => {
        if (active) setEditSubdivisions([]);
      });
    return () => {
      active = false;
    };
  }, [editingStaff]);

  useEffect(() => {
    if (!editingStaff || editingStaff.role !== 'LOCAL_TEAM' || editSubId === '') {
      setEditTeams([]);
      return;
    }
    let active = true;
    api
      .getTeams({ subdivisionId: editSubId })
      .then((list) => {
        if (active) setEditTeams(list);
      })
      .catch(() => {
        if (active) setEditTeams([]);
      });
    return () => {
      active = false;
    };
  }, [editingStaff, editSubId]);

  const openCreateModal = () => {
    setCreateError(null);
    setCreateFullName('');
    setCreateEmail('');
    setCreatePhone('');
    setCreatePassword('');
    setCreateRole('SUBDIVISION');
    const defaultMuni = isSystemAdmin
      ? filterMunicipalityId !== ''
        ? filterMunicipalityId
        : (municipalities[0]?.id ?? '')
      : (user?.municipality_id ?? '');
    setCreateMuniId(defaultMuni);
    setCreateSubId('');
    setCreateTeamId('');
    setCreateOpen(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const targetMuniId = isSystemAdmin ? createMuniId : (user?.municipality_id ?? '');
    if (targetMuniId === '') {
      setCreateError('Please select a Municipal Corporation.');
      return;
    }
    if ((createRole === 'SUBDIVISION' || createRole === 'LOCAL_TEAM') && createSubId === '') {
      setCreateError('Please select a Subdivision / Department office.');
      return;
    }
    if (createRole === 'LOCAL_TEAM' && createTeamId === '') {
      setCreateError('Please select a Local Field Team.');
      return;
    }
    if (createPassword.length < 8) {
      setCreateError('Password must be at least 8 characters long.');
      return;
    }

    setCreateBusy(true);
    try {
      const created = await api.createStaffUser({
        full_name: createFullName.trim(),
        email: createEmail.trim().toLowerCase(),
        phone: createPhone.trim() || null,
        password: createPassword,
        role: createRole,
        municipality_id: Number(targetMuniId),
        subdivision_id:
          createRole === 'SUBDIVISION' || createRole === 'LOCAL_TEAM' ? Number(createSubId) : null,
        local_team_id: createRole === 'LOCAL_TEAM' ? Number(createTeamId) : null,
      });
      setCreateOpen(false);
      setNotice(`Created ${created.role.replace(/_/g, ' ')} account for ${created.full_name} (${created.email}).`);
      await loadStaff();
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Unable to create staff account.');
    } finally {
      setCreateBusy(false);
    }
  };

  const canManageAccount = (target: StaffUser): boolean => {
    if (!user) return false;
    if (target.role === 'SYSTEM_ADMIN') return false;
    if (isSystemAdmin) return true;
    // MAIN_OFFICE can manage Tier 2 & Tier 3 inside own corporation
    return (
      (target.role === 'SUBDIVISION' || target.role === 'LOCAL_TEAM') &&
      target.municipality_id === user.municipality_id
    );
  };

  const handleToggleActive = async (target: StaffUser) => {
    if (!user || target.id === user.id) return;
    setError(null);
    setNotice(null);
    setTogglingId(target.id);
    try {
      const updated = await api.updateStaffUser(target.id, { is_active: !target.is_active });
      setStaff((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setNotice(
        `${updated.full_name} (${updated.email}) is now ${updated.is_active ? 'Active' : 'Inactive'}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update staff status.');
    } finally {
      setTogglingId(null);
    }
  };

  const openEditModal = (target: StaffUser) => {
    setEditError(null);
    setEditingStaff(target);
    setEditFullName(target.full_name);
    setEditPhone(target.phone || '');
    setEditSubId(target.subdivision_id ?? '');
    setEditTeamId(target.local_team_id ?? '');
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;
    setEditError(null);

    if (
      (editingStaff.role === 'SUBDIVISION' || editingStaff.role === 'LOCAL_TEAM') &&
      editSubId === ''
    ) {
      setEditError('Please select a Subdivision / Department office.');
      return;
    }
    if (editingStaff.role === 'LOCAL_TEAM' && editTeamId === '') {
      setEditError('Please select a Local Field Team.');
      return;
    }

    setEditBusy(true);
    try {
      const payload: {
        full_name?: string;
        phone?: string | null;
        subdivision_id?: number | null;
        local_team_id?: number | null;
      } = {
        full_name: editFullName.trim(),
        phone: editPhone.trim() || null,
      };
      if (editingStaff.role === 'SUBDIVISION') {
        payload.subdivision_id = Number(editSubId);
      } else if (editingStaff.role === 'LOCAL_TEAM') {
        payload.subdivision_id = Number(editSubId);
        payload.local_team_id = Number(editTeamId);
      }
      const updated = await api.updateStaffUser(editingStaff.id, payload);
      setStaff((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      setEditingStaff(null);
      setNotice(`Updated office details for ${updated.full_name}.`);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to save staff changes.');
    } finally {
      setEditBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-extrabold tracking-tight text-[#0F1A26] sm:text-3xl">
              Staff &amp; Offices
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C8DFEE] bg-[#EBF4FA] px-3 py-1 text-xs font-bold text-[#1D4E89]">
              <Building2 className="h-3.5 w-3.5 text-[#2E859E]" />
              Scope: {scopeLabel}
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-600">
            {isSystemAdmin
              ? 'Manage Tier 1 Main Office officers, Tier 2 Subdivision supervisors, and Tier 3 Local Field Crews across all Tamil Nadu corporations.'
              : 'Manage Tier 2 Subdivision supervisors and Tier 3 Local Field Crews within your municipal corporation.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadStaff}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DCE3EC] bg-white px-3.5 py-2 text-xs font-bold text-slate-700 shadow-sm transition hover:bg-[#F5F8FB]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#2E859E] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#246C82]"
          >
            <Plus className="h-4 w-4" />
            Add Officer / Field Crew
          </button>
        </div>
      </div>

      {/* Prototype Governance Info Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#C8DFEE] bg-[#EBF4FA] px-4 py-3 text-xs text-[#1D4E89]">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2E859E]" />
          <span>
            Demo quick-select logins are for prototype testing and can be disabled with{' '}
            <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#0F1A26]">
              DEMO_MODE=false
            </code>{' '}
            for official rollout.
          </span>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-extrabold uppercase ${
            demoMode
              ? 'border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12]'
              : 'border-[#C6E0D1] bg-[#EDF6F1] text-[#2D6A4F]'
          }`}
        >
          {demoMode ? 'DEMO_MODE: ON' : 'PRODUCTION MODE'}
        </span>
      </div>

      {/* Compact 4-Card Role Summary Strip */}
      <section className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <div className="calm-card overflow-hidden">
          <div className="h-[3px] w-full bg-[#559EA0]" />
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Visible Staff</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#C1E0E0] bg-[#E9F5F5] text-[#0F6B6E]">
                <Users className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#0F1A26]">
              {staff.length}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">In current filter scope</div>
          </div>
        </div>

        <div className="calm-card overflow-hidden">
          <div className="h-[3px] w-full bg-[#5B97B8]" />
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Tier 1 • Main Office</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]">
                <Shield className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#1D4E89]">
              {countsByRole.MAIN_OFFICE ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Corporation command officers</div>
          </div>
        </div>

        <div className="calm-card overflow-hidden">
          <div className="h-[3px] w-full bg-[#7382B5]" />
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Tier 2 • Subdivisions</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#CED5EB] bg-[#EFF1F9] text-[#3F4E87]">
                <Building2 className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#3F4E87]">
              {countsByRole.SUBDIVISION ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">Department &amp; zonal supervisors</div>
          </div>
        </div>

        <div className="calm-card overflow-hidden">
          <div className="h-[3px] w-full bg-[#74A88B]" />
          <div className="p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
              <span>Tier 3 • Field Crews</span>
              <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[#C6E0D1] bg-[#EDF6F1] text-[#2D6A4F]">
                <Wrench className="h-3.5 w-3.5" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold tabular-nums text-[#2D6A4F]">
              {countsByRole.LOCAL_TEAM ?? 0}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">On-ground execution teams</div>
          </div>
        </div>
      </section>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-[#C6E0D1] bg-[#EDF6F1] px-4 py-3 text-xs font-bold text-[#2D6A4F]">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="rounded-lg p-1 hover:bg-white/60"
            aria-label="Dismiss notice"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#E8C9C4] bg-[#FBF0EE] p-4 text-sm text-[#9A3D3D]">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="calm-card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          {isSystemAdmin && (
            <select
              aria-label="Filter by Corporation"
              value={filterMunicipalityId}
              onChange={(e) =>
                setFilterMunicipalityId(e.target.value ? Number(e.target.value) : '')
              }
              className="rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs font-semibold text-[#0F1A26] outline-none transition focus:border-[#2E859E] focus:bg-white"
            >
              <option value="">All Corporations ({municipalities.length})</option>
              {municipalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>
          )}

          <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#DCE3EC] bg-[#F4F7FA] p-1">
            {[
              { value: '', label: 'All' },
              { value: 'MAIN_OFFICE', label: 'Main Office' },
              { value: 'SUBDIVISION', label: 'Subdivision' },
              { value: 'LOCAL_TEAM', label: 'Field Team' },
            ].map((opt) => (
              <button
                key={opt.value || 'ALL'}
                type="button"
                onClick={() => setFilterRole(opt.value)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  filterRole === opt.value
                    ? 'bg-[#0F1A26] text-white shadow-sm'
                    : 'text-slate-600 hover:bg-white hover:text-[#0F1A26]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search officer, email, city, subdivision..."
            className="w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] py-2 pl-9 pr-3 text-xs outline-none transition focus:border-[#2E859E] focus:bg-white focus:ring-2 focus:ring-[#2E859E]/20"
          />
        </div>
      </div>

      {/* Staff Directory Table */}
      <div className="calm-card overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center gap-2.5 py-20 text-sm font-semibold text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-[#2E859E]" />
            Loading municipal staff directory...
          </div>
        ) : filteredStaff.length === 0 ? (
          <div className="p-12 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]">
              <Users className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-bold text-[#0F1A26]">No staff accounts match your filter.</p>
            <p className="mt-1 text-xs text-slate-500">
              Try clearing the search query or click &ldquo;Add Officer / Field Crew&rdquo; to provision a new login.
            </p>
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-[#E6ECF3] text-left text-xs">
                <thead className="bg-[#F5F8FB] text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Officer / Lead</th>
                    <th className="px-4 py-3">Email</th>
                    <th className="px-4 py-3">Tier</th>
                    <th className="px-4 py-3">Corporation</th>
                    <th className="px-4 py-3">Subdivision / Field Crew</th>
                    <th className="px-4 py-3 text-right">Status &amp; Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2F6] bg-white">
                  {pageItems.map((item) => {
                    const tier = getRoleTierBadge(item.role);
                    const isSelf = item.id === user?.id;
                    const manageable = canManageAccount(item);
                    const busyRow = togglingId === item.id;

                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors hover:bg-[#F8FAFC] ${
                          !item.is_active ? 'opacity-65' : ''
                        }`}
                      >
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-bold text-[#0F1A26]">
                            {item.full_name}
                            {isSelf && (
                              <span className="ml-1.5 rounded-full bg-[#EBF4FA] px-2 py-0.5 text-[10px] font-bold text-[#1D4E89]">
                                You
                              </span>
                            )}
                          </div>
                          {item.phone && (
                            <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-slate-500">
                              <Phone className="h-3 w-3 text-slate-400" />
                              {item.phone}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <span className="font-mono text-[11px] font-semibold text-slate-700">
                            {item.email}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          <span
                            className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${tier.className}`}
                          >
                            {tier.label}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {item.municipality_code ? (
                            <div>
                              <span className="font-mono text-[11px] font-extrabold text-[#0F1A26]">
                                {item.municipality_code}
                              </span>
                              <div className="text-[11px] text-slate-500">
                                {item.municipality_name}
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#5E477A]">
                              Statewide (All TN)
                            </span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 align-top">
                          {item.subdivision_name ? (
                            <div className="max-w-xs">
                              <div className="font-semibold text-slate-800">
                                {item.subdivision_name}
                              </div>
                              {item.local_team_name && (
                                <div className="mt-0.5 text-[11px] font-medium text-[#2D6A4F]">
                                  Crew: {item.local_team_name}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Corporation HQ</span>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right align-top">
                          <div className="inline-flex items-center justify-end gap-2">
                            {manageable && (
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 transition hover:border-[#2E859E] hover:text-[#1D4E89]"
                              >
                                <Edit3 className="h-3 w-3" />
                                Edit
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={!manageable || isSelf || busyRow}
                              onClick={() => handleToggleActive(item)}
                              title={
                                isSelf
                                  ? 'Cannot deactivate your own account'
                                  : !manageable
                                    ? 'Managed by System Admin'
                                    : item.is_active
                                      ? 'Click to deactivate officer login'
                                      : 'Click to reactivate officer login'
                              }
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                                item.is_active
                                  ? 'border-[#C6E0D1] bg-[#EDF6F1] text-[#2D6A4F] hover:bg-[#e1f1e8]'
                                  : 'border-[#E8C9C4] bg-[#FBF0EE] text-[#9A3D3D] hover:bg-[#f6e3df]'
                              } disabled:cursor-not-allowed disabled:opacity-55`}
                            >
                              {busyRow ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : item.is_active ? (
                                <UserCheck className="h-3 w-3" />
                              ) : (
                                <UserX className="h-3 w-3" />
                              )}
                              {item.is_active ? 'Active' : 'Inactive'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6ECF3] bg-[#F8FAFC] px-4 py-3 text-xs text-slate-600">
              <span className="tabular-nums">
                Showing <strong>{(safePage - 1) * PAGE_SIZE + 1}</strong>–
                <strong>{Math.min(safePage * PAGE_SIZE, filteredStaff.length)}</strong> of{' '}
                <strong>{filteredStaff.length}</strong> staff accounts
              </span>
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 font-bold text-slate-700 transition hover:bg-[#EEF2F6] disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="px-2 font-mono text-[11px] font-bold tabular-nums">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#DCE3EC] bg-white px-2.5 py-1.5 font-bold text-slate-700 transition hover:bg-[#EEF2F6] disabled:opacity-45"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Add Officer / Field Crew Modal */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1A26]/60 p-4 backdrop-blur-sm">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#DCE3EC] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6ECF3] bg-[#F5F8FB] px-6 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]">
                  <UserPlus className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-base font-extrabold text-[#0F1A26]">
                    Add Officer / Field Crew
                  </h2>
                  <p className="text-xs text-slate-500">
                    Provision a real login scoped to its corporation, subdivision, or field crew.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
                aria-label="Close modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4 p-6">
              {createError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#E8C9C4] bg-[#FBF0EE] p-3 text-xs font-semibold text-[#9A3D3D]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              )}

              {/* Role / Tier */}
              <div>
                <label className="block text-xs font-bold text-slate-700">Office Tier / Role</label>
                <div
                  className={`mt-1.5 grid gap-2 ${isSystemAdmin ? 'grid-cols-3' : 'grid-cols-2'}`}
                >
                  {isSystemAdmin && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreateRole('MAIN_OFFICE');
                        setCreateSubId('');
                        setCreateTeamId('');
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                        createRole === 'MAIN_OFFICE'
                          ? 'border-[#5B97B8] bg-[#EBF4FA] text-[#1D4E89]'
                          : 'border-[#DCE3EC] bg-white text-slate-600 hover:bg-[#F7F9FC]'
                      }`}
                    >
                      Tier 1 Main Office
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setCreateRole('SUBDIVISION');
                      setCreateTeamId('');
                    }}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      createRole === 'SUBDIVISION'
                        ? 'border-[#7382B5] bg-[#EFF1F9] text-[#3F4E87]'
                        : 'border-[#DCE3EC] bg-white text-slate-600 hover:bg-[#F7F9FC]'
                    }`}
                  >
                    Tier 2 Subdivision
                  </button>
                  <button
                    type="button"
                    onClick={() => setCreateRole('LOCAL_TEAM')}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      createRole === 'LOCAL_TEAM'
                        ? 'border-[#74A88B] bg-[#EDF6F1] text-[#2D6A4F]'
                        : 'border-[#DCE3EC] bg-white text-slate-600 hover:bg-[#F7F9FC]'
                    }`}
                  >
                    Tier 3 Field Crew
                  </button>
                </div>
              </div>

              {/* Cascading Corporation */}
              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Municipal Corporation
                </label>
                {isSystemAdmin ? (
                  <select
                    required
                    value={createMuniId}
                    onChange={(e) => {
                      setCreateMuniId(e.target.value ? Number(e.target.value) : '');
                      setCreateSubId('');
                      setCreateTeamId('');
                    }}
                    className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs font-semibold text-[#0F1A26] outline-none focus:border-[#2E859E] focus:bg-white"
                  >
                    <option value="">Select corporation...</option>
                    {municipalities.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} — {m.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="mt-1 rounded-xl border border-[#DCE3EC] bg-[#F4F7FA] px-3 py-2 text-xs font-bold text-[#1D4E89]">
                    {scopeLabel} (locked to your corporation)
                  </div>
                )}
              </div>

              {/* Cascading Subdivision */}
              {(createRole === 'SUBDIVISION' || createRole === 'LOCAL_TEAM') && (
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Subdivision / Department Office
                  </label>
                  <select
                    required
                    disabled={loadingCreateSubs || createMuniId === ''}
                    value={createSubId}
                    onChange={(e) => {
                      setCreateSubId(e.target.value ? Number(e.target.value) : '');
                      setCreateTeamId('');
                    }}
                    className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs font-semibold text-[#0F1A26] outline-none focus:border-[#2E859E] focus:bg-white disabled:opacity-55"
                  >
                    <option value="">
                      {loadingCreateSubs ? 'Loading subdivisions...' : 'Select subdivision...'}
                    </option>
                    {createSubdivisions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.department_name})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Cascading Local Field Team */}
              {createRole === 'LOCAL_TEAM' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700">Local Field Crew</label>
                  <select
                    required
                    disabled={loadingCreateTeams || createSubId === ''}
                    value={createTeamId}
                    onChange={(e) =>
                      setCreateTeamId(e.target.value ? Number(e.target.value) : '')
                    }
                    className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs font-semibold text-[#0F1A26] outline-none focus:border-[#2E859E] focus:bg-white disabled:opacity-55"
                  >
                    <option value="">
                      {loadingCreateTeams
                        ? 'Loading field teams...'
                        : createSubId === ''
                          ? 'Select a subdivision first'
                          : createTeams.length === 0
                            ? 'No active teams in this subdivision'
                            : 'Select local field team...'}
                    </option>
                    {createTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">Full Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={createFullName}
                    onChange={(e) => setCreateFullName(e.target.value)}
                    placeholder="e.g., Senthil Kumar"
                    className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs outline-none focus:border-[#2E859E] focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Phone (Optional)
                  </label>
                  <input
                    type="text"
                    value={createPhone}
                    onChange={(e) => setCreatePhone(e.target.value)}
                    placeholder="+91-9840000000"
                    className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs outline-none focus:border-[#2E859E] focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">Official Email</label>
                <input
                  type="email"
                  required
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="officer.name@municipal.gov.in"
                  className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs outline-none focus:border-[#2E859E] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  Initial Password (min 8 characters)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={72}
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  placeholder="Enter a strong initial password"
                  className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs outline-none focus:border-[#2E859E] focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#E6ECF3] pt-4">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="rounded-xl border border-[#DCE3EC] bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-[#F5F8FB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2E859E] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#246C82] disabled:opacity-60"
                >
                  {createBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {createBusy ? 'Creating Account...' : 'Create Staff Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Staff Details / Reassign Office Modal */}
      {editingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F1A26]/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#DCE3EC] bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#E6ECF3] bg-[#F5F8FB] px-6 py-4">
              <div>
                <h2 className="text-base font-extrabold text-[#0F1A26]">Edit Staff Account</h2>
                <p className="font-mono text-[11px] text-slate-500">{editingStaff.email}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-slate-700"
                aria-label="Close edit modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="space-y-4 p-6">
              {editError && (
                <div className="flex items-start gap-2 rounded-xl border border-[#E8C9C4] bg-[#FBF0EE] p-3 text-xs font-semibold text-[#9A3D3D]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{editError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-700">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs outline-none focus:border-[#2E859E] focus:bg-white"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">Phone</label>
                <input
                  type="text"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="+91-..."
                  className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs outline-none focus:border-[#2E859E] focus:bg-white"
                />
              </div>

              {(editingStaff.role === 'SUBDIVISION' || editingStaff.role === 'LOCAL_TEAM') && (
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Assigned Subdivision ({editingStaff.municipality_code})
                  </label>
                  <select
                    required
                    value={editSubId}
                    onChange={(e) => {
                      setEditSubId(e.target.value ? Number(e.target.value) : '');
                      setEditTeamId('');
                    }}
                    className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs font-semibold text-[#0F1A26] outline-none focus:border-[#2E859E] focus:bg-white"
                  >
                    <option value="">Select subdivision...</option>
                    {editSubdivisions.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {editingStaff.role === 'LOCAL_TEAM' && (
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    Assigned Local Field Crew
                  </label>
                  <select
                    required
                    value={editTeamId}
                    onChange={(e) => setEditTeamId(e.target.value ? Number(e.target.value) : '')}
                    className="mt-1 w-full rounded-xl border border-[#DCE3EC] bg-[#F7F9FC] px-3 py-2 text-xs font-semibold text-[#0F1A26] outline-none focus:border-[#2E859E] focus:bg-white"
                  >
                    <option value="">Select local field team...</option>
                    {editTeams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-[#E6ECF3] pt-4">
                <button
                  type="button"
                  onClick={() => setEditingStaff(null)}
                  className="rounded-xl border border-[#DCE3EC] bg-white px-4 py-2 text-xs font-bold text-slate-600 hover:bg-[#F5F8FB]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F1A26] px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:bg-[#192A3D] disabled:opacity-60"
                >
                  {editBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {editBusy ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
