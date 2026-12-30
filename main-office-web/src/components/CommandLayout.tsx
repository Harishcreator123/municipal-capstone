import React, { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  CheckSquare,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { api } from '../lib/api';
import { NotificationBell } from './NotificationBell';

interface LiveQueueCounts {
  urgent: number;
  pendingVerification: number;
}

function getInitials(name: string | null | undefined): string {
  if (!name) return 'MO';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'MO';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function CommandLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { scopeLabel } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [counts, setCounts] = useState<LiveQueueCounts | null>(null);

  const fetchLiveCounts = useCallback(() => {
    if (!user) return;
    api
      .getDashboardAnalytics(null)
      .then((data) => {
        setCounts({
          urgent: data.urgent,
          pendingVerification: data.pending_verification,
        });
      })
      .catch(() => {
        // Non-blocking sidebar counter lookup
      });
  }, [user]);

  useEffect(() => {
    fetchLiveCounts();
  }, [fetchLiveCounts, location.pathname]);

  // Gentle 30s active-tab polling for live sidebar counts (paused when hidden)
  useEffect(() => {
    if (!user) return;
    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        fetchLiveCounts();
      }
    }, 30000);
    const onFocusOrVis = () => {
      if (!document.hidden) fetchLiveCounts();
    };
    window.addEventListener('focus', onFocusOrVis);
    document.addEventListener('visibilitychange', onFocusOrVis);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVis);
      document.removeEventListener('visibilitychange', onFocusOrVis);
    };
  }, [user, fetchLiveCounts]);

  useEffect(() => {
    const onAnalyticsUpdated = (evt: Event) => {
      const detail = (evt as CustomEvent<{ urgent?: number; pending_verification?: number }>).detail;
      if (
        detail &&
        typeof detail.urgent === 'number' &&
        typeof detail.pending_verification === 'number'
      ) {
        setCounts({
          urgent: detail.urgent,
          pendingVerification: detail.pending_verification,
        });
      } else {
        fetchLiveCounts();
      }
    };
    window.addEventListener('mpmrs:analytics-updated', onAnalyticsUpdated);
    return () => window.removeEventListener('mpmrs:analytics-updated', onAnalyticsUpdated);
  }, [fetchLiveCounts]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const searchParams = new URLSearchParams(location.search);
  const isUrgentSubActive =
    location.pathname === '/complaints' && searchParams.get('priority_band') === 'URGENT';
  const isOfficeCheckSubActive =
    location.pathname === '/complaints' && searchParams.get('status') === 'PENDING_VERIFICATION';
  const isPrimaryQueueActive =
    location.pathname.startsWith('/complaints') && !isUrgentSubActive && !isOfficeCheckSubActive;

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-all duration-200 ${
      isActive
        ? 'border-[#2E859E]/45 bg-[#2E859E]/20 text-white shadow-sm'
        : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white'
    }`;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0F1A26] text-white">
      {/* Brand */}
      <div className="relative flex h-16 items-center gap-3 border-b border-white/10 px-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#2E859E]/40 bg-[#2E859E]/25 text-sky-200 shadow-sm">
          <Shield className="h-5 w-5" />
        </div>
        <div className="min-w-0 leading-tight">
          <div className="text-xs font-extrabold tracking-tight text-white">
            Multi-Portal Municipal <span className="text-[#7CC4D8]">Routing System</span>
          </div>
          <div className="text-[11px] font-medium text-slate-400">Main Office Control Center</div>
        </div>
      </div>

      {/* Streamlined Navigation */}
      <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-5">
        <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400/80">
          Operations
        </div>
        <NavLink to="/" end className={navClass} onClick={() => setSidebarOpen(false)}>
          <LayoutDashboard className="h-4 w-4 shrink-0 text-[#7CC4D8]" />
          <span>Central Command</span>
        </NavLink>

        <div className="space-y-1">
          <Link
            to="/complaints"
            onClick={() => setSidebarOpen(false)}
            className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition-all duration-200 ${
              isPrimaryQueueActive
                ? 'border-[#2E859E]/45 bg-[#2E859E]/20 text-white shadow-sm'
                : 'border-transparent text-slate-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <ListChecks className="h-4 w-4 shrink-0 text-[#7CC4D8]" />
            <span>Priority Triage &amp; GIS</span>
          </Link>

          {/* Indented Quick-Filter Sub-Items with Calm Live Analytics Counts */}
          <div className="ml-4 space-y-1 border-l border-white/10 pl-3 pt-0.5">
            <Link
              to="/complaints?priority_band=URGENT"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-all duration-200 ${
                isUrgentSubActive
                  ? 'border-[#CE8278]/50 bg-[#CE8278]/20 text-[#F7D7D3]'
                  : 'border-transparent text-[#E6B3AC] hover:bg-white/5 hover:text-white'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="h-3.5 w-3.5 text-[#CE8278]" />
                Urgent
              </span>
              {counts != null && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold tabular-nums ${
                    counts.urgent > 0
                      ? 'bg-[#CE8278]/30 text-[#FCE7E4] ring-1 ring-[#CE8278]/45'
                      : 'bg-white/5 text-slate-400'
                  }`}
                >
                  {counts.urgent}
                </span>
              )}
            </Link>

            <Link
              to="/complaints?status=PENDING_VERIFICATION"
              onClick={() => setSidebarOpen(false)}
              className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs font-semibold transition-all duration-200 ${
                isOfficeCheckSubActive
                  ? 'border-[#D4AA61]/50 bg-[#D4AA61]/20 text-[#FBF0D9]'
                  : 'border-transparent text-[#E5C68E] hover:bg-white/5 hover:text-white'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <CheckSquare className="h-3.5 w-3.5 text-[#D4AA61]" />
                Office Check
              </span>
              {counts != null && (
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-extrabold tabular-nums ${
                    counts.pendingVerification > 0
                      ? 'bg-[#D4AA61]/30 text-[#FBF0D9] ring-1 ring-[#D4AA61]/45'
                      : 'bg-white/5 text-slate-400'
                  }`}
                >
                  {counts.pendingVerification}
                </span>
              )}
            </Link>
          </div>
        </div>

        {(user?.role === 'SYSTEM_ADMIN' || user?.role === 'MAIN_OFFICE') && (
          <div className="pt-3">
            <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400/80">
              Administration
            </div>
            <NavLink to="/staff" className={navClass} onClick={() => setSidebarOpen(false)}>
              <Users className="h-4 w-4 shrink-0 text-[#7CC4D8]" />
              <span>Staff &amp; Offices</span>
            </NavLink>
          </div>
        )}
      </nav>

      {/* Active Officer Footer — Clean 2-Line Stacked Profile Card (Zero Name Truncation) */}
      {user && (
        <div className="border-t border-white/10 p-4">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5">
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#2E859E]/45 bg-[#2E859E]/25 text-xs font-extrabold text-sky-100">
                {getInitials(user.full_name)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold leading-snug text-white">
                  {user.full_name}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="rounded-md border border-[#2E859E]/40 bg-[#2E859E]/20 px-1.5 py-0.5 text-[10px] font-bold text-[#9ED4E3]">
                    {user.role.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="mt-1 truncate text-[11px] text-slate-400" title={user.email}>
                  {user.email}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-semibold text-slate-200 transition-all duration-200 hover:border-[#CE8278]/50 hover:bg-[#9A3D3D]/35 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#EEF2F6]">
      {/* Desktop Sidebar (256px / w-64) */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800/40 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0F1A26]/65 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[82vw]">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-3 top-4 z-20 rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Close sidebar"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar (popover sits OUTSIDE overflow-hidden shimmer layer) */}
        <header className="relative sticky top-0 z-30 bg-[#0F1A26] text-white shadow-sm lg:hidden">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden select-none"
          >
            <div className="calm-command-sheen absolute -inset-y-4 left-0 w-36" />
            <div className="calm-accent-strip absolute inset-x-0 bottom-0 h-[2px] opacity-85" />
          </div>
          <div className="relative z-10 flex h-14 items-center justify-between gap-2 px-4">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl border border-white/10 bg-white/5 p-2 text-slate-100 hover:bg-white/10"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="truncate text-xs font-extrabold text-white">
              Multi-Portal Municipal Routing System
            </span>
            <div className="flex items-center gap-2">
              <NotificationBell variant="dark" />
              <span className="hidden rounded-lg border border-[#2E859E]/40 bg-[#2E859E]/20 px-2 py-0.5 text-[10px] font-bold text-[#9ED4E3] sm:inline-block">
                {user?.role}
              </span>
            </div>
          </div>
        </header>

        {/* Slim Desktop Command Utility Bar — Clear Scope Badge + Unclipped Notification Bell */}
        <header className="sticky top-0 z-30 hidden h-14 items-center justify-between border-b border-[#DCE3EC] bg-white/95 px-8 backdrop-blur-md lg:flex">
          <div className="flex items-center gap-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C8DFEE] bg-[#EBF4FA] px-3 py-1 font-bold text-[#1D4E89]">
              <Building2 className="h-3.5 w-3.5 text-[#2E859E]" />
              Scope: {scopeLabel}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className="h-2 w-2 rounded-full bg-[#74A88B]" />
              Live sync active
            </span>
            <NotificationBell variant="light" />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
