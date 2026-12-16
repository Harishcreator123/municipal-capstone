import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  FilePlus2,
  ClipboardList,
  ShieldCheck,
  LogOut,
  LogIn,
  Menu,
  Settings,
  X,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LanguageToggle, useLanguage } from '../context/LanguageContext';

export function Navbar() {
  const {
    user,
    sessionMode,
    showSessionPrompt,
    setSessionPersistence,
    dismissSessionPrompt,
    logout,
  } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
      isActive
        ? 'bg-civic-600 text-white shadow-sm'
        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`;

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-civic-900 text-white shadow-sm">
            <ShieldCheck className="h-5 w-5 text-sky-300" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-extrabold tracking-tight text-slate-900 sm:text-base">
              {t('brandPrefix')} <span className="text-civic-600">{t('brandHighlight')}</span>
            </div>
            <div className="text-[11px] font-medium text-slate-500">{t('citizenPortalSubtitle')}</div>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden items-center gap-1.5 md:flex">
          <NavLink to="/submit" className={navLinkClass}>
            <FilePlus2 className="h-4 w-4" />
            {t('navReportIssue')}
          </NavLink>
          <NavLink to="/my-complaints" className={navLinkClass}>
            <ClipboardList className="h-4 w-4" />
            {t('navMyComplaints')}
          </NavLink>
        </nav>

        {/* Desktop Language Switcher + Auth */}
        <div className="hidden items-center gap-3 md:flex">
          <LanguageToggle />
          {user ? (
            <>
              <Link
                to="/profile"
                title={t('navProfileSettings')}
                className="group flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 transition hover:border-civic-400 hover:bg-civic-50"
              >
                <UserCircle2 className="h-5 w-5 text-civic-600 transition group-hover:scale-105" />
                <div className="text-xs leading-tight">
                  <div className="font-semibold text-slate-800 group-hover:text-civic-800">
                    {user.full_name}
                  </div>
                  <div className="flex items-center gap-1 text-[10px] font-medium text-slate-500 group-hover:text-civic-700">
                    <Settings className="h-2.5 w-2.5" />
                    <span>{t('navProfileSettings')}</span>
                  </div>
                </div>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
              >
                <LogOut className="h-3.5 w-3.5" />
                {t('navSignOut')}
              </button>
            </>
          ) : (
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 rounded-lg bg-civic-900 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-civic-800"
            >
              <LogIn className="h-4 w-4" />
              {t('navSignIn')}
            </Link>
          )}
        </div>

        {/* Mobile Language Switcher + Menu Trigger */}
        <div className="flex items-center gap-2 md:hidden">
          <LanguageToggle compact />
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex items-center justify-center rounded-lg p-2 text-slate-600 hover:bg-slate-100"
            aria-label="Toggle Menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-200 bg-white px-4 pb-4 pt-3 md:hidden">
          <div className="flex flex-col gap-1.5">
            <NavLink to="/submit" className={navLinkClass} onClick={() => setMobileOpen(false)}>
              <FilePlus2 className="h-4 w-4" />
              {t('navReportIssue')}
            </NavLink>
            <NavLink
              to="/my-complaints"
              className={navLinkClass}
              onClick={() => setMobileOpen(false)}
            >
              <ClipboardList className="h-4 w-4" />
              {t('navMyComplaints')}
            </NavLink>
            {user && (
              <NavLink
                to="/profile"
                className={navLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                <Settings className="h-4 w-4" />
                {t('navProfileSettings')}
              </NavLink>
            )}
          </div>
          <div className="mt-3 border-t border-slate-200 pt-3">
            {user ? (
              <div className="flex items-center justify-between">
                <Link
                  to="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="text-xs hover:text-civic-700"
                >
                  <div className="font-semibold text-slate-800">{user.full_name}</div>
                  <div className="text-slate-500">{user.email}</div>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {t('navSignOut')}
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-civic-900 px-4 py-2 text-sm font-semibold text-white"
              >
                <LogIn className="h-4 w-4" />
                {t('navSignIn')}
              </Link>
            )}
          </div>
        </div>
      )}
      {/* Post-Login Dismissible Session Persistence Toast / Banner */}
      {user && showSessionPrompt && (
        <div className="border-t border-civic-200 bg-gradient-to-r from-civic-50 via-sky-50 to-indigo-50 px-4 py-2.5 shadow-sm">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-civic-950">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{t('sessionBannerMessage')}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSessionPersistence('persistent')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold shadow-sm transition ${
                  sessionMode === 'persistent'
                    ? 'bg-civic-600 text-white hover:bg-civic-700'
                    : 'border border-civic-300 bg-white text-civic-800 hover:bg-civic-50'
                }`}
              >
                {t('sessionBtnStay')}
              </button>
              <button
                type="button"
                onClick={() => setSessionPersistence('session')}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold shadow-sm transition ${
                  sessionMode === 'session'
                    ? 'bg-slate-900 text-white hover:bg-slate-800'
                    : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                {t('sessionBtnOnce')}
              </button>
              <button
                type="button"
                onClick={dismissSessionPrompt}
                className="rounded-lg p-1 text-slate-500 transition hover:bg-white hover:text-slate-800"
                aria-label="Dismiss session notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
