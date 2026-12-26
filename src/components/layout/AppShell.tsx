'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  LayoutDashboard,
  Users,
  UserCheck,
  Receipt,
  ArrowLeftRight,
  Wallet,
  BarChart3,
  Settings,
  Shield,
  Bell,
  Sun,
  Moon,
  Monitor,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Repeat,
  Target,
} from 'lucide-react';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, cn } from '@/lib/utils';

const CORE_NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/friends', label: 'Friends', icon: UserCheck },
  { href: '/groups', label: 'Groups', icon: Users },
  { href: '/expenses', label: 'Expenses', icon: Receipt },
  { href: '/settlements', label: 'Settlements', icon: ArrowLeftRight },
];

const SECONDARY_NAV_ITEMS = [
  { href: '/personal', label: 'Personal', icon: Wallet },
  { href: '/budgets', label: 'Budgets', icon: Target },
  { href: '/recurring', label: 'Recurring', icon: Repeat },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/settings', label: 'Settings', icon: Settings },
];

const NAV_ITEMS = [...CORE_NAV_ITEMS, ...SECONDARY_NAV_ITEMS];

interface NotificationItem {
  _id: string;
  type: string;
  title: string;
  message: string;
  entityType?: string;
  entityId?: string;
  groupId?: string;
  readAt?: string;
  createdAt: string;
}

function getNotificationHref(n: NotificationItem): string {
  switch (n.type) {
    case 'group_invitation':
      return '/groups';
    case 'friend_request':
    case 'direct_expense_request':
      return '/friends';
    case 'friend_accepted':
    case 'direct_expense_accepted':
      return n.entityId ? `/friends/${n.entityId}` : '/friends';
    case 'expense_created':
    case 'expense_edited':
    case 'comment_mention':
      if (n.entityType === 'expense' && n.entityId) return `/expenses/${n.entityId}`;
      return n.groupId ? `/groups/${n.groupId}` : '/expenses';
    case 'partial_payment':
    case 'combined_settlement':
    case 'payment_confirmed':
    case 'payment_disputed':
    case 'settlement_suggested':
    case 'expense_settled':
      return n.groupId ? `/groups/${n.groupId}?tab=settlements` : '/settlements';
    case 'member_added':
    case 'invitation_accepted':
    case 'expense_deleted':
      return n.groupId ? `/groups/${n.groupId}` : '/groups';
    case 'budget_exceeded':
      return '/budgets';
    case 'recurring_reminder':
      return '/recurring';
    case 'payment_reminder':
      if (n.entityType === 'friendship' && n.entityId) return `/friends/${n.entityId}`;
      if (n.entityType === 'expense' && n.entityId) return `/expenses/${n.entityId}`;
      return n.groupId ? `/groups/${n.groupId}` : '/friends';
    default:
      return '/dashboard';
  }
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loadingUser, logout, theme, setTheme } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const qc = useQueryClient();

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      apiFetch<{
        notifications: NotificationItem[];
        unreadCount: number;
      }>('/api/notifications'),
    enabled: Boolean(user),
    refetchInterval: 30_000,
  });

  const markRead = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  const handleNotificationClick = (n: NotificationItem) => {
    if (!n.readAt) {
      markRead.mutate(n._id);
    }
    setNotifOpen(false);
    router.push(getNotificationHref(n));
  };

  const markAllRead = useMutation({
    mutationFn: () => apiFetch('/api/notifications/read-all', { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });

  if (loadingUser) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="h-8 w-8 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <h2 className="text-xl font-semibold mb-2">Session required</h2>
        <p className="text-sm text-slate-500 mb-4">Please sign in to access SplitPro.</p>
        <Link
          href="/login"
          className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-medium"
        >
          Go to Login
        </Link>
      </div>
    );
  }

  const navList =
    user.role === 'admin'
      ? [...NAV_ITEMS, { href: '/admin', label: 'Admin', icon: Shield }]
      : NAV_ITEMS;

  return (
    <div className="min-h-screen flex bg-transparent">
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:flex flex-col border-r border-stone-200/80 dark:border-white/[0.07] bg-white/85 dark:bg-[#0a0f1a]/90 backdrop-blur-xl transition-all duration-200 sticky top-0 h-screen',
          collapsed ? 'w-[74px]' : 'w-64'
        )}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-stone-200/80 dark:border-white/[0.07]">
          {!collapsed && (
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white font-bold text-sm shadow-sm shadow-teal-500/25">
                S
              </div>
              <span className="font-bold text-lg tracking-tight text-slate-900 dark:text-white">
                SplitPro
              </span>
            </Link>
          )}
          <button
            onClick={() => setCollapsed(!collapsed)}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 cursor-pointer"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navList.map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            const Icon = item.icon;
            return (
              <React.Fragment key={item.href}>
                {item.href === '/personal' && (
                  <div className="my-2 border-t border-slate-200 dark:border-slate-800" />
                )}
                <Link
                  href={item.href}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                    active
                      ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-md shadow-teal-500/20'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
                  )}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span>{item.label}</span>}
                </Link>
              </React.Fragment>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-200 dark:border-slate-800">
          <button
            onClick={() => logout(false)}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Log out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-white/95 dark:bg-[#0a0f1a]/95 backdrop-blur-xl border-r border-stone-200/80 dark:border-white/[0.08] shadow-2xl h-full flex flex-col p-4 z-10">
            <div className="flex items-center justify-between pb-4 border-b border-stone-200/80 dark:border-white/[0.08]">
              <Link
                href="/dashboard"
                onClick={() => setMobileOpen(false)}
                className="flex items-center gap-2.5"
              >
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white font-bold text-sm shadow-sm shadow-teal-500/25">
                  S
                </div>
                <span className="font-bold text-lg tracking-tight text-slate-900 dark:text-white">
                  SplitPro
                </span>
              </Link>
              <button
                onClick={() => setMobileOpen(false)}
                className="p-1.5 rounded-xl hover:bg-stone-100 dark:hover:bg-white/[0.08] text-slate-500 cursor-pointer"
                aria-label="Close menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* User Profile Card (non-clickable to avoid duplicating Settings link) */}
            <div className="mt-3 mb-4 p-2.5 rounded-2xl bg-stone-100/80 dark:bg-white/[0.04] border border-stone-200/70 dark:border-white/[0.06] flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white font-bold text-sm flex items-center justify-center shrink-0">
                {user.name.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {user.name}
                </p>
                <p className="text-[11px] text-slate-500 truncate">@{user.username}</p>
              </div>
            </div>

            <nav className="flex-1 space-y-1 overflow-y-auto pr-1">
              {navList.map((item) => {
                const active = pathname === item.href || pathname.startsWith(item.href + '/');
                const Icon = item.icon;
                return (
                  <React.Fragment key={item.href}>
                    {item.href === '/personal' && (
                      <div className="my-2.5 border-t border-stone-200/80 dark:border-white/[0.08]" />
                    )}
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={cn(
                        'flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all',
                        active
                          ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-md shadow-teal-500/20'
                          : 'text-slate-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
                      )}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </Link>
                  </React.Fragment>
                );
              })}
            </nav>

            <div className="pt-3 mt-2 border-t border-stone-200/80 dark:border-white/[0.08]">
              <button
                onClick={() => logout(false)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Log out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 border-b border-stone-200/80 dark:border-white/[0.07] bg-white/80 dark:bg-[#0a0f1a]/80 backdrop-blur-xl sticky top-0 z-30 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-stone-200/80 dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.04] hover:bg-stone-100 dark:hover:bg-white/[0.08] text-slate-700 dark:text-slate-200 transition cursor-pointer"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link href="/dashboard" className="lg:hidden flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white font-bold text-xs shadow-sm">
                S
              </div>
              <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white">
                SplitPro
              </span>
            </Link>
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400 hidden sm:inline">
              Welcome back, <strong className="text-slate-900 dark:text-white">{user.name}</strong>
            </span>
          </div>

          <div className="flex items-center gap-2 relative">
            {/* Theme toggle */}
            <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-800 p-0.5 bg-slate-50 dark:bg-slate-950">
              {(
                [
                  { mode: 'light', icon: Sun },
                  { mode: 'dark', icon: Moon },
                  { mode: 'system', icon: Monitor },
                ] as const
              ).map(({ mode, icon: Icon }) => (
                <button
                  key={mode}
                  onClick={() => setTheme(mode)}
                  className={cn(
                    'p-1.5 rounded-lg transition cursor-pointer',
                    theme === mode
                      ? 'bg-white dark:bg-slate-800 text-indigo-600 shadow-xs'
                      : 'text-slate-400 hover:text-slate-600'
                  )}
                  title={`Theme: ${mode}`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              ))}
            </div>

            {/* Notifications */}
            <button
              onClick={() => setNotifOpen(!notifOpen)}
              className="relative p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5" />
              {(notifData?.unreadCount ?? 0) > 0 && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-teal-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {notifData?.unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-12 w-[calc(100vw-2rem)] sm:w-80 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-4 z-50">
                <div className="flex items-center justify-between mb-3">
                  <span className="font-semibold text-sm">Notifications</span>
                  <button
                    onClick={() => markAllRead.mutate()}
                    className="text-xs text-indigo-600 hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {(notifData?.notifications ?? []).length === 0 ? (
                    <p className="text-xs text-slate-500 py-4 text-center">No notifications yet.</p>
                  ) : (
                    notifData?.notifications.slice(0, 10).map((n) => (
                      <button
                        key={n._id}
                        type="button"
                        onClick={() => handleNotificationClick(n)}
                        className={cn(
                          'w-full text-left p-2.5 rounded-xl text-xs border transition hover:border-indigo-400 cursor-pointer',
                          n.readAt
                            ? 'border-transparent bg-slate-50 dark:bg-slate-800/40'
                            : 'border-indigo-200 dark:border-indigo-900 bg-indigo-50/50 dark:bg-indigo-950/30'
                        )}
                      >
                        <p className="font-semibold text-slate-900 dark:text-white">{n.title}</p>
                        <p className="text-slate-600 dark:text-slate-400 mt-0.5">{n.message}</p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            <Link
              href="/settings"
              className="w-9 h-9 rounded-xl bg-gradient-to-br from-teal-500 to-emerald-600 text-white font-semibold text-sm flex items-center justify-center shadow-sm shadow-teal-500/20"
              title={user.name}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto overflow-x-hidden">
          {children}
        </main>

        {/* Floating Mobile Bottom Dock */}
        <nav className="lg:hidden fixed bottom-2.5 inset-x-3 rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl border border-slate-200/80 dark:border-slate-700/80 shadow-xl flex items-center justify-around h-14 z-30 px-1">
          {[
            { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
            { href: '/friends', label: 'Friends', icon: UserCheck },
            { href: '/groups', label: 'Groups', icon: Users },
            { href: '/expenses', label: 'Expenses', icon: Receipt },
            { href: '/analytics', label: 'Charts', icon: BarChart3 },
          ].map((item) => {
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex flex-col items-center justify-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-medium transition-all',
                  active
                    ? 'text-teal-600 dark:text-teal-400 bg-teal-50/80 dark:bg-teal-500/15'
                    : 'text-slate-500'
                )}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
