import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Building,
  HardHat,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { LazyCivicScene } from '../components/vfx/WebGLErrorBoundary';
import { FieldRoleRestrictedError, useAuth } from '../context/AuthContext';

export function LoginPage() {
  const { user, login, demoSubdivisionLogin, demoLocalTeamLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockedRole, setBlockedRole] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      navigate(redirectTo, { replace: true });
    }
  }, [user, navigate, redirectTo]);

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

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-gradient-to-br from-field-950 via-slate-950 to-emerald-950 px-4 py-10">
      {/* Lazy 3D Topographical Route Mesh, Ward Lines & Field Crew Nodes */}
      <LazyCivicScene variant="login" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-field-950/85 via-slate-950/35 to-field-950/65"
      />

      <div className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-3xl border border-emerald-400/25 bg-white shadow-2xl md:grid-cols-5">
        {/* Left Field Ops Panel */}
        <div className="flex flex-col justify-between bg-field-950/90 p-8 text-white backdrop-blur-md md:col-span-2">
          <div>
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-field-600 shadow-lg shadow-emerald-900/40">
              <HardHat className="h-6 w-6 text-white" />
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Multi-Portal Municipal Routing System
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight">
              Subdivision &amp; Field Operations
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-emerald-100/80">
              Accept dispatched municipal work orders, navigate to incident pins, upload site
              inspection &amp; completion proof, and submit verification reports for Main Office
              sign-off.
            </p>
            <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              Permitted: SUBDIVISION &amp; LOCAL_TEAM
            </div>
          </div>

          <div className="mt-8 space-y-2.5 rounded-2xl border border-emerald-900 bg-emerald-950/80 p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              <Sparkles className="h-3.5 w-3.5" />
              1-Click Demo Field Accounts
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={() => runAuth(demoSubdivisionLogin)}
              className="flex w-full items-center justify-between rounded-xl bg-field-600 px-3.5 py-2.5 text-left text-xs font-bold text-white shadow transition hover:bg-field-700 disabled:opacity-60"
            >
              <div>
                <div>Demo Subdivision Officer Login</div>
                <div className="font-mono text-[10px] font-normal text-emerald-100">
                  subdivision@municipal.gov.in
                </div>
              </div>
              <Building className="h-4 w-4 shrink-0 text-emerald-100" />
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => runAuth(demoLocalTeamLogin)}
              className="flex w-full items-center justify-between rounded-xl border border-emerald-800 bg-emerald-900/60 px-3.5 py-2.5 text-left text-xs font-bold text-emerald-50 transition hover:border-emerald-400 hover:bg-emerald-900 disabled:opacity-60"
            >
              <div>
                <div>Demo Local Field Team Login</div>
                <div className="font-mono text-[10px] font-normal text-emerald-300">
                  localteam@municipal.gov.in
                </div>
              </div>
              <Wrench className="h-4 w-4 shrink-0 text-emerald-300" />
            </button>
          </div>
        </div>

        {/* Right Sign-In Form */}
        <div className="flex flex-col justify-center p-8 sm:p-10 md:col-span-3">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-field-600">
            <KeyRound className="h-4 w-4" />
            Field Crew &amp; Supervisor Sign In
          </div>
          <h2 className="mt-2 text-2xl font-extrabold text-slate-900">
            Access Work-Order Dispatch
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Sign in with your Subdivision Supervisor or Local Field Team account.
          </p>

          {blockedRole && (
            <div className="mt-5 flex items-start gap-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-sm text-red-900">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <div className="font-extrabold text-red-800">
                  Role Restricted — Signed in as {blockedRole}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-red-800/90">
                  This Field Operations portal only allows <strong>SUBDIVISION</strong> and{' '}
                  <strong>LOCAL_TEAM</strong> roles. Citizens should use the Citizen Portal (
                  <span className="font-mono">:5173</span>) and Main Office / Admins should use
                  Central Command (<span className="font-mono">:5174</span>).
                </p>
              </div>
            </div>
          )}

          {error && !blockedRole && (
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
                placeholder="subdivision@municipal.gov.in"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-field-600 focus:ring-2 focus:ring-field-600/20"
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
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-field-600 focus:ring-2 focus:ring-field-600/20"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-field-700 px-4 py-3 text-sm font-bold text-white shadow-md transition hover:bg-field-800 disabled:opacity-60"
            >
              {busy ? 'Authenticating...' : 'Sign In to Field Operations'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
