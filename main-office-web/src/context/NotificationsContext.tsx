import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import type {
  NotificationItem,
  NotificationScope,
  NotificationSummaryResponse,
} from '../types/api';
import { useAuth } from './AuthContext';

interface StoredReadState {
  lastSeenAt: string | null;
  readIds: string[];
}

function storageKeyFor(userId: string): string {
  return `mpmrs_notif_seen_${userId}`;
}

function loadReadState(userId: string): StoredReadState {
  try {
    const raw = localStorage.getItem(storageKeyFor(userId));
    if (!raw) return { lastSeenAt: null, readIds: [] };
    const parsed = JSON.parse(raw) as Partial<StoredReadState>;
    return {
      lastSeenAt: typeof parsed.lastSeenAt === 'string' ? parsed.lastSeenAt : null,
      readIds: Array.isArray(parsed.readIds)
        ? parsed.readIds.filter((x): x is string => typeof x === 'string').slice(-100)
        : [],
    };
  } catch {
    return { lastSeenAt: null, readIds: [] };
  }
}

function saveReadState(userId: string, state: StoredReadState): void {
  try {
    localStorage.setItem(
      storageKeyFor(userId),
      JSON.stringify({
        lastSeenAt: state.lastSeenAt,
        readIds: state.readIds.slice(-100),
      })
    );
  } catch {
    // Ignore storage errors
  }
}

interface NotificationsContextValue {
  summary: NotificationSummaryResponse | null;
  scope: NotificationScope | null;
  scopeLabel: string;
  items: NotificationItem[];
  unreadCount: number;
  hasUrgentUnread: boolean;
  loading: boolean;
  lastSyncedAt: Date | null;
  isUnread: (item: NotificationItem) => boolean;
  markItemRead: (eventId: string) => void;
  markAllRead: () => void;
  refreshNow: () => Promise<void>;
}

const NotificationsContext = createContext<NotificationsContextValue | undefined>(undefined);
const POLL_INTERVAL_MS = 30000;

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [summary, setSummary] = useState<NotificationSummaryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);
  const [readState, setReadState] = useState<StoredReadState>({ lastSeenAt: null, readIds: [] });

  useEffect(() => {
    if (!user) {
      setSummary(null);
      setLastSyncedAt(null);
      setReadState({ lastSeenAt: null, readIds: [] });
      return;
    }
    setReadState(loadReadState(user.id));
  }, [user]);

  const fetchSummary = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const data = await api.getNotificationSummary(25);
      setSummary(data);
      setLastSyncedAt(new Date());
    } catch {
      // Non-blocking background sync
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    fetchSummary();

    const intervalId = window.setInterval(() => {
      if (!document.hidden) {
        fetchSummary();
      }
    }, POLL_INTERVAL_MS);

    const onFocusOrVisible = () => {
      if (!document.hidden) {
        fetchSummary();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [user, fetchSummary]);

  const readIdSet = useMemo(() => new Set(readState.readIds), [readState.readIds]);
  const lastSeenMs = useMemo(
    () => (readState.lastSeenAt ? new Date(readState.lastSeenAt).getTime() : 0),
    [readState.lastSeenAt]
  );

  const isUnread = useCallback(
    (item: NotificationItem): boolean => {
      if (readIdSet.has(item.event_id)) return false;
      const itemMs = new Date(item.created_at).getTime();
      if (Number.isNaN(itemMs)) return false;
      return itemMs > lastSeenMs;
    },
    [readIdSet, lastSeenMs]
  );

  const items = summary?.items ?? [];
  const unreadItems = useMemo(() => items.filter(isUnread), [items, isUnread]);
  const unreadCount = unreadItems.length;
  const hasUrgentUnread = useMemo(
    () => unreadItems.some((item) => item.severity === 'urgent' || item.severity === 'action'),
    [unreadItems]
  );

  const markItemRead = useCallback(
    (eventId: string) => {
      if (!user) return;
      setReadState((prev) => {
        if (prev.readIds.includes(eventId)) return prev;
        const next: StoredReadState = {
          lastSeenAt: prev.lastSeenAt,
          readIds: [...prev.readIds, eventId].slice(-100),
        };
        saveReadState(user.id, next);
        return next;
      });
    },
    [user]
  );

  const markAllRead = useCallback(() => {
    if (!user) return;
    const newestIso = items[0]?.created_at || new Date().toISOString();
    const seenIso =
      new Date(newestIso).getTime() > Date.now() ? newestIso : new Date().toISOString();
    const next: StoredReadState = {
      lastSeenAt: seenIso,
      readIds: items.map((i) => i.event_id).slice(0, 100),
    };
    setReadState(next);
    saveReadState(user.id, next);
  }, [user, items]);

  const fallbackScopeLabel =
    user?.role === 'SYSTEM_ADMIN'
      ? 'Statewide (All Corporations)'
      : user?.municipality_id
        ? `Corporation #${user.municipality_id}`
        : 'Assigned Corporation';

  const value = useMemo<NotificationsContextValue>(
    () => ({
      summary,
      scope: summary?.scope ?? null,
      scopeLabel: summary?.scope_label || fallbackScopeLabel,
      items,
      unreadCount,
      hasUrgentUnread,
      loading,
      lastSyncedAt,
      isUnread,
      markItemRead,
      markAllRead,
      refreshNow: fetchSummary,
    }),
    [
      summary,
      fallbackScopeLabel,
      items,
      unreadCount,
      hasUrgentUnread,
      loading,
      lastSyncedAt,
      isUnread,
      markItemRead,
      markAllRead,
      fetchSummary,
    ]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationsProvider');
  }
  return ctx;
}
