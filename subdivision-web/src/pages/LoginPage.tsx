import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HardHat,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { LazyCivicScene } from '../components/vfx/WebGLErrorBoundary';
import { FieldRoleRestrictedError, useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type {
  DemoSubdivisionAccount,
  DemoSubdivisionDirectory,
  DemoSubdivisionEntry,
  DemoSubdivisionMunicipality,
} from '../types/api';

const DEMO_DEFAULT_PASSWORD = 'Password@123';

export function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedRole, setBlockedRole] = useState<string | null>(null);

  // Gated Prototype Demo Directory (hidden cleanly if backend DEMO_MODE=false -> 404)
  const [demoDirectory, setDemoDirectory] = useState<DemoSubdivisionDirectory | null>(null);
  const [demoOpen, setDemoOpen] = useState(true);
  const [selectedMuniId, setSelectedMuniId] = useState<number | ''>('');
  const [selectedSubId, setSelectedSubId] = useState<number | ''>('');
  const [selectedTier, setSelectedTier] = useState<'SUBDIVISION' | 'LOCAL_TEAM'>('SUBDIVISION');
  const [selectedTeamId, setSelectedTeamId] = useState<number | ''>('');
  const [filledNotice, setFilledNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate(redirectTo, { replace: true });
    }
  }, [user, navigate, redirectTo]);

  useEffect(() => {
    let active = true;
    api
      .getDemoDirectory()
      .then((dir) => {
        if (!active || !dir.demo_mode || dir.municipalities.length === 0) return;
        setDemoDirectory(dir);
        const firstMuni = dir.municipalities[0];
        const firstSub = firstMuni.subdivisions[0];
        setSelectedMuniId(firstMuni.municipality_id);
        setSelectedSubId(firstSub ? firstSub.subdivision_id : '');
        setSelectedTier(firstSub?.supervisor ? 'SUBDIVISION' : 'LOCAL_TEAM');
        setSelectedTeamId(firstSub?.teams[0]?.local_team_id ?? '');
      })
      .catch(() => {
        if (active) setDemoDirectory(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const currentMuni = useMemo<DemoSubdivisionMunicipality | null>(() => {
    if (!demoDirectory || selectedMuniId === '') return null;
    return (
      demoDirectory.municipalities.find((m) => m.municipality_id === selectedMuniId) || null
    );
  }, [demoDirectory, selectedMuniId]);

  const currentSub = useMemo<DemoSubdivisionEntry | null>(() => {
    if (!currentMuni || selectedSubId === '') return null;
    return currentMuni.subdivisions.find((s) => s.subdivision_id === selectedSubId) || null;
  }, [currentMuni, selectedSubId]);

  const selectedAccount = useMemo<DemoSubdivisionAccount | null>(() => {
    if (!currentSub) return null;
    if (selectedTier === 'SUBDIVISION') {
      return currentSub.supervisor;
    }
    if (currentSub.teams.length === 0) return null;
    return (
      currentSub.teams.find((t) => t.local_team_id === selectedTeamId) || currentSub.teams[0]
    );
  }, [currentSub, selectedTier, selectedTeamId]);

  const handleMuniChange = (nextId: number) => {
    setSelectedMuniId(nextId);
    setFilledNotice(null);
    const muni = demoDirectory?.municipalities.find((m) => m.municipality_id === nextId);
    const firstSub = muni?.subdivisions[0] ?? null;
    setSelectedSubId(firstSub ? firstSub.subdivision_id : '');
    if (firstSub) {
      const nextTier =
        selectedTier === 'LOCAL_TEAM' && firstSub.teams.length > 0
          ? 'LOCAL_TEAM'
          : firstSub.supervisor
            ? 'SUBDIVISION'
            : 'LOCAL_TEAM';
      setSelectedTier(nextTier);
      setSelectedTeamId(firstSub.teams[0]?.local_team_id ?? '');
    } else {
      setSelectedTeamId('');
    }
  };

  const handleSubChange = (nextSubId: number) => {
    setSelectedSubId(nextSubId);
    setFilledNotice(null);
    const sub = currentMuni?.subdivisions.find((s) => s.subdivision_id === nextSubId) ?? null;
    if (sub) {
      if (selectedTier === 'LOCAL_TEAM' && sub.teams.length === 0 && sub.supervisor) {
        setSelectedTier('SUBDIVISION');
      } else if (selectedTier === 'SUBDIVISION' && !sub.supervisor && sub.teams.length > 0) {
        setSelectedTier('LOCAL_TEAM');
      }
      setSelectedTeamId(sub.teams[0]?.local_team_id ?? '');
    } else {
      setSelectedTeamId('');
    }
  };

  const runAuth = async (fn: () => Promise<unknown>) => {
    setError(null);
    setBlockedRole(null);
    setBusy(true);
    try {
      await fn();
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof FieldRoleRestrictedError) {
        setBlockedRole(err.actualRole);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Login failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runAuth(() => login(email.trim(), password));
  };

  const handleFillSelected = () => {
    if (!selectedAccount) return;
    setEmail(selectedAccount.email);
    setPassword(DEMO_DEFAULT_PASSWORD);
    setError(null);
    setBlockedRole(null);
    setFilledNotice(
      selectedAccount.role === 'SUBDIVISION'
        ? `Filled Tier 2 Supervisor (${selectedAccount.municipality_code} • ${selectedAccount.subdivision_name}).`
        : `Filled Tier 3 Crew (${selectedAccount.municipality_code} • ${selectedAccount.local_team_name}).`
    );
  };

  const handleSignInSelected = () => {
    if (!selectedAccount) return;
    setEmail(selectedAccount.email);
    setPassword(DEMO_DEFAULT_PASSWORD);
    runAuth(() => login(selectedAccount.email, DEMO_DEFAULT_PASSWORD));
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#091C18] via-[#0D2420] to-[#11332D] px-4 py-10">
      {/* Lazy 3D Topographical Route Mesh, Ward Lines & Field Crew Nodes */}
      <LazyCivicScene variant="login" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#091C18]/85 via-[#0D2420]/38 to-[#091C18]/65"
      />

      <div className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-emerald-200/20 bg-white shadow-2xl md:grid-cols-5">
        {/* Left Field Ops Panel */}
        <div className="flex flex-col justify-between bg-[#0D2420]/92 p-7 text-white backdrop-blur-md sm:p-8 md:col-span-2">
          <div>
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-300/30 bg-[#158068] shadow-lg shadow-emerald-950/50">
              <HardHat className="h-6 w-6 text-white" />
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-wider text-[#86DFC4]">
              Multi-Portal Municipal Routing System
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight">
              Subdivision &amp; Field Operations
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-emerald-100/80">
              Accept dispatched work orders, dispatch Tier 3 local field crews, upload geo-tagged
              inspection &amp; completion proof, and submit reports for Main Office review.
            </p>
            <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-[#A7EBD6]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Permitted: SUBDIVISION &amp; LOCAL_TEAM
            </div>
          </div>

          {/* Cascading Prototype Quick-Select Office / Crew Card (only when DEMO_MODE=true) */}
          {demoDirectory && (
            <div className="mt-7 rounded-2xl border border-white/15 bg-white/[0.06] p-4 backdrop-blur-md">
              <button
                type="button"
                onClick={() => setDemoOpen((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#86DFC4]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  Prototype Quick-Select Office / Crew
                </span>
                {demoOpen ? (
                  <ChevronUp className="h-4 w-4 text-emerald-200" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-emerald-200" />
                )}
              </button>

              {demoOpen && (
                <div className="mt-3 space-y-2.5">
                  {/* 1. Corporation */}
                  <div>
                    <label
                      htmlFor="demo-sub-muni"
                      className="block text-[11px] font-semibold text-emerald-100/85"
                    >
                      1. Corporation ({demoDirectory.municipality_count} TN cities)
                    </label>
                    <select
                      id="demo-sub-muni"
                      value={selectedMuniId}
                      onChange={(e) => handleMuniChange(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-white/20 bg-[#12302A] px-3 py-2 text-xs font-semibold text-white outline-none transition focus:border-[#86DFC4] focus:ring-2 focus:ring-[#86DFC4]/25"
                    >
                      {demoDirectory.municipalities.map((m) => (
                        <option key={m.municipality_id} value={m.municipality_id}>
                          {m.municipality_code} — {m.municipality_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 2. Tier 2 Subdivision / Department */}
                  <div>
                    <label
                      htmlFor="demo-sub-office"
                      className="block text-[11px] font-semibold text-emerald-100/85"
                    >
                      2. Tier 2 Subdivision / Department
                    </label>
                    <select
                      id="demo-sub-office"
                      value={selectedSubId}
                      onChange={(e) => handleSubChange(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-white/20 bg-[#12302A] px-3 py-2 text-xs font-semibold text-white outline-none transition focus:border-[#86DFC4] focus:ring-2 focus:ring-[#86DFC4]/25"
                    >
                      {(currentMuni?.subdivisions ?? []).map((sub) => (
                        <option key={sub.subdivision_id} value={sub.subdivision_id}>
                          {sub.subdivision_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* 3. Role Tier */}
                  <div>
                    <span className="block text-[11px] font-semibold text-emerald-100/85">
                      3. Office Tier
                    </span>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={!currentSub?.supervisor}
                        onClick={() => {
                          setSelectedTier('SUBDIVISION');
                          setFilledNotice(null);
                        }}
                        className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition ${
                          selectedTier === 'SUBDIVISION'
                            ? 'border-[#86DFC4] bg-[#158068] text-white shadow-sm'
                            : 'border-white/15 bg-white/5 text-emerald-100/80 hover:bg-white/10'
                        } disabled:cursor-not-allowed disabled:opacity-40`}
                      >
                        <Building className="h-3.5 w-3.5 shrink-0" />
                        Tier 2 Supervisor
                      </button>
                      <button
                        type="button"
                        disabled={!currentSub || currentSub.teams.length === 0}
                        onClick={() => {
                          setSelectedTier('LOCAL_TEAM');
                          setFilledNotice(null);
                        }}
                        className={`inline-flex items-center justify-center gap-1 rounded-xl border px-2.5 py-2 text-[11px] font-bold transition ${
                          selectedTier === 'LOCAL_TEAM'
                            ? 'border-[#86DFC4] bg-[#158068] text-white shadow-sm'
                            : 'border-white/15 bg-white/5 text-emerald-100/80 hover:bg-white/10'
                        } disabled:cursor-not-allowed disabled:opacity-40`}
                      >
                        <Wrench className="h-3.5 w-3.5 shrink-0" />
                        Tier 3 Crew
                      </button>
                    </div>
                    {currentSub && currentSub.teams.length === 0 && (
                      <p className="mt-1 text-[10px] text-emerald-200/70">
                        No Tier 3 crew seeded for this subdivision yet — select Tier 2 Supervisor.
                      </p>
                    )}
                  </div>

                  {selectedTier === 'LOCAL_TEAM' && currentSub && currentSub.teams.length > 1 && (
                    <div>
                      <label
                        htmlFor="demo-sub-team"
                        className="block text-[11px] font-semibold text-emerald-100/85"
                      >
                        Field Crew
                      </label>
                      <select
                        id="demo-sub-team"
                        value={selectedTeamId}
                        onChange={(e) => {
                          setSelectedTeamId(Number(e.target.value));
                          setFilledNotice(null);
                        }}
                        className="mt-1 w-full rounded-xl border border-white/20 bg-[#12302A] px-3 py-2 text-xs font-semibold text-white outline-none"
                      >
                        {currentSub.teams.map((t) => (
                          <option key={t.local_team_id ?? t.email} value={t.local_team_id ?? ''}>
                            {t.local_team_name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Preview */}
                  {selectedAccount && (
                    <div className="rounded-xl border border-white/10 bg-[#081714]/75 px-3 py-2 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-bold text-[#86DFC4]">
                          {selectedAccount.role === 'SUBDIVISION'
                            ? 'Tier 2 • Subdivision'
                            : `Tier 3 • ${selectedAccount.local_team_name}`}
                        </span>
                        <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-emerald-100">
                          {DEMO_DEFAULT_PASSWORD}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[11px] text-emerald-50">
                        {selectedAccount.email}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      disabled={busy || !selectedAccount}
                      onClick={handleFillSelected}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:border-[#86DFC4]/60 hover:bg-white/15 disabled:opacity-50"
                    >
                      Fill Credentials
                    </button>
                    <button
                      type="button"
                      disabled={busy || !selectedAccount}
                      onClick={handleSignInSelected}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#158068] px-3 py-2 text-xs font-bold text-white shadow transition hover:bg-[#0D9488] disabled:opacity-50"
                    >
                      Sign In Now
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Primary Official Sign-In Form */}
        <div className="flex flex-col justify-center p-8 sm:p-10 md:col-span-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#158068]">
            <KeyRound className="h-4 w-4" />
            Field Crew &amp; Supervisor Sign In
          </div>
          <h2 className="mt-2 text-2xl font-extrabold text-[#0D2420]">
            Access Work-Order Dispatch
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Sign in with your Subdivision Supervisor (Tier 2) or Local Field Crew (Tier 3) account.
          </p>

          {filledNotice && !error && (
            <div className="mt-5 flex items-center gap-2 rounded-xl border border-[#C6E0D1] bg-[#EDF6F1] px-3.5 py-2.5 text-xs font-semibold text-[#2D6A4F]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#158068]" />
              <span>{filledNotice} Click &ldquo;Sign In to Field Operations&rdquo; below to continue.</span>
            </div>
          )}

          {blockedRole && (
            <div className="mt-5 flex items-start gap-3 rounded-2xl border border-[#E8C9C4] bg-[#FBF0EE] p-4 text-sm text-[#9A3D3D]">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#9A3D3D]" />
              <div>
                <div className="font-extrabold">
                  Role Restricted — Signed in as {blockedRole}
                </div>
                <p className="mt-1 text-xs leading-relaxed opacity-90">
                  This Field Operations portal only allows <strong>SUBDIVISION</strong> and{' '}
                  <strong>LOCAL_TEAM</strong> roles. Citizens should use the Citizen Portal and Main
                  Office / Admins should use Central Command.
                </p>
              </div>
            </div>
          )}

          {error && !blockedRole && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[#E8C9C4] bg-[#FBF0EE] p-3.5 text-sm text-[#9A3D3D]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#9A3D3D]" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Official Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setFilledNotice(null);
                }}
                placeholder="sub.avmc.swm@municipal.gov.in"
                className="mt-1.5 w-full rounded-xl border border-[#D9E6E2] bg-[#F6FAF8] px-3.5 py-2.5 text-sm outline-none transition focus:border-[#158068] focus:bg-white focus:ring-2 focus:ring-[#158068]/20"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="mt-1.5 w-full rounded-xl border border-[#D9E6E2] bg-[#F6FAF8] px-3.5 py-2.5 text-sm outline-none transition focus:border-[#158068] focus:bg-white focus:ring-2 focus:ring-[#158068]/20"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#0D2420] px-4 py-3 text-sm font-bold text-white shadow-md transition-all duration-200 hover:bg-[#153933] disabled:opacity-60"
            >
              {busy ? 'Authenticating...' : 'Sign In to Field Operations'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
