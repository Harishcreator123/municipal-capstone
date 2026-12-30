import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  LogIn,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { LanguageToggle, useLanguage } from '../context/LanguageContext';
import { NotificationBell } from './NotificationBell';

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

  const desktopNavLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-all duration-200 ${
      isActive
        ? 'bg-[#0F766E] text-white shadow-sm ring-1 ring-teal-300/35'
        : 'text-teal-50/85 hover:bg-white/10 hover:text-white'
    }`;

  const mobileNavLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all duration-200 ${
      isActive
        ? 'bg-[#0F766E] text-white shadow-sm'
        : 'text-slate-700 hover:bg-[#ECF6F6] hover:text-[#0E222B]'
    }`;

  const handleLogout = () => {
    logout();
    setMobileOpen(false);
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 shadow-sm">
      {/* Main Ocean-Teal Chrome Bar — decorative shimmer sits inside its own overflow-hidden layer */}
      <div className="relative bg-[#0E222B] text-white">
        {/* Signature Slanted Slow Left-to-Right Crossing Beam + Calm 2px Bottom Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden select-none"
        >
          <div className="calm-shimmer-beam absolute -inset-y-6 left-0 w-36" />
          <div className="calm-shimmer-trail absolute -inset-y-6 left-0 w-28" />
          <div className="calm-accent-strip absolute inset-x-0 bottom-0 h-[2px] opacity-90" />
        </div>

        <div className="relative z-10 mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="group flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-teal-300/25 bg-[#0F766E]/90 text-white shadow-sm transition-transform duration-200 group-hover:scale-[1.03]">
              <ShieldCheck className="h-5 w-5 text-teal-100" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-extrabold tracking-tight text-white sm:text-base">
                {t('brandPrefix')}{' '}
                <span className="text-teal-300">{t('brandHighlight')}</span>
              </div>
              <div className="text-[11px] font-medium text-teal-100/75">
                {t('citizenPortalSubtitle')}
              </div>
            </div>
          </Link>

          {/* Desktop Nav */}
          <nav className="hidden items-center gap-1.5 md:flex">
            <NavLink to="/submit" className={desktopNavLinkClass}>
              <FilePlus2 className="h-4 w-4" />
              {t('navReportIssue')}
            </NavLink>
            <NavLink to="/my-complaints" className={desktopNavLinkClass}>
              <ClipboardList className="h-4 w-4" />
              {t('navMyComplaints')}
            </NavLink>
          </nav>

          {/* Desktop Language Switcher + Notification Bell + Auth */}
          <div className="hidden items-center gap-3 md:flex">
            <LanguageToggle variant="dark" />
            {user && <NotificationBell />}
            {user ? (
              <>
                <Link
                  to="/profile"
                  title={t('navProfileSettings')}
                  className="group flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 backdrop-blur-md transition-all duration-200 hover:border-teal-300/45 hover:bg-white/15"
                >
                  <UserCircle2 className="h-5 w-5 text-teal-200 transition-transform duration-200 group-hover:scale-105" />
                  <div className="text-xs leading-tight">
                    <div className="font-semibold text-white">{user.full_name}</div>
                    <div className="flex items-center gap-1 text-[10px] font-medium text-teal-200/85">
                      <Settings className="h-2.5 w-2.5" />
                      <span>{t('navProfileSettings')}</span>
                    </div>
                  </div>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-teal-50/90 transition-all duration-200 hover:border-[#E8C9C4]/60 hover:bg-[#9A3D3D]/30 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {t('navSignOut')}
                </button>
              </>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#0F766E] px-4 py-2 text-sm font-semibold text-white shadow-sm ring-1 ring-teal-300/30 transition-all duration-200 hover:bg-[#0D9488]"
              >
                <LogIn className="h-4 w-4" />
                {t('navSignIn')}
              </Link>
            )}
          </div>

          {/* Mobile Language Switcher + Notification Bell + Menu Trigger */}
          <div className="flex items-center gap-2 md:hidden">
            <LanguageToggle compact variant="dark" />
            {user && <NotificationBell />}
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/10 p-2 text-teal-50 transition hover:bg-white/15"
              aria-label="Toggle Menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer (outside overflow-hidden chrome layer so nothing clips) */}
      {mobileOpen && (
        <div className="border-b border-[#DCE6E9] bg-white px-4 pb-4 pt-3 shadow-md md:hidden">
          <div className="flex flex-col gap-1.5">
            <NavLink to="/submit" className={mobileNavLinkClass} onClick={() => setMobileOpen(false)}>
              <FilePlus2 className="h-4 w-4" />
              {t('navReportIssue')}
            </NavLink>
            <NavLink
              to="/my-complaints"
              className={mobileNavLinkClass}
              onClick={() => setMobileOpen(false)}
            >
              <ClipboardList className="h-4 w-4" />
              {t('navMyComplaints')}
            </NavLink>
            {user && (
              <NavLink
                to="/profile"
                className={mobileNavLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                <Settings className="h-4 w-4" />
                {t('navProfileSettings')}
              </NavLink>
            )}
          </div>
          <div className="mt-3 border-t border-[#DCE6E9] pt-3">
            {user ? (
              <div className="flex items-center justify-between gap-2">
                <Link
                  to="/profile"
                  onClick={() => setMobileOpen(false)}
                  className="min-w-0 text-xs hover:text-civic-700"
                >
                  <div className="truncate font-semibold text-slate-800">{user.full_name}</div>
                  <div className="truncate text-slate-500">{user.email}</div>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#E8C9C4] bg-[#FBF0EE] px-3 py-1.5 text-xs font-semibold text-[#9A3D3D] transition hover:bg-[#f5e1dd]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  {t('navSignOut')}
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                onClick={() => setMobileOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0D9488]"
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
        <div className="border-b border-[#C1E0E0] bg-gradient-to-r from-[#E9F5F5] via-[#EBF4FA] to-[#EDF6F1] px-4 py-2.5 shadow-sm">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0E222B]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#2D6A4F]" />
              <span>{t('sessionBannerMessage')}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSessionPersistence('persistent')}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold shadow-sm transition-all duration-200 ${
                  sessionMode === 'persistent'
                    ? 'bg-[#0F766E] text-white hover:bg-[#0D9488]'
                    : 'border border-[#C1E0E0] bg-white text-[#0F6B6E] hover:bg-[#E9F5F5]'
                }`}
              >
                {t('sessionBtnStay')}
              </button>
              <button
                type="button"
                onClick={() => setSessionPersistence('session')}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold shadow-sm transition-all duration-200 ${
                  sessionMode === 'session'
                    ? 'bg-[#0E222B] text-white hover:bg-[#173340]'
                    : 'border border-[#DCE6E9] bg-white text-slate-700 hover:bg-[#F2F6F7]'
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
