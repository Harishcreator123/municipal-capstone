import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  MessageSquare,
} from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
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

export function NotificationBell() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const { items, unreadCount, hasActionUnread, loading, isUnread, markItemRead, markAllRead } =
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
    navigate(item.action_path || (item.complaint_id ? `/complaints/${item.complaint_id}` : '/my-complaints'));
  };

  const renderEventIcon = (item: NotificationItem) => {
    if (item.event_type === 'INFORMATION_REQUESTED') {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12]">
          <AlertCircle className="h-4 w-4" />
        </span>
      );
    }
    if (item.event_type === 'AWAITING_CITIZEN_CONFIRMATION') {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#C6E0D1] bg-[#EDF6F1] text-[#2D6A4F]">
          <CheckCircle2 className="h-4 w-4" />
        </span>
      );
    }
    if (item.event_type === 'OFFICIAL_UPDATE') {
      return (
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]">
          <MessageSquare className="h-4 w-4" />
        </span>
      );
    }
    return (
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#C1E0E0] bg-[#E9F5F5] text-[#0F6B6E]">
        <Clock className="h-4 w-4" />
      </span>
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={t('notifTitle')}
        aria-expanded={open}
        className="relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-teal-50 backdrop-blur-md transition-all duration-200 hover:border-teal-300/45 hover:bg-white/15 hover:text-white"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <span
            className={`absolute -right-1.5 -top-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1 py-0.5 font-mono text-[10px] font-extrabold leading-none text-white shadow-sm ring-2 ring-[#0E222B] tabular-nums ${
              hasActionUnread ? 'bg-[#CE8278]' : 'bg-[#559EA0]'
            }`}
          >
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2.5 w-80 max-w-[92vw] overflow-hidden rounded-2xl border border-[#DCE6E9] bg-white text-slate-800 shadow-2xl sm:w-96">
          {/* Popover Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[#DCE6E9] bg-[#F2F6F7] px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold text-[#0E222B]">{t('notifTitle')}</span>
              {unreadCount > 0 && (
                <span className="rounded-full border border-[#E8C9C4] bg-[#FBF0EE] px-2 py-0.5 font-mono text-[10px] font-bold text-[#9A3D3D] tabular-nums">
                  {unreadCount}
                </span>
              )}
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#0F6B6E] transition hover:bg-[#E9F5F5]"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                {t('notifMarkAllRead')}
              </button>
            )}
          </div>

          {/* Popover List */}
          <div className="max-h-96 divide-y divide-[#EEF3F4] overflow-y-auto">
            {loading && items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                {t('notifLoading')}
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-500">
                {t('notifEmpty')}
              </div>
            ) : (
              items.map((item) => {
                const unread = isUnread(item);
                const isInfoReq = item.event_type === 'INFORMATION_REQUESTED';
                return (
                  <button
                    key={item.event_id}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors ${
                      unread
                        ? isInfoReq
                          ? 'bg-[#FBF5E8]/70 hover:bg-[#FBF5E8]'
                          : 'bg-[#EBF4FA]/55 hover:bg-[#EBF4FA]/90'
                        : 'bg-white hover:bg-[#F2F6F7]/70'
                    }`}
                  >
                    {renderEventIcon(item)}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-bold leading-snug text-[#0E222B]">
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
                              isInfoReq
                                ? 'bg-[#EAD6AE]/70 text-[#8A5A12]'
                                : 'bg-[#C8DFEE]/70 text-[#1D4E89]'
                            }`}
                          >
                            <span className="h-1.5 w-1.5 rounded-full bg-current" />
                            {isInfoReq ? t('notifActionNeeded') : t('notifNewUpdate')}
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
