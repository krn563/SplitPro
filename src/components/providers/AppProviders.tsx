'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CurrencyCode } from '@/types';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface AuthUser {
  id: string;
  name: string;
  username: string;
  email: string;
  avatar?: string;
  preferredCurrency: CurrencyCode;
  role: 'user' | 'admin';
  preferences?: {
    theme: ThemeMode;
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
            staleTime: 20_000,
            retry: 1,
          },
        },
      })
  );

  const [user, setUser] = useState<AuthUser | null>(null);
  const [loadingUser, setLoadingUser] = useState(true);
  const [theme, setThemeState] = useState<ThemeMode>('system');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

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
        setUser(json.data.user);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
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
    refreshUser();
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, [applyTheme, refreshUser]);

  return (
    <QueryClientProvider client={queryClient}>
      <AppContext.Provider
        value={{ user, loadingUser, refreshUser, logout, theme, setTheme, toast }}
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
