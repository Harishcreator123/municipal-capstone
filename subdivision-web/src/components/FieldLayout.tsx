import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ClipboardList, HardHat, LogOut, Wrench } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { NotificationBell } from './NotificationBell';

export function FieldLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { scope } = useNotifications();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const readableRoleScope =
    user?.role === 'SUBDIVISION'
      ? [
          'Subdivision Supervisor',
          scope?.municipality_code || null,
          scope?.subdivision_name || null,
        ]
          .filter(Boolean)
          .join(' • ')
      : [
          'Local Field Crew',
          scope?.local_team_name || scope?.subdivision_name || null,
        ]
          .filter(Boolean)
          .join(' • ');

  return (
    <div className="flex min-h-screen flex-col bg-[#F2F6F5]">
      <header className="sticky top-0 z-40 shadow-sm">
        {/* Deep Pine-Slate Chrome Bar with Slow 20s Slanted Sheen & Calm 2px Gradient Strip */}
        <div className="relative bg-[#0D2420] text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden select-none"
          >
            <div className="calm-field-sheen absolute -inset-y-6 left-0 w-36" />
            <div className="calm-accent-strip absolute inset-x-0 bottom-0 h-[2px] opacity-85" />
          </div>

          <div className="relative z-10 mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-5">
              <Link to="/" className="group flex min-w-0 items-center gap-2.5">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-300/25 bg-[#158068]/90 text-white shadow-sm transition-transform duration-200 group-hover:scale-[1.03]">
                  <HardHat className="h-5 w-5 text-emerald-100" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="truncate text-xs font-extrabold tracking-tight text-white sm:text-sm">
                    Multi-Portal Municipal{' '}
                    <span className="text-[#86DFC4]">Routing System</span>
                  </div>
                  <div className="truncate text-[11px] font-medium text-emerald-100/75">
                    Subdivision &amp; Local Crew Portal
                  </div>
                </div>
              </Link>

              <nav className="hidden items-center gap-1 sm:flex">
                <NavLink
                  to="/"
                  end
                  className={({ isActive }) =>
                    `inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-all duration-200 ${
                      isActive
                        ? 'border-emerald-300/35 bg-[#158068] text-white shadow-sm'
                        : 'border-transparent text-emerald-100/80 hover:bg-white/10 hover:text-white'
                    }`
                  }
                >
                  <ClipboardList className="h-4 w-4" />
                  Work-Order Queue
                </NavLink>
              </nav>
            </div>

            {user && (
              <div className="flex shrink-0 items-center gap-2.5">
                <NotificationBell />

                <div
                  className="hidden items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 backdrop-blur-md sm:flex"
                  title={readableRoleScope}
                >
                  <Wrench className="h-3.5 w-3.5 shrink-0 text-[#86DFC4]" />
                  <div className="max-w-[260px] text-xs leading-tight">
                    <div className="truncate font-bold text-white">{user.full_name}</div>
                    <div className="truncate text-[10px] font-semibold text-emerald-200/85">
                      {readableRoleScope}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-emerald-50 transition-all duration-200 hover:border-[#CE8278]/50 hover:bg-[#9A3D3D]/35 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
