'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CurrencyCode } from '@/types';

export type ThemeMode = 'light' | 'dark' | 'system';
export type AccentColor = 'neutral' | 'teal' | 'indigo' | 'blue' | 'rose' | 'amber';

export interface AuthUser {
  id: string;
  name: string;
  username: string;
  email: string;
  avatar?: string;
  upiId?: string;
  preferredCurrency: CurrencyCode;
  role: 'user' | 'admin';
  preferences?: {
    theme: ThemeMode;
    accentColor?: AccentColor;
  };
}

interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: 'success' | 'error' | 'info';
}

interface AppContextValue {
  user: AuthUser | null;
  loadingUser: boolean;
  refreshUser: () => Promise<void>;
  logout: (allDevices?: boolean) => Promise<void>;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  accentColor: AccentColor;
  setAccentColor: (color: AccentColor) => void;
  toast: (title: string, variant?: 'success' | 'error' | 'info', description?: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProviders');
  return ctx;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            gcTime: 10 * 60_000,
            refetchOnWindowFocus: false,
            retry: 1,
          },
        },
      })
  );

  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [theme, setThemeState] = useState<ThemeMode>('system');
  const [accentColor, setAccentColorState] = useState<AccentColor>('teal');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const applyAccent = useCallback((color: AccentColor) => {
    document.documentElement.dataset.accent = color;
  }, []);

  const setAccentColor = useCallback(
    (color: AccentColor) => {
      setAccentColorState(color);
      localStorage.setItem('splitpro_accent', color);
      applyAccent(color);
    },
    [applyAccent]
  );

  const applyTheme = useCallback((mode: ThemeMode) => {
    const root = document.documentElement;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
    root.classList.toggle('dark', isDark);
  }, []);

  const setTheme = useCallback(
    (mode: ThemeMode) => {
      setThemeState(mode);
      localStorage.setItem('splitpro_theme', mode);
      applyTheme(mode);
    },
    [applyTheme]
  );

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch('/api/users/me');
      if (res.ok) {
        const json = await res.json();
        const u = json.data.user as AuthUser;
        setUser(u);
        if (u?.preferences?.accentColor) {
          setAccentColorState(u.preferences.accentColor);
          localStorage.setItem('splitpro_accent', u.preferences.accentColor);
          applyAccent(u.preferences.accentColor);
        }
        try {
          localStorage.setItem('splitpro_user', JSON.stringify(u));
        } catch {
          // Ignore storage quota errors
        }
      } else {
        setUser(null);
        try {
          localStorage.removeItem('splitpro_user');
        } catch {
          // Ignore
        }
      }
    } catch {
      // Keep cached user if offline; only clear if we had no user
    } finally {
      setLoadingUser(false);
    }
  }, []);

  const logout = useCallback(
    async (allDevices = false) => {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allDevices }),
      });
      setUser(null);
      try {
        localStorage.removeItem('splitpro_user');
      } catch {
        // Ignore
      }
      queryClient.clear();
      window.location.href = '/login';
    },
    [queryClient]
  );

  const toast = useCallback(
    (title: string, variant: 'success' | 'error' | 'info' = 'info', description?: string) => {
      const id = Math.random().toString(36).slice(2);
      setToasts((prev) => [...prev, { id, title, description, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    []
  );

  useEffect(() => {
    const saved = (localStorage.getItem('splitpro_theme') as ThemeMode) || 'system';
    setThemeState(saved);
    applyTheme(saved);
    const savedAccent = (localStorage.getItem('splitpro_accent') as AccentColor) || 'teal';
    setAccentColorState(savedAccent);
    applyAccent(savedAccent);
    try {
      const cachedUser = localStorage.getItem('splitpro_user');
      if (cachedUser) {
        setUser(JSON.parse(cachedUser) as AuthUser);
        setLoadingUser(false);
      }
    } catch {
      // Ignore invalid JSON
    }
    refreshUser();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, [applyTheme, refreshUser]);

  // Real-time sync: SSE on persistent Node/localhost; lightweight 20s poll on serverless production
  useEffect(() => {
    if (!user) return;
    let es: EventSource | null = null;
    let pollInterval: ReturnType<typeof setInterval> | null = null;

    const isLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

    const invalidateLive = (event: MessageEvent) => {
      let payload: { type?: string; groupId?: string; entityId?: string } = {};
      try {
        if (event.data) payload = JSON.parse(event.data);
      } catch {
        // Ignore malformed SSE payload
      }

      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['financial-summary'] });
      queryClient.invalidateQueries({ queryKey: ['user-activity'] });

      if (payload.groupId) {
        queryClient.invalidateQueries({ queryKey: ['groups'] });
        queryClient.invalidateQueries({ queryKey: ['group', payload.groupId] });
        queryClient.invalidateQueries({ queryKey: ['group-expenses', payload.groupId] });
        queryClient.invalidateQueries({ queryKey: ['group-balances', payload.groupId] });
        queryClient.invalidateQueries({ queryKey: ['group-outstanding', payload.groupId] });
        queryClient.invalidateQueries({ queryKey: ['group-settlements', payload.groupId] });
      }

      if (payload.entityId) {
        queryClient.invalidateQueries({ queryKey: ['expense-detail', payload.entityId] });
      }

      const t = payload.type ?? '';
      if (
        !payload.groupId ||
        t.startsWith('friend_') ||
        t.startsWith('direct_expense_') ||
        t === 'payment_reminder'
      ) {
        queryClient.invalidateQueries({ queryKey: ['friends'] });
        queryClient.invalidateQueries({ queryKey: ['friend-detail'] });
      }

      if (t === 'group_invitation' || t === 'invitation_accepted') {
        queryClient.invalidateQueries({ queryKey: ['pending-invitations'] });
        queryClient.invalidateQueries({ queryKey: ['groups'] });
      }
    };

    const connect = () => {
      if (document.visibilityState === 'hidden') return;
      if (isLocal) {
        if (!es) {
          es = new EventSource('/api/events');
          es.addEventListener('sync', invalidateLive as EventListener);
        }
      } else if (!pollInterval) {
        pollInterval = setInterval(() => {
          if (document.visibilityState === 'visible') {
            queryClient.invalidateQueries({ queryKey: ['notifications'] });
          }
        }, 20_000);
      }
    };

    const disconnect = () => {
      if (es) {
        es.removeEventListener('sync', invalidateLive as EventListener);
        es.close();
        es = null;
      }
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        connect();
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        queryClient.invalidateQueries({ queryKey: ['financial-summary'] });
      } else {
        disconnect();
      }
    };

    const timer = setTimeout(connect, 1500);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      disconnect();
    };
  }, [user, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppContext.Provider
        value={{
          user,
          loadingUser,
          refreshUser,
          logout,
          theme,
          setTheme,
          accentColor,
          setAccentColor,
          toast,
        }}
      >
        {children}
        {/* Toast container */}
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`pointer-events-auto rounded-xl border px-4 py-3 shadow-lg text-sm transition-all ${
                t.variant === 'error'
                  ? 'bg-red-50 dark:bg-red-950/90 border-red-200 dark:border-red-800 text-red-900 dark:text-red-100'
                  : t.variant === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                  : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
              }`}
            >
              <p className="font-semibold">{t.title}</p>
              {t.description && <p className="text-xs opacity-80 mt-0.5">{t.description}</p>}
            </div>
          ))}
        </div>
      </AppContext.Provider>
    </QueryClientProvider>
  );
}
