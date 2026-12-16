import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Save,
  ShieldCheck,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LanguageToggle, useLanguage } from '../context/LanguageContext';
import { api } from '../lib/api';
import type { Municipality } from '../types/api';

const LANDMARK_STORAGE_KEY = 'mpmrs_default_landmark';
const ALERT_PREFS_STORAGE_KEY = 'mpmrs_alert_prefs';

interface AlertPrefs {
  smsSla: boolean;
  emailUpdates: boolean;
}

function readAlertPrefs(): AlertPrefs {
  try {
    const raw = localStorage.getItem(ALERT_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AlertPrefs>;
      return {
        smsSla: parsed.smsSla ?? true,
        emailUpdates: parsed.emailUpdates ?? true,
      };
    }
  } catch {
    // fallback defaults
  }
  return { smsSla: true, emailUpdates: true };
}

function readLocalLandmark(): string {
  try {
    return localStorage.getItem(LANDMARK_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function ProfilePage() {
  const { user, updateUserState } = useAuth();
  const { t } = useLanguage();

  const [municipalities, setMunicipalities] = useState<Municipality[]>([]);

  // Section 1: Personal & Civic Profile
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [municipalityId, setMunicipalityId] = useState<string>(
    user?.municipality_id != null ? String(user.municipality_id) : ''
  );
  const [defaultLandmark, setDefaultLandmark] = useState(
    user?.default_landmark || readLocalLandmark()
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Section 2: Portal Password (This Website Only)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Section 3: Notification Preferences
  const [alertPrefs, setAlertPrefs] = useState<AlertPrefs>(readAlertPrefs);
  const [prefsNotice, setPrefsNotice] = useState(false);

  useEffect(() => {
    api
      .getMunicipalities()
      .then(setMunicipalities)
      .catch(() => {});
  }, []);

  // Sync form fields if user refreshes from /api/auth/me
  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name || '');
    setPhone(user.phone || '');
    setMunicipalityId(user.municipality_id != null ? String(user.municipality_id) : '');
    if (user.default_landmark) {
      setDefaultLandmark(user.default_landmark);
    }
  }, [user]);

  if (!user) return null;

  const isGoogleAccount = user.auth_provider === 'GOOGLE';
  const hasPortalPassword = Boolean(user.has_password);
  const canSetOrResetWithoutCurrent = !hasPortalPassword || isGoogleAccount;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSuccess(null);
    setSavingProfile(true);
    try {
      const cleanedLandmark = defaultLandmark.trim() || null;
      const updated = await api.updateProfile({
        full_name: fullName.trim(),
        phone: phone.trim() || null,
        municipality_id: municipalityId ? Number(municipalityId) : null,
        default_landmark: cleanedLandmark,
      });
      try {
        if (cleanedLandmark) localStorage.setItem(LANDMARK_STORAGE_KEY, cleanedLandmark);
        else localStorage.removeItem(LANDMARK_STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
      updateUserState(updated);
      setProfileSuccess(t('profileSavedSuccess'));
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePortalPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (newPassword.length < 8) {
      setPasswordError(t('profilePassTooShort'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError(t('profilePassMismatch'));
      return;
    }

    setSavingPassword(true);
    try {
      const resp = await api.updatePortalPassword({
        current_password: canSetOrResetWithoutCurrent ? undefined : currentPassword,
        new_password: newPassword,
      });
      updateUserState(resp.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(resp.message);
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'Could not update portal password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const toggleAlertPref = (key: keyof AlertPrefs) => {
    setAlertPrefs((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(ALERT_PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    setPrefsNotice(true);
    window.setTimeout(() => setPrefsNotice(false), 2500);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-civic-900 via-civic-800 to-blue-900 p-6 text-white shadow-lg sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
              <UserCircle2 className="h-8 w-8 text-sky-200" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">{t('profilePageTitle')}</h1>
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-sky-100/90 sm:text-sm">
                {t('profilePageSubtitle')}
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold text-white">
                  <Mail className="h-3.5 w-3.5 text-sky-200" />
                  {user.email}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                    isGoogleAccount
                      ? 'bg-emerald-400/20 text-emerald-100 ring-1 ring-emerald-300/40'
                      : 'bg-sky-400/20 text-sky-100 ring-1 ring-sky-300/40'
                  }`}
                >
                  {isGoogleAccount ? t('profileBadgeGoogle') : t('profileBadgeEmail')}
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${
                    hasPortalPassword
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-400/25 text-amber-100 ring-1 ring-amber-300/40'
                  }`}
                >
                  {hasPortalPassword ? t('profileBadgeHasPass') : t('profileBadgeNoPass')}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 7 cols: Section 1 (Personal & Civic Profile) + Section 2 (Portal Password) */}
        <div className="space-y-6 lg:col-span-7">
          {/* Section 1: Personal & Civic Profile */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Building2 className="h-4 w-4 text-civic-600" />
              {t('profileSec1Title')}
            </h2>
            <p className="mt-1 text-xs text-slate-500">{t('profileSec1Desc')}</p>

            {profileError && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{profileError}</span>
              </div>
            )}
            {profileSuccess && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{profileSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
              {/* Read-only Email + Provider Badge */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-500">
                  {t('profileReadOnlyEmail')}
                </label>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
                  <span className="font-mono font-semibold text-slate-700">{user.email}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${
                      isGoogleAccount
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-sky-100 text-sky-800'
                    }`}
                  >
                    {isGoogleAccount ? t('profileBadgeGoogle') : t('profileBadgeEmail')}
                  </span>
                </div>
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  {t('authFullNameLabel')} *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                />
              </div>

              {/* Mobile / Emergency SOS Callback Phone */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                  <Phone className="h-3.5 w-3.5 text-red-600" />
                  {t('profileCallbackLabel')}
                </label>
                <input
                  type="tel"
                  maxLength={25}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91-9840100001"
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                />
                <p className="mt-1 text-[11px] text-slate-500">{t('profileCallbackHint')}</p>
              </div>

              {/* Home Municipal Corporation */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                  {t('profileHomeCorpLabel')}
                </label>
                <select
                  value={municipalityId}
                  onChange={(e) => setMunicipalityId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                >
                  <option value="">{t('profileHomeCorpNone')}</option>
                  {municipalities.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.code}) — {m.district}
                    </option>
                  ))}
                </select>
              </div>

              {/* Default Street Address / Landmark */}
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
                  <MapPin className="h-3.5 w-3.5 text-civic-600" />
                  {t('profileLandmarkLabel')}
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={defaultLandmark}
                  onChange={(e) => setDefaultLandmark(e.target.value)}
                  placeholder={t('profileLandmarkPlaceholder')}
                  className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                />
                <p className="mt-1 text-[11px] text-slate-500">{t('profileLandmarkHint')}</p>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 rounded-xl bg-civic-600 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-civic-700 disabled:opacity-60"
              >
                {savingProfile ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                {savingProfile ? t('profileSavingBtn') : t('profileSaveBtn')}
              </button>
            </form>
          </section>

          {/* Section 2: Portal Password (This Website Only) */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <KeyRound className="h-4 w-4 text-civic-600" />
              {t('profileSec2Title')}
            </h2>

            {/* Prominent Portal-Only Password Info Notice */}
            <div className="mt-3 flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs font-semibold leading-relaxed text-amber-950">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <span>{t('profileSec2Warning')}</span>
            </div>

            <div className="mt-4">
              <div className="text-sm font-extrabold text-slate-900">
                {canSetOrResetWithoutCurrent
                  ? t('profileSetResetPassTitle')
                  : t('profileChangePassTitle')}
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {canSetOrResetWithoutCurrent
                  ? t('profileSetResetPassDesc')
                  : t('profileChangePassDesc')}
              </p>
            </div>

            {passwordError && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{passwordError}</span>
              </div>
            )}
            {passwordSuccess && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <span>{passwordSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSavePortalPassword} className="mt-4 space-y-4">
              {!canSetOrResetWithoutCurrent && (
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                    {t('profileCurrentPassLabel')}
                  </label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder={t('authPasswordPlaceholder')}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  />
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                    {t('profileNewPassLabel')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={72}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder={t('profilePassPlaceholder')}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wide text-slate-600">
                    {t('profileConfirmPassLabel')}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={72}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder={t('profilePassPlaceholder')}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-civic-600 focus:ring-2 focus:ring-civic-600/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingPassword}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-slate-800 disabled:opacity-60"
              >
                {savingPassword ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Lock className="h-4 w-4" />
                )}
                {savingPassword
                  ? t('profilePassUpdating')
                  : canSetOrResetWithoutCurrent
                    ? t('profileSetResetPassBtn')
                    : t('profileChangePassBtn')}
              </button>
            </form>
          </section>
        </div>

        {/* Right 5 cols: Section 3 (Language, Alert Preferences & Quick Actions) */}
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900">
              <Bell className="h-4 w-4 text-civic-600" />
              {t('profileSec3Title')}
            </h2>

            {/* Language Switcher */}
            <div className="mt-4 rounded-2xl border border-civic-100 bg-civic-50/50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold uppercase tracking-wide text-civic-950">
                  {t('profileLangLabel')}
                </span>
                <LanguageToggle />
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
                {t('profileLangHint')}
              </p>
            </div>

            {/* SMS & Email SLA Notification Toggles */}
            <div className="mt-4 space-y-3">
              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-civic-300">
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    {t('profileSmsToggleTitle')}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    {t('profileSmsToggleDesc')}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={alertPrefs.smsSla}
                  onChange={() => toggleAlertPref('smsSla')}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-civic-600 focus:ring-civic-500"
                />
              </label>

              <label className="flex cursor-pointer items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-civic-300">
                <div>
                  <div className="text-xs font-extrabold text-slate-900">
                    {t('profileEmailToggleTitle')}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500">
                    {t('profileEmailToggleDesc')}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={alertPrefs.emailUpdates}
                  onChange={() => toggleAlertPref('emailUpdates')}
                  className="mt-1 h-4 w-4 shrink-0 rounded border-slate-300 text-civic-600 focus:ring-civic-500"
                />
              </label>

              {prefsNotice && (
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {t('profilePrefsSaved')}
                </div>
              )}
            </div>
          </section>

          {/* Quick Actions */}
          <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-sm font-extrabold uppercase tracking-wide text-slate-600">
              {t('profileQuickActionsTitle')}
            </h2>
            <div className="mt-3 space-y-2.5">
              <Link
                to="/submit"
                className="flex items-center justify-between rounded-2xl bg-civic-600 px-4 py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-civic-700"
              >
                <span className="inline-flex items-center gap-2">
                  <FilePlus2 className="h-4 w-4" />
                  {t('navReportIssue')}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                to="/my-complaints"
                className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm font-bold text-slate-800 transition hover:border-civic-400 hover:bg-civic-50/40"
              >
                <span className="inline-flex items-center gap-2">
                  <ClipboardList className="h-4 w-4 text-civic-600" />
                  {t('navMyComplaints')}
                </span>
                <span aria-hidden="true">→</span>
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
