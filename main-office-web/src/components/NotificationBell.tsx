import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  Bell,
  CheckCheck,
  ClipboardCheck,
  Inbox,
  PhoneCall,
  RotateCcw,
} from 'lucide-react';
import { useNotifications } from '../context/NotificationsContext';
import type { NotificationItem } from '../types/api';

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function NotificationBell({ variant = 'light' }: { variant?: 'light' | 'dark' }) {
  const navigate = useNavigate();
  const { items, unreadCount, hasUrgentUnread, loading, isUnread, markItemRead, markAllRead } =
    useNotifications();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (evt: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    };
    const onEsc = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  const handleSelectItem = (item: NotificationItem) => {
    markItemRead(item.event_id);
    setOpen(false);
    navigate(item.action_path || (item.complaint_id ? `/complaints/${item.complaint_id}` : '/'));
  };

  const renderEventIcon = (item: NotificationItem) => {
    if (item.event_type === 'FIELD_HOLD' || item.event_type === 'SOS_SUBMITTED') {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E8C9C4] bg-[#FBF0EE] text-[#9A3D3D]">
          <AlertOctagon className="h-4 w-4" />
        </span>
      );
    }
    if (item.event_type === 'PENDING_VERIFICATION') {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12]">
          <ClipboardCheck className="h-4 w-4" />
        </span>
      );
    }
    if (item.event_type === 'CITIZEN_REOPENED') {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#E8C9C4] bg-[#FBF0EE] text-[#9A3D3D]">
          <RotateCcw className="h-4 w-4" />
        </span>
      );
    }
    if (item.event_type === 'EMERGENCY_CONTACT_APPROVAL') {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#DACCE8] bg-[#F4EFF9] text-[#5E477A]">
          <PhoneCall className="h-4 w-4" />
        </span>
      );
    }
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]">
        <Inbox className="h-4 w-4" />
      </span>
    );
  };

  const isDark = variant === 'dark';

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Command Alerts & Notifications"
        aria-expanded={open}
        className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl border transition-all duration-200 ${
          isDark
            ? 'border-white/15 bg-white/10 text-sky-100 hover:bg-white/20 hover:text-white'
            : 'border-[#DCE3EC] bg-white text-slate-600 shadow-sm hover:border-[#2E859E]/50 hover:bg-[#EDF6F9] hover:text-[#2E859E]'
        }`}
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            className={`absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1 py-0.5 font-mono text-[10px] font-extrabold leading-none text-white shadow-sm ring-2 tabular-nums ${
              isDark ? 'ring-[#0F1A26]' : 'ring-white'
            } ${hasUrgentUnread ? 'bg-[#CE8278]' : 'bg-[#5B97B8]'}`}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2.5 w-80 max-w-[92vw] overflow-hidden rounded-2xl border border-[#DCE3EC] bg-white text-slate-800 shadow-2xl sm:w-96">
          <div className="flex items-center justify-between gap-2 border-b border-[#DCE3EC] bg-[#EEF2F6] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-[#0F1A26]">Command Alerts</span>
              {unreadCount > 0 && (
                <span className="rounded-full border border-[#E8C9C4] bg-[#FBF0EE] px-2 py-0.5 font-mono text-[10px] font-bold text-[#9A3D3D] tabular-nums">
                  {unreadCount} new
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#2E859E] transition hover:bg-white"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all as read
              </button>
            )}
          </div>

          <div className="max-h-96 divide-y divide-[#EEF2F6] overflow-y-auto">
            {loading && items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                Checking command feed...
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                No recent alerts in your jurisdiction.
              </div>
            ) : (
              items.map((item) => {
                const unread = isUnread(item);
                const isUrgent = item.severity === 'urgent';
                const isAction = item.severity === 'action';
                return (
                  <button
                    key={item.event_id}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                      unread
                        ? isUrgent
                          ? 'bg-[#FBF0EE]/65 hover:bg-[#FBF0EE]'
                          : isAction
                            ? 'bg-[#FBF5E8]/65 hover:bg-[#FBF5E8]'
                            : 'bg-[#EBF4FA]/55 hover:bg-[#EBF4FA]'
                        : 'bg-white hover:bg-[#F6F8FB]'
                    }`}
                  >
                    {renderEventIcon(item)}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold leading-snug text-[#0F1A26]">
                          {item.title}
                        </span>
                        <span className="shrink-0 text-[10px] font-medium text-slate-400 tabular-nums">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600">
                        {item.preview}
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-[10px] font-semibold text-slate-400">
                        <span>{item.actor_name}</span>
                        {unread && (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[9px] font-extrabold ${
                              isUrgent
                                ? 'bg-[#E8C9C4]/80 text-[#9A3D3D]'
                                : isAction
                                  ? 'bg-[#EAD6AE]/70 text-[#8A5A12]'
                                  : 'bg-[#C8DFEE]/70 text-[#1D4E89]'
                            }`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            New
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
