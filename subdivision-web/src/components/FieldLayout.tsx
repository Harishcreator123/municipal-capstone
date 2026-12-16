import React from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { ClipboardList, HardHat, LogOut, Wrench } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function FieldLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="sticky top-0 z-40 border-b border-emerald-900/40 bg-field-950 text-white shadow-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-field-600 shadow-lg shadow-emerald-900/40">
                <HardHat className="h-5 w-5 text-white" />
              </div>
              <div className="leading-tight">
                <div className="text-xs font-extrabold tracking-tight text-white sm:text-sm">
                  Multi-Portal Municipal <span className="text-emerald-400">Routing System</span>
                </div>
                <div className="text-[11px] font-medium text-emerald-200/75">
                  Subdivision &amp; Local Crew Portal
                </div>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 sm:flex">
              <NavLink
                to="/"
                end
                className={({ isActive }) =>
                  `inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                    isActive
                      ? 'bg-field-600 text-white shadow-sm'
                      : 'text-emerald-100/80 hover:bg-emerald-900/60 hover:text-white'
                  }`
                }
              >
                <ClipboardList className="h-4 w-4" />
                Work-Order Queue
              </NavLink>
            </nav>
          </div>

          {user && (
            <div className="flex items-center gap-3">
              <div className="hidden items-center gap-2 rounded-xl bg-emerald-950/90 px-3 py-1.5 ring-1 ring-emerald-700/60 sm:flex">
                <Wrench className="h-3.5 w-3.5 text-emerald-400" />
                <div className="text-xs leading-tight">
                  <div className="font-bold text-white">{user.full_name}</div>
                  <div className="text-[10px] font-semibold text-emerald-300">
                    {user.role === 'SUBDIVISION' ? 'Subdivision Supervisor' : 'Local Field Crew'}
                    {user.subdivision_id ? ` • Sub #${user.subdivision_id}` : ''}
                    {user.local_team_id ? ` • Team #${user.local_team_id}` : ''}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-800 bg-emerald-900/50 px-3 py-1.5 text-xs font-bold text-emerald-100 transition hover:border-rose-500 hover:bg-rose-600 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
