import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { LazyCivicScene } from '../components/vfx/WebGLErrorBoundary';
import { RoleAccessDeniedError, useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import type { DemoMainOfficeAccount, DemoMainOfficeDirectory } from '../types/api';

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
  const [accessDeniedRole, setAccessDeniedRole] = useState<string | null>(null);

  // Gated Prototype Demo Directory (hidden automatically if backend sets DEMO_MODE=false -> 404)
  const [demoDirectory, setDemoDirectory] = useState<DemoMainOfficeDirectory | null>(null);
  const [demoOpen, setDemoOpen] = useState(true);
  const [selectedEmail, setSelectedEmail] = useState<string>('');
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
        if (!active || !dir.demo_mode) return;
        setDemoDirectory(dir);
        const firstEmail = dir.accounts[0]?.email || dir.system_admin?.email || '';
        setSelectedEmail(firstEmail);
      })
      .catch(() => {
        // DEMO_MODE=false (404) or unreachable -> hide demo picker cleanly
        if (active) setDemoDirectory(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedDemoAccount = useMemo<DemoMainOfficeAccount | null>(() => {
    if (!demoDirectory || !selectedEmail) return null;
    if (demoDirectory.system_admin?.email === selectedEmail) {
      return demoDirectory.system_admin;
    }
    return demoDirectory.accounts.find((acc) => acc.email === selectedEmail) || null;
  }, [demoDirectory, selectedEmail]);

  const handleAuthCall = async (fn: () => Promise<unknown>) => {
    setError(null);
    setAccessDeniedRole(null);
    setBusy(true);
    try {
      await fn();
      navigate(redirectTo, { replace: true });
    } catch (err) {
      if (err instanceof RoleAccessDeniedError) {
        setAccessDeniedRole(err.actualRole);
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : 'Authentication failed.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handleAuthCall(() => login(email.trim(), password));
  };

  const handleFillSelected = () => {
    if (!selectedDemoAccount) return;
    setEmail(selectedDemoAccount.email);
    setPassword(DEMO_DEFAULT_PASSWORD);
    setError(null);
    setAccessDeniedRole(null);
    setFilledNotice(
      selectedDemoAccount.role === 'SYSTEM_ADMIN'
        ? 'Filled Statewide System Admin credentials.'
        : `Filled ${selectedDemoAccount.municipality_code} (${selectedDemoAccount.municipality_name}) credentials.`
    );
  };

  const handleSignInSelected = () => {
    if (!selectedDemoAccount) return;
    setEmail(selectedDemoAccount.email);
    setPassword(DEMO_DEFAULT_PASSWORD);
    handleAuthCall(() => login(selectedDemoAccount.email, DEMO_DEFAULT_PASSWORD));
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-[#0B1522] via-[#0F1A26] to-[#162738] px-4 py-10">
      {/* Lazy 3D Command-Center Radar Terrain & Incident Beacons */}
      <LazyCivicScene variant="login" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B1522]/85 via-[#0F1A26]/38 to-[#0B1522]/65"
      />

      <div className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-sky-200/20 bg-white shadow-2xl md:grid-cols-5">
        {/* Left Command Identity Panel */}
        <div className="flex flex-col justify-between bg-[#0F1A26]/92 p-7 text-white backdrop-blur-md sm:p-8 md:col-span-2">
          <div>
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#2E859E]/45 bg-[#2E859E]/25 text-sky-200 shadow-lg">
              <Shield className="h-6 w-6 text-sky-100" />
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-wider text-[#7CC4D8]">
              Multi-Portal Municipal Routing System
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight">
              Main Office Central Command
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              Tier 1 municipal triage, PostGIS incident oversight, duplicate cluster review,
              subdivision dispatch, staff provisioning, and resolution verification.
            </p>
            <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-[#2E859E]/40 bg-[#2E859E]/20 px-3 py-1 text-[11px] font-bold text-[#B3DFEC]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Restricted: MAIN_OFFICE &amp; SYSTEM_ADMIN
            </div>
          </div>

          {/* Collapsible Prototype Quick-Select Corporation Card (only when DEMO_MODE=true) */}
          {demoDirectory && (
            <div className="mt-7 rounded-2xl border border-white/15 bg-white/[0.06] p-4 backdrop-blur-md">
              <button
                type="button"
                onClick={() => setDemoOpen((prev) => !prev)}
                className="flex w-full items-center justify-between gap-2 text-left"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7CC4D8]">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  Prototype Quick-Select Corporation
                </span>
                {demoOpen ? (
                  <ChevronUp className="h-4 w-4 text-slate-300" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-slate-300" />
                )}
              </button>

              {demoOpen && (
                <div className="mt-3 space-y-3">
                  <div>
                    <label
                      htmlFor="demo-corp-select"
                      className="block text-[11px] font-semibold text-slate-300"
                    >
                      Choose Statewide Admin or Corporation ({demoDirectory.accounts.length} TN cities)
                    </label>
                    <select
                      id="demo-corp-select"
                      value={selectedEmail}
                      onChange={(e) => {
                        setSelectedEmail(e.target.value);
                        setFilledNotice(null);
                      }}
                      className="mt-1.5 w-full rounded-xl border border-white/20 bg-[#152536] px-3 py-2 text-xs font-semibold text-white outline-none transition focus:border-[#7CC4D8] focus:ring-2 focus:ring-[#7CC4D8]/30"
                    >
                      {demoDirectory.system_admin && (
                        <optgroup label="Statewide Governance">
                          <option value={demoDirectory.system_admin.email}>
                            STATEWIDE — System Admin (All {demoDirectory.accounts.length} Corporations)
                          </option>
                        </optgroup>
                      )}
                      <optgroup label={`Tier 1 Municipal Corporations (${demoDirectory.accounts.length})`}>
                        {demoDirectory.accounts.map((acc) => (
                          <option key={acc.email} value={acc.email}>
                            {acc.municipality_code} — {acc.municipality_name}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  {selectedDemoAccount && (
                    <div className="rounded-xl border border-white/10 bg-[#0B1522]/70 px-3 py-2.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 font-bold text-[#9ED4E3]">
                          <Building2 className="h-3 w-3" />
                          {selectedDemoAccount.role === 'SYSTEM_ADMIN'
                            ? 'Statewide Admin'
                            : `Tier 1 • ${selectedDemoAccount.municipality_code}`}
                        </span>
                        <span className="rounded-md bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                          {DEMO_DEFAULT_PASSWORD}
                        </span>
                      </div>
                      <div className="mt-1 truncate font-mono text-[11px] text-slate-200">
                        {selectedDemoAccount.email}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={busy || !selectedDemoAccount}
                      onClick={handleFillSelected}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:border-[#7CC4D8]/60 hover:bg-white/15 disabled:opacity-50"
                    >
                      Fill Credentials
                    </button>
                    <button
                      type="button"
                      disabled={busy || !selectedDemoAccount}
                      onClick={handleSignInSelected}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2E859E] px-3 py-2 text-xs font-bold text-white shadow transition hover:bg-[#246C82] disabled:opacity-50"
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
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#2E859E]">
            <KeyRound className="h-4 w-4" />
            Municipal Officer Authentication
          </div>
          <h2 className="mt-2 text-2xl font-extrabold text-[#0F1A26]">Sign in to Control Room</h2>
          <p className="mt-1 text-sm text-slate-500">
            Authenticate with your official municipal officer or statewide administrator credentials.
          </p>

          {filledNotice && !error && (
            <div className="mt-5 flex items-center gap-2 rounded-xl border border-[#C8DFEE] bg-[#EBF4FA] px-3.5 py-2.5 text-xs font-semibold text-[#1D4E89]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2E859E]" />
              <span>{filledNotice} Click &ldquo;Sign In to Command Portal&rdquo; below to continue.</span>
            </div>
          )}

          {accessDeniedRole && (
            <div className="mt-5 flex items-start gap-3 rounded-2xl border border-[#E8C9C4] bg-[#FBF0EE] p-4 text-sm text-[#9A3D3D]">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#9A3D3D]" />
              <div>
                <div className="font-extrabold">
                  Access Denied — Unauthorized Role ({accessDeniedRole})
                </div>
                <p className="mt-1 text-xs leading-relaxed opacity-90">
                  Your credentials authenticated as <strong>{accessDeniedRole}</strong>, which is
                  not permitted in the Main Office Command Console. Citizens should use the Citizen
                  Portal and Subdivision/Field crews should use the Subdivision Portal.
                </p>
              </div>
            </div>
          )}

          {error && !accessDeniedRole && (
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
                placeholder="mainoffice.avmc@municipal.gov.in"
                className="mt-1.5 w-full rounded-xl border border-[#DCE3EC] bg-[#F8FAFC] px-3.5 py-2.5 text-sm outline-none transition focus:border-[#2E859E] focus:bg-white focus:ring-2 focus:ring-[#2E859E]/20"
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
                className="mt-1.5 w-full rounded-xl border border-[#DCE3EC] bg-[#F8FAFC] px-3.5 py-2.5 text-sm outline-none transition focus:border-[#2E859E] focus:bg-white focus:ring-2 focus:ring-[#2E859E]/20"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#0F1A26] px-4 py-3 text-sm font-bold text-white shadow-md transition-all duration-200 hover:bg-[#192A3D] disabled:opacity-60"
            >
              {busy ? 'Verifying Credentials...' : 'Sign In to Command Portal'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
