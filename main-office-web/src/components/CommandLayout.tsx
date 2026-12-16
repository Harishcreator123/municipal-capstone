import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckSquare,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Shield,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function CommandLayout({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
      isActive
        ? 'bg-command-600 text-white shadow-sm'
        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
    }`;

  const sidebarContent = (
    <div className="flex h-full flex-col bg-command-950 text-white">
      {/* Brand */}
      <div className="flex h-16 items-center gap-3 border-b border-slate-800/80 px-5">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-command-600 shadow-lg shadow-command-600/30">
          <Shield className="h-5 w-5 text-white" />
        </div>
        <div className="leading-tight">
          <div className="text-xs font-extrabold tracking-tight text-white">
            Multi-Portal Municipal <span className="text-indigo-400">Routing System</span>
          </div>
          <div className="text-[11px] font-medium text-slate-400">Main Office Control Center</div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1.5 px-3 py-5">
        <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          Operations
        </div>
        <NavLink to="/" end className={navClass} onClick={() => setSidebarOpen(false)}>
          <LayoutDashboard className="h-4 w-4" />
          Central Command
        </NavLink>
        <NavLink to="/complaints" className={navClass} onClick={() => setSidebarOpen(false)}>
          <ListChecks className="h-4 w-4" />
          Priority Triage & GIS
        </NavLink>

        <div className="px-3 pb-1 pt-5 text-[10px] font-bold uppercase tracking-widest text-slate-500">
          Quick Queues
        </div>
        <Link
          to="/complaints?priority_band=URGENT"
          onClick={() => setSidebarOpen(false)}
          className="flex items-center gap-2.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-950/60 hover:text-rose-200"
        >
          <AlertTriangle className="h-4 w-4 text-rose-400" />
          Urgent & Emergencies
        </Link>
        <Link
          to="/complaints?status=PENDING_VERIFICATION"
          onClick={() => setSidebarOpen(false)}
          className="flex items-center gap-2.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-amber-300 transition hover:bg-amber-950/60 hover:text-amber-200"
        >
          <CheckSquare className="h-4 w-4 text-amber-400" />
          Pending Verification
        </Link>
      </nav>

      {/* Active Officer Footer */}
      {user && (
        <div className="border-t border-slate-800/80 p-4">
          <div className="rounded-xl bg-slate-900/90 p-3 ring-1 ring-slate-800">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-white">{user.full_name}</div>
                <div className="truncate text-[11px] text-slate-400">{user.email}</div>
              </div>
              <span className="shrink-0 rounded-md bg-indigo-500/20 px-2 py-0.5 text-[10px] font-extrabold text-indigo-300 ring-1 ring-indigo-500/30">
                {user.role}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-rose-600 hover:text-white"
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
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw]">
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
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
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="rounded-lg p-2 text-slate-700 hover:bg-slate-100"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="truncate text-xs font-extrabold text-slate-900">
            Multi-Portal Municipal Routing System
          </span>
          <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
            {user?.role}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
