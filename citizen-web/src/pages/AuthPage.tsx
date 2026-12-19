import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { LazyCivicScene } from '../components/vfx/WebGLErrorBoundary';
import { useAuth } from '../context/AuthContext';
import { LanguageToggle, useLanguage } from '../context/LanguageContext';
import { api } from '../lib/api';
import type { Municipality } from '../types/api';

const GOOGLE_CLIENT_ID = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
const GSI_SCRIPT_ID = 'google-identity-services-script';

type RegisterStep = 'details' | 'otp' | 'set-password';

export function AuthPage() {
  const { login, googleLogin, verifyRegistrationOtp, demoLogin, updateUserState, user } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from || '/submit';

  // Hide 1-Click Demo Login on live deployed domains so public visitors cannot file fake tickets
  const isLocalDevHost =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  const googleBtnRef = useRef<HTMLDivElement | null>(null);
  const googleLoginRef = useRef(googleLogin);
  googleLoginRef.current = googleLogin;

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [regStep, setRegStep] = useState<RegisterStep>('details');
  const [staySignedIn, setStaySignedIn] = useState(true);
  const staySignedInRef = useRef(staySignedIn);
  staySignedInRef.current = staySignedIn;

  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<'loading' | 'ready' | 'unavailable'>(
    GOOGLE_CLIENT_ID ? 'loading' : 'unavailable'
  );
  const [error, setError] = useState<string | null>(null);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  // Login fields (Email + Portal Password — no OTP)
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Step A: Register details (no password required before OTP)
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [municipalityId, setMunicipalityId] = useState<string>('');

  // Step B: 6-digit OTP verification
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Step C: Post-OTP Set Portal Password
  const [portalPassword, setPortalPassword] = useState('');
  const [confirmPortalPassword, setConfirmPortalPassword] = useState('');

  // Redirect authenticated user UNLESS they are completing Step C (post-OTP set portal password)
  useEffect(() => {
    if (user && regStep !== 'set-password') {
      navigate(redirectTo, { replace: true });
    }
  }, [user, regStep, navigate, redirectTo]);

  useEffect(() => {
    api
      .getMunicipalities()
      .then(setMunicipalities)
      .catch(() => {
        // Non-blocking if backend is starting up
      });
  }, []);

  // 60-second Resend OTP cooldown ticker
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  // Load Google Identity Services script and render official "Continue with Google" button
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) {
      setGoogleStatus('unavailable');
      return;
    }

    let cancelled = false;

    const initializeGoogleButton = () => {
      if (cancelled || !googleBtnRef.current) return;
      const gsi = window.google?.accounts?.id;
      if (!gsi) {
        setGoogleStatus('unavailable');
        return;
      }

      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async (response) => {
          if (!response.credential) {
            setError('Google sign-in did not return an ID token. Please try again.');
            return;
          }
          setError(null);
          setGoogleBusy(true);
          try {
            await googleLoginRef.current(
              response.credential,
              staySignedInRef.current ? 'persistent' : 'session'
            );
            navigate(redirectTo, { replace: true });
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Google Sign-In failed.');
          } finally {
            setGoogleBusy(false);
          }
        },
      });

      googleBtnRef.current.innerHTML = '';
      gsi.renderButton(googleBtnRef.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'center',
        width: 340,
      });
      setGoogleStatus('ready');
    };

    if (window.google?.accounts?.id) {
      initializeGoogleButton();
      return;
    }

    let script = document.getElementById(GSI_SCRIPT_ID) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = GSI_SCRIPT_ID;
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    const onLoad = () => initializeGoogleButton();
    const onError = () => {
      if (!cancelled) setGoogleStatus('unavailable');
    };

    script.addEventListener('load', onLoad);
    script.addEventListener('error', onError);

    return () => {
      cancelled = true;
      script?.removeEventListener('load', onLoad);
      script?.removeEventListener('error', onError);
    };
  }, [navigate, redirectTo]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
    setBusy(true);
    try {
      await login(loginEmail.trim(), loginPassword, staySignedIn ? 'persistent' : 'session');
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setBusy(false);
    }
  };

  // Step A: Request 6-digit Email OTP
  const handleRequestOtp = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setInfoNotice(null);
    setBusy(true);
    try {
      const resp = await api.requestRegisterOtp({
        full_name: fullName.trim(),
        email: regEmail.trim(),
        phone: phone.trim() || undefined,
        municipality_id: municipalityId ? Number(municipalityId) : null,
      });
      setInfoNotice(resp.message);
      setOtpCode('');
      setResendCooldown(60);
      setRegStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send verification OTP.');
    } finally {
      setBusy(false);
    }
  };

  // Step B: Verify 6-digit OTP & sign citizen in immediately -> transition to Step C
  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoNotice(null);
    const cleanedOtp = otpCode.replace(/\D/g, '').slice(0, 6);
    if (cleanedOtp.length !== 6) {
      setError(t('authOtpLengthErr'));
      return;
    }

    setBusy(true);
    try {
      // Transition to Step C before updating AuthContext so useEffect does not redirect early
      setRegStep('set-password');
      await verifyRegistrationOtp(
        regEmail.trim(),
        cleanedOtp,
        staySignedIn ? 'persistent' : 'session'
      );
      setOtpCode('');
    } catch (err) {
      setRegStep('otp');
      setError(err instanceof Error ? err.message : 'OTP verification failed.');
    } finally {
      setBusy(false);
    }
  };

  // Step C: Set Portal Password for all future Email + Password logins
  const handleSetPostOtpPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (portalPassword.length < 8) {
      setError(t('profilePassTooShort'));
      return;
    }
    if (portalPassword !== confirmPortalPassword) {
      setError(t('profilePassMismatch'));
      return;
    }

    setBusy(true);
    try {
      const resp = await api.updatePortalPassword({ new_password: portalPassword });
      updateUserState(resp.user);
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save portal password.');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoLogin = async () => {
    setError(null);
    setBusy(true);
    try {
      await demoLogin(staySignedIn ? 'persistent' : 'session');
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-5xl items-center justify-center px-4 py-10 sm:px-6">
      <div className="grid w-full overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl md:grid-cols-5">
        {/* Left Info Panel with Lazy 3D Holographic Civic-Globe / Shield Backdrop */}
        <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-slate-950 via-emerald-950 to-civic-900 p-8 text-white md:col-span-2">
          <LazyCivicScene variant="auth" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-emerald-950/45 to-slate-950/85"
          />

          <div className="relative z-10">
            <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-emerald-300/25 bg-white/10 backdrop-blur-md">
              <ShieldCheck className="h-6 w-6 text-teal-300" />
            </div>
            <div className="mt-4 text-[11px] font-bold uppercase tracking-wider text-teal-200">
              {t('brandFull')}
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white drop-shadow-sm">
              {t('authTitle')}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-emerald-50/90">{t('authSubtitle')}</p>
          </div>

          {isLocalDevHost ? (
            <div className="relative z-10 mt-8 rounded-2xl border border-emerald-300/25 bg-slate-950/55 p-4 shadow-lg backdrop-blur-md">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-200">
                <Sparkles className="h-4 w-4" />
                {t('authDemoHeading')}
              </div>
              <p className="mt-1.5 text-xs text-emerald-50/90">{t('authDemoSub')}</p>
              <div className="mt-2 rounded-lg bg-slate-950/60 px-3 py-2 font-mono text-[11px] text-teal-100">
                <div>Email: citizen@municipal.gov.in</div>
                <div>Pass: Password@123</div>
              </div>
              <button
                type="button"
                onClick={handleDemoLogin}
                disabled={busy || googleBusy}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-slate-950 shadow transition hover:bg-emerald-50 disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4 text-emerald-700" />
                {busy ? t('authSigningIn') : t('authDemoButton')}
              </button>
            </div>
          ) : (
            <div className="relative z-10 mt-8 rounded-2xl border border-emerald-300/25 bg-slate-950/55 p-4 shadow-lg backdrop-blur-md">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-teal-200">
                <MailCheck className="h-4 w-4" />
                {t('authLiveSecurityHeading')}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-emerald-50/90">
                {t('authLiveSecurityBody')}
              </p>
            </div>
          )}
        </div>

        {/* Right Form Panel */}
        <div className="p-8 md:col-span-3">
          {/* Pre-Login English | Tamil Language Switcher right at the top of Login Card */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-civic-100 bg-civic-50/70 px-4 py-2.5">
            <span className="text-xs font-bold text-civic-900">{t('authChooseLang')}</span>
            <LanguageToggle />
          </div>

          {/* Step C: Dedicated Post-OTP Set Portal Password Card (already logged in via JWT) */}
          {mode === 'register' && regStep === 'set-password' ? (
            <div className="space-y-5">
              <div className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1 text-xs font-extrabold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                {t('authOtpVerifiedBadge')}
              </div>

              <div>
                <h2 className="text-lg font-extrabold text-slate-900">{t('authSetPassTitle')}</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{t('authSetPassDesc')}</p>
              </div>

              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>{t('profileSec2Warning')}</span>
              </div>

              {error && (
                <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSetPostOtpPassword} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {t('profileNewPassLabel')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={72}
                    value={portalPassword}
                    onChange={(e) => setPortalPassword(e.target.value)}
                    placeholder={t('profilePassPlaceholder')}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                    {t('profileConfirmPassLabel')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={72}
                    value={confirmPortalPassword}
                    onChange={(e) => setConfirmPortalPassword(e.target.value)}
                    placeholder={t('profilePassPlaceholder')}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  />
                </div>

                <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-civic-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-civic-700 disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}
                    {busy ? t('profilePassUpdating') : t('authSavePassContinueBtn')}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => navigate(redirectTo, { replace: true })}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-3 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
                  >
                    {t('authSkipForNowBtn')}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            <>
              {/* Session Persistence Toggle (Applies to both Google & Email Sign-In) */}
              <label className="mb-4 flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 transition hover:border-civic-300">
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    {t('staySignedInLabel')}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-500">
                    {t('staySignedInHint')}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={staySignedIn}
                  onChange={(e) => setStaySignedIn(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-civic-600 focus:ring-civic-500"
                />
              </label>

              {/* Method 1: Prominent Google Sign-In Section (Untouched) */}
              <div className="rounded-2xl border border-civic-200 bg-civic-50/40 p-4">
                <div className="text-center text-xs font-extrabold uppercase tracking-wider text-civic-900">
                  {t('authGoogleHeading')}
                </div>
                <p className="mt-1 text-center text-[11px] text-slate-600">{t('authGoogleSub')}</p>
                <div className="mt-3 flex flex-col items-center justify-center">
                  {googleBusy ? (
                    <div className="inline-flex items-center gap-2 py-2 text-xs font-semibold text-civic-700">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {t('authGoogleVerifying')}
                    </div>
                  ) : (
                    <>
                      <div
                        ref={googleBtnRef}
                        className="flex min-h-[44px] items-center justify-center"
                      />
                      {googleStatus === 'loading' && (
                        <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          {t('authGoogleLoading')}
                        </div>
                      )}
                      {googleStatus === 'unavailable' && (
                        <p className="text-center text-xs text-slate-500">
                          {t('authGoogleUnavailable')}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>

              <div className="my-5 flex items-center gap-3">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {t('authOrEmail')}
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              {/* Section 2 Tabs: Sign In | Create Citizen Account */}
              <div className="flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setRegStep('details');
                    setError(null);
                    setInfoNotice(null);
                  }}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${
                    mode === 'login'
                      ? 'bg-white text-civic-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <KeyRound className="h-4 w-4" />
                  {t('authTabSignIn')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError(null);
                    setInfoNotice(null);
                  }}
                  className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition ${
                    mode === 'register'
                      ? 'bg-white text-civic-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserPlus className="h-4 w-4" />
                  {t('authTabRegister')}
                </button>
              </div>

              {error && (
                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              {infoNotice && !error && (
                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs font-semibold text-emerald-900">
                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span>{infoNotice}</span>
                </div>
              )}

              {mode === 'login' ? (
                <form onSubmit={handleLogin} className="mt-5 space-y-4">
                  <div className="rounded-xl border border-sky-200 bg-sky-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-sky-950">
                    {t('authPortalPassNote')}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {t('authEmailLabel')}
                    </label>
                    <input
                      type="email"
                      required
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="citizen@municipal.gov.in"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {t('authPasswordLabel')}
                    </label>
                    <input
                      type="password"
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder={t('authPasswordPlaceholder')}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy || googleBusy}
                    className="w-full rounded-xl bg-civic-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-civic-700 disabled:opacity-60"
                  >
                    {busy ? t('authAuthenticating') : t('authSignInSubmit')}
                  </button>
                </form>
              ) : regStep === 'details' ? (
                /* Step A: Enter Details (No password yet) -> Send 6-Digit Verification OTP */
                <form onSubmit={handleRequestOtp} className="mt-5 space-y-4">
                  <div className="rounded-xl border border-sky-200 bg-sky-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-sky-950">
                    {t('authOtpStepAHint')}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {t('authFullNameLabel')} *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={t('authFullNamePlaceholder')}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                        {t('authEmailLabel')} *
                      </label>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                        {t('authPhoneLabel')}
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91-9840100000"
                        className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none transition focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {t('authHomeMuniLabel')}
                    </label>
                    <select
                      value={municipalityId}
                      onChange={(e) => setMunicipalityId(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                    >
                      <option value="">{t('authHomeMuniOptional')}</option>
                      {municipalities.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || googleBusy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-civic-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-civic-700 disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <MailCheck className="h-4 w-4" />
                    )}
                    {busy ? t('authSendingOtpBtn') : t('authSendOtpBtn')}
                  </button>
                </form>
              ) : (
                /* Step B: Verify 6-Digit Email OTP */
                <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                    <div className="text-sm font-extrabold text-slate-900">
                      {t('authOtpStepBTitle')}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                      <span>
                        {t('authOtpSentTo')}{' '}
                        <strong className="font-mono text-slate-900">{regEmail.trim()}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setRegStep('details');
                          setOtpCode('');
                          setError(null);
                          setInfoNotice(null);
                        }}
                        className="font-bold text-civic-600 hover:underline"
                      >
                        {t('authChangeEmailBtn')}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600">
                      {t('authOtpInputLabel')}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3 text-center font-mono text-2xl font-extrabold tracking-[0.4em] text-slate-900 outline-none transition focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                    />
                    <p className="mt-1 text-center text-[11px] text-slate-500">
                      {t('authOtpExpiresHint')}
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={busy || otpCode.length !== 6}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-civic-600 px-4 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-civic-700 disabled:opacity-60"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    {busy ? t('authVerifyingOtpBtn') : t('authVerifyOtpLoginBtn')}
                  </button>

                  <div className="flex items-center justify-center pt-1">
                    <button
                      type="button"
                      disabled={busy || resendCooldown > 0}
                      onClick={() => handleRequestOtp()}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-civic-700 hover:underline disabled:text-slate-400 disabled:no-underline"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {resendCooldown > 0
                        ? `${t('authResendInPrefix')} ${resendCooldown}s`
                        : t('authResendOtpBtn')}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
