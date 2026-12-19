import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Building2,
  KeyRound,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { LazyCivicScene } from '../components/vfx/WebGLErrorBoundary';
import { RoleAccessDeniedError, useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { user, login, demoMainOfficeLogin, demoSystemAdminLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accessDeniedRole, setAccessDeniedRole] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate(redirectTo, { replace: true });
    }
  }, [user, navigate, redirectTo]);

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

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-command-950 via-slate-950 to-command-900 px-4 py-10">
      {/* Lazy 3D Command-Center Radar Terrain & Incident Beacons */}
      <LazyCivicScene variant="login" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-command-950/85 via-slate-950/35 to-command-950/65"
      />

      <div className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-indigo-400/25 bg-white shadow-2xl md:grid-cols-5">
        {/* Left Command Identity Panel */}
        <div className="flex flex-col justify-between bg-command-950/90 p-8 text-white backdrop-blur-md md:col-span-2">
          <div>
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-command-600 shadow-lg shadow-command-600/30">
              <Shield className="h-6 w-6 text-white" />
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
              Multi-Portal Municipal Routing System
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight">
              Main Office Central Command
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300">
              Authorized municipal triage, PostGIS incident oversight, duplicate cluster review,
              subdivision dispatch, SLA breach escalation, and resolution verification.
            </p>
            <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-[11px] font-bold text-indigo-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              Restricted: MAIN_OFFICE &amp; SYSTEM_ADMIN
            </div>
          </div>

          {/* 1-Click Demo Credentials */}
          <div className="mt-8 space-y-2.5 rounded-2xl border border-slate-800 bg-slate-900/80 p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-300">
              <Sparkles className="h-3.5 w-3.5" />
              1-Click Demo Command Access
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleAuthCall(demoMainOfficeLogin)}
              className="flex w-full items-center justify-between rounded-xl bg-command-600 px-3.5 py-2.5 text-left text-xs font-bold text-white shadow transition hover:bg-command-700 disabled:opacity-60"
            >
              <div>
                <div>Demo Main Office Login</div>
                <div className="font-mono text-[10px] font-normal text-indigo-100">
                  mainoffice@municipal.gov.in
                </div>
              </div>
              <Building2 className="h-4 w-4 shrink-0 text-indigo-200" />
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => handleAuthCall(demoSystemAdminLogin)}
              className="flex w-full items-center justify-between rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2.5 text-left text-xs font-bold text-slate-100 transition hover:border-indigo-400 hover:bg-slate-800/80 disabled:opacity-60"
            >
              <div>
                <div>Demo System Admin Login</div>
                <div className="font-mono text-[10px] font-normal text-slate-400">
                  admin@municipal.gov.in (Statewide)
                </div>
              </div>
              <Shield className="h-4 w-4 shrink-0 text-sky-400" />
            </button>
          </div>
        </div>

        {/* Right Sign-In Form */}
        <div className="flex flex-col justify-center p-8 sm:p-10 md:col-span-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-command-600">
            <KeyRound className="h-4 w-4" />
            Municipal Officer Authentication
          </div>
          <h2 className="mt-2 text-2xl font-extrabold text-slate-900">Sign in to Control Room</h2>
          <p className="mt-1 text-sm text-slate-500">
            Authenticate with your municipal officer or statewide administrator credentials.
          </p>

          {accessDeniedRole && (
            <div className="mt-5 flex items-start gap-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-sm text-red-900">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <div className="font-extrabold text-red-800">
                  Access Denied — Unauthorized Role ({accessDeniedRole})
                </div>
                <p className="mt-1 text-xs leading-relaxed text-red-800/90">
                  Your credentials authenticated as <strong>{accessDeniedRole}</strong>, which is
                  not permitted in the Main Office Command Console. Citizens should use the Citizen
                  Portal (<span className="font-mono">:5173</span>) and Subdivision/Field crews
                  should use the Subdivision Portal (<span className="font-mono">:5175</span>).
                </p>
              </div>
            </div>
          )}

          {error && !accessDeniedRole && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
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
                onChange={(e) => setEmail(e.target.value)}
                placeholder="mainoffice@municipal.gov.in"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-command-600 focus:ring-2 focus:ring-command-600/20"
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
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-command-600 focus:ring-2 focus:ring-command-600/20"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-command-900 px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-command-800 disabled:opacity-60"
            >
              {busy ? 'Verifying Credentials...' : 'Sign In to Command Portal'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
