'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Clock,
  Layers,
  LayoutGrid,
  Menu,
  Plus,
  Receipt,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Modal, Select } from '@/components/ui/primitives';
import { apiFetch, formatCurrency, formatRelativeTime } from '@/lib/utils';
import { GroupIcon } from '@/components/ui/CategoryIcon';
import { ListSkeleton, Skeleton } from '@/components/ui/Skeleton';
import { PendingInvitationsBanner } from '@/components/groups/PendingInvitationsBanner';
import type { CurrencyCode } from '@/types';

type DashboardStyle = 'fluid' | 'bento' | 'minimal' | 'classic' | 'split';

interface BreakdownRow {
  expenseId: string;
  expenseTitle: string;
  groupId: string;
  groupName: string;
  isDirect: boolean;
  counterpartyId: string;
  counterpartyName: string;
  amountMinor: number;
  currency: CurrencyCode;
  preferredAmountMinor: number;
}

interface FinancialSummaryResponse {
  currency: CurrencyCode;
  summary: {
    totalYouOweMinor: number;
    totalOwedToYouMinor: number;
    netBalanceMinor: number;
    totalGroupExpensesMinor: number;
    personalSpendingMinor: number;
    pendingSettlementsCount: number;
    activeGroupsCount: number;
    partiallySettledExpensesCount: number;
  };
  youOweBreakdown: BreakdownRow[];
  owedToYouBreakdown: BreakdownRow[];
  groups: Array<{
    id: string;
    name: string;
    category: string;
    defaultCurrency: CurrencyCode;
    totalSpendingMinor: number;
    userBalanceMinor: number;
    memberCount: number;
  }>;
}

export default function DashboardPage() {
  const [range, setRange] = useState('this_month');
  const [dashStyle, setDashStyle] = useState<DashboardStyle>('fluid');
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [breakdownModal, setBreakdownModal] = useState<'you_owe' | 'owed_to_you' | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem('splitpro_dash_style') as DashboardStyle | null;
    if (
      saved === 'fluid' ||
      saved === 'bento' ||
      saved === 'minimal' ||
      saved === 'classic' ||
      saved === 'split'
    ) {
      setDashStyle(saved);
    }
  }, []);

  const selectStyle = (next: DashboardStyle) => {
    setDashStyle(next);
    localStorage.setItem('splitpro_dash_style', next);
  };

  const { data, isLoading } = useQuery({
    queryKey: ['financial-summary', range],
    queryFn: () =>
      apiFetch<FinancialSummaryResponse>(`/api/users/me/financial-summary?range=${range}`),
  });

  const { data: friendsData } = useQuery({
    queryKey: ['friends'],
    queryFn: () =>
      apiFetch<{
        friends: Array<{
          friendshipId: string;
          currency: CurrencyCode;
          myBalanceMinor: number;
          friend: { id: string; name: string; username: string };
        }>;
      }>('/api/friends'),
    enabled: dashStyle === 'split',
  });

  const { data: activityData, isLoading: loadingActivity } = useQuery({
    queryKey: ['user-activity'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          _id: string;
          summary: string;
          action: string;
          createdAt: string;
          actorId?: { name: string };
          groupId?: { name: string };
        }>;
      }>('/api/users/me/activity?limit=7'),
  });

  const cur = data?.currency ?? 'INR';
  const s = data?.summary;
  const activeBreakdownRows =
    breakdownModal === 'you_owe'
      ? data?.youOweBreakdown ?? []
      : data?.owedToYouBreakdown ?? [];

  const oweVal = s?.totalYouOweMinor ?? 0;
  const owedVal = s?.totalOwedToYouMinor ?? 0;
  const totalVolume = oweVal + owedVal;
  const owedPct = totalVolume > 0 ? Math.round((owedVal / totalVolume) * 100) : 50;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Dashboard</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Shared balances, personal spending, and recent activity.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => setStyleMenuOpen((o) => !o)}
                title="Choose dashboard view"
              >
                <Menu className="w-4 h-4 text-teal-600" />
                <span className="capitalize">{dashStyle}</span>
              </Button>
              {styleMenuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setStyleMenuOpen(false)}
                  />
                  <div className="absolute left-0 sm:left-auto sm:right-0 mt-2 w-44 rounded-2xl border border-stone-200 dark:border-white/[0.1] bg-white dark:bg-[#0c111d] shadow-2xl p-1.5 z-40">
                    <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Dashboard View
                    </p>
                    {(['fluid', 'bento', 'minimal', 'classic', 'split'] as DashboardStyle[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          selectStyle(st);
                          setStyleMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs capitalize font-medium transition cursor-pointer ${
                          dashStyle === st
                            ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <Select value={range} onChange={(e) => setRange(e.target.value)} className="flex-1 sm:flex-none sm:w-36">
              <option value="today">Today</option>
              <option value="this_week">This Week</option>
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="this_year">This Year</option>
            </Select>
            <Link href="/groups" className="flex-1 sm:flex-none">
              <Button size="md" className="w-full sm:w-auto">
                <Plus className="w-4 h-4" /> New Group
              </Button>
            </Link>
          </div>
        </div>

        <PendingInvitationsBanner />

        {/* STYLE 0: FLUID (Open, Non-Boxy Fintech Canvas) */}
        {dashStyle === 'fluid' && (
          <div className="space-y-8">
            {/* Open Gradient Balance Canvas */}
            <div className="relative overflow-hidden rounded-3xl bg-accent-hero text-white p-6 sm:p-8 shadow-xl border border-white/10">
              <div className="pointer-events-none absolute -top-20 -right-16 w-64 h-64 rounded-full bg-teal-400/15 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-24 -left-12 w-56 h-56 rounded-full bg-emerald-400/15 blur-3xl" />

              <div className="relative flex flex-col md:flex-row md:items-end justify-between gap-6">
                <div>
                  <p className="text-xs font-medium uppercase tracking-widest text-teal-200/80">
                    Net Balance
                  </p>
                  <p className="text-4xl sm:text-5xl font-extrabold tracking-tight mt-1 tabular-nums">
                    {isLoading ? (
                      <Skeleton className="h-11 w-40 bg-white/20" />
                    ) : (
                      formatCurrency(s?.netBalanceMinor ?? 0, cur, true)
                    )}
                  </p>
                  <p className="text-xs text-teal-100/75 mt-2">
                    {s?.activeGroupsCount ?? 0} active groups &bull;{' '}
                    {s?.pendingSettlementsCount ?? 0} pending settlements
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => setBreakdownModal('owed_to_you')}
                    className="px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-left transition cursor-pointer"
                  >
                    <p className="text-[11px] text-teal-100/80">Owed to You</p>
                    <p className="text-lg font-bold text-emerald-300 tabular-nums">
                      {isLoading ? (
                        <Skeleton className="h-6 w-20 mt-1 bg-white/20" />
                      ) : (
                        formatCurrency(owedVal, cur)
                      )}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBreakdownModal('you_owe')}
                    className="px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/10 text-left transition cursor-pointer"
                  >
                    <p className="text-[11px] text-teal-100/80">You Owe</p>
                    <p className="text-lg font-bold text-rose-300 tabular-nums">
                      {isLoading ? (
                        <Skeleton className="h-6 w-20 mt-1 bg-white/20" />
                      ) : (
                        formatCurrency(oweVal, cur)
                      )}
                    </p>
                  </button>
                </div>
              </div>

              {totalVolume > 0 && (
                <div className="relative mt-6 space-y-1.5">
                  <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden flex">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-500"
                      style={{ width: `${owedPct}%` }}
                    />
                    <div
                      className="h-full bg-rose-400 transition-all duration-500"
                      style={{ width: `${100 - owedPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-teal-100/75">
                    <span>Receivable {owedPct}%</span>
                    <span>Payable {100 - owedPct}%</span>
                  </div>
                </div>
              )}
            </div>

            {/* Borderless Fluid Stat Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-8 px-2 py-3 border-y border-slate-200/70 dark:border-slate-800/70">
              <div>
                <p className="text-xs text-slate-500">My Group Spend</p>
                <p className="text-lg sm:text-xl font-bold mt-0.5 tabular-nums">
                  {isLoading ? (
                    <Skeleton className="h-6 w-24 mt-1" />
                  ) : (
                    formatCurrency(s?.totalGroupExpensesMinor ?? 0, cur)
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Personal Spend</p>
                <p className="text-lg sm:text-xl font-bold mt-0.5 tabular-nums">
                  {isLoading ? (
                    <Skeleton className="h-6 w-24 mt-1" />
                  ) : (
                    formatCurrency(s?.personalSpendingMinor ?? 0, cur)
                  )}
                </p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="text-xs text-slate-500">Partial / Pending</p>
                <p className="text-lg sm:text-xl font-bold mt-0.5 tabular-nums">
                  {s?.partiallySettledExpensesCount ?? 0} / {s?.pendingSettlementsCount ?? 0}
                </p>
              </div>
            </div>

            {/* Open 2-Column Groups & Activity Timeline (No Boxes) */}
            <div className="grid lg:grid-cols-2 gap-8">
              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                    Your Groups
                  </h2>
                  <Link href="/groups" className="text-xs font-medium text-indigo-600 hover:underline">
                    View all
                  </Link>
                </div>
                {isLoading ? (
                  <ListSkeleton rows={3} />
                ) : (data?.groups ?? []).length === 0 ? (
                  <p className="text-sm text-slate-500 px-1 py-4">No active groups yet.</p>
                ) : (
                  <div className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                    {data?.groups.map((g) => (
                      <Link
                        key={g.id}
                        href={`/groups/${g.id}`}
                        className="flex items-center justify-between gap-3 py-3.5 px-2 rounded-xl hover:bg-white/70 dark:hover:bg-slate-900/60 transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <GroupIcon category={g.category} />
                          <div className="min-w-0">
                            <p className="font-semibold text-sm truncate">{g.name}</p>
                            <p className="text-xs text-slate-500">
                              {g.memberCount} members &bull;{' '}
                              {formatCurrency(g.totalSpendingMinor, g.defaultCurrency)}
                            </p>
                          </div>
                        </div>
                        <span
                          className={`text-sm font-bold shrink-0 ${
                            g.userBalanceMinor > 0
                              ? 'text-emerald-600'
                              : g.userBalanceMinor < 0
                              ? 'text-rose-600'
                              : 'text-slate-400'
                          }`}
                        >
                          {g.userBalanceMinor === 0
                            ? 'Settled'
                            : formatCurrency(g.userBalanceMinor, g.defaultCurrency, true)}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                    Recent Activity
                  </h2>
                </div>
                {loadingActivity ? (
                  <ListSkeleton rows={3} />
                ) : (activityData?.items ?? []).length === 0 ? (
                  <p className="text-sm text-slate-500 px-1 py-4">No recent activity yet.</p>
                ) : (
                  <div className="relative pl-5 space-y-5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200 dark:before:bg-slate-800">
                    {activityData?.items.map((act) => (
                      <div key={act._id} className="relative">
                        <span className="absolute -left-[18px] top-1.5 w-2.5 h-2.5 rounded-full bg-indigo-500 ring-4 ring-slate-50 dark:ring-slate-950" />
                        <p className="text-sm text-slate-800 dark:text-slate-200 leading-snug">
                          {act.summary}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {formatRelativeTime(act.createdAt)}
                          {act.groupId?.name ? ` • ${act.groupId.name}` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STYLE 1: BENTO (Boxy Architectural Grid) */}
        {dashStyle === 'bento' && (
          <div className="grid lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 relative overflow-hidden rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 text-white p-6 border border-slate-800 shadow-sm flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-indigo-200">
                  Net Balance
                </span>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-white/10 text-indigo-100">
                  {s?.activeGroupsCount ?? 0} Active Groups
                </span>
              </div>

              <div className="my-5">
                <p className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums">
                  {isLoading ? '—' : formatCurrency(s?.netBalanceMinor ?? 0, cur, true)}
                </p>
                <div className="mt-4 space-y-1.5">
                  <div className="h-2 w-full rounded-sm bg-white/10 overflow-hidden flex">
                    <div
                      className="h-full bg-emerald-400 transition-all duration-500"
                      style={{ width: `${owedPct}%` }}
                    />
                    <div
                      className="h-full bg-rose-400 transition-all duration-500"
                      style={{ width: `${100 - owedPct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-indigo-200/80">
                    <span>Receivable ({owedPct}%)</span>
                    <span>Payable ({100 - owedPct}%)</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-white/10 text-xs">
                <div>
                  <p className="text-indigo-200/70">Group Spend</p>
                  <p className="font-semibold text-sm mt-0.5 tabular-nums">
                    {isLoading ? '—' : formatCurrency(s?.totalGroupExpensesMinor ?? 0, cur)}
                  </p>
                </div>
                <div>
                  <p className="text-indigo-200/70">Personal</p>
                  <p className="font-semibold text-sm mt-0.5 tabular-nums">
                    {isLoading ? '—' : formatCurrency(s?.personalSpendingMinor ?? 0, cur)}
                  </p>
                </div>
                <div>
                  <p className="text-indigo-200/70">Pending / Partial</p>
                  <p className="font-semibold text-sm mt-0.5 tabular-nums">
                    {s?.pendingSettlementsCount ?? 0} / {s?.partiallySettledExpensesCount ?? 0}
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 grid sm:grid-cols-2 lg:grid-cols-1 gap-4">
              <button
                type="button"
                onClick={() => setBreakdownModal('owed_to_you')}
                className="text-left cursor-pointer group"
              >
                <Card className="p-5 h-full rounded-xl border-l-4 border-l-emerald-500 hover:border-emerald-400 transition flex items-center justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-600">
                      <ArrowDownLeft className="w-3.5 h-3.5" /> Owed to You
                    </div>
                    <p className="text-3xl font-bold text-emerald-600 mt-1.5 tabular-nums">
                      {isLoading ? '—' : formatCurrency(owedVal, cur)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {data?.owedToYouBreakdown.length ?? 0} unpaid receivable(s) &bull; Click for
                      details
                    </p>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-emerald-600 transition" />
                </Card>
              </button>

              <button
                type="button"
                onClick={() => setBreakdownModal('you_owe')}
                className="text-left cursor-pointer group"
              >
                <Card className="p-5 h-full rounded-xl border-l-4 border-l-rose-500 hover:border-rose-400 transition flex items-center justify-between gap-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-rose-600">
                      <ArrowUpRight className="w-3.5 h-3.5" /> You Owe
                    </div>
                    <p className="text-3xl font-bold text-rose-600 mt-1.5 tabular-nums">
                      {isLoading ? '—' : formatCurrency(oweVal, cur)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      {data?.youOweBreakdown.length ?? 0} unpaid share(s) &bull; Click for details
                    </p>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-rose-600 transition" />
                </Card>
              </button>
            </div>
          </div>
        )}

        {/* STYLE 2: MINIMAL (Swiss Boxy Ledger) */}
        {dashStyle === 'minimal' && (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-3 gap-4">
              <Card className="p-5 rounded-xl border-t-4 border-t-indigo-600">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Net Balance
                </p>
                <p
                  className={`text-3xl font-bold mt-2 tabular-nums ${
                    (s?.netBalanceMinor ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {isLoading ? '—' : formatCurrency(s?.netBalanceMinor ?? 0, cur, true)}
                </p>
              </Card>

              <button
                type="button"
                onClick={() => setBreakdownModal('owed_to_you')}
                className="text-left cursor-pointer"
              >
                <Card className="p-5 h-full rounded-xl border-t-4 border-t-emerald-500 hover:border-emerald-400 transition">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Owed to You
                    </p>
                    <ChevronRight className="w-4 h-4 text-emerald-600" />
                  </div>
                  <p className="text-3xl font-bold text-emerald-600 mt-2 tabular-nums">
                    {isLoading ? '—' : formatCurrency(owedVal, cur)}
                  </p>
                </Card>
              </button>

              <button
                type="button"
                onClick={() => setBreakdownModal('you_owe')}
                className="text-left cursor-pointer"
              >
                <Card className="p-5 h-full rounded-xl border-t-4 border-t-rose-500 hover:border-rose-400 transition">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      You Owe
                    </p>
                    <ChevronRight className="w-4 h-4 text-rose-600" />
                  </div>
                  <p className="text-3xl font-bold text-rose-600 mt-2 tabular-nums">
                    {isLoading ? '—' : formatCurrency(oweVal, cur)}
                  </p>
                </Card>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Card className="p-3.5 rounded-xl flex items-center justify-between text-xs">
                <span className="text-slate-500">Group Spend</span>
                <strong className="tabular-nums">
                  {formatCurrency(s?.totalGroupExpensesMinor ?? 0, cur)}
                </strong>
              </Card>
              <Card className="p-3.5 rounded-xl flex items-center justify-between text-xs">
                <span className="text-slate-500">Personal Spend</span>
                <strong className="tabular-nums">
                  {formatCurrency(s?.personalSpendingMinor ?? 0, cur)}
                </strong>
              </Card>
              <Card className="p-3.5 rounded-xl flex items-center justify-between text-xs">
                <span className="text-slate-500">Active Groups</span>
                <strong className="tabular-nums">{s?.activeGroupsCount ?? 0}</strong>
              </Card>
              <Card className="p-3.5 rounded-xl flex items-center justify-between text-xs">
                <span className="text-slate-500">Pending / Partial</span>
                <strong className="tabular-nums">
                  {s?.pendingSettlementsCount ?? 0} / {s?.partiallySettledExpensesCount ?? 0}
                </strong>
              </Card>
            </div>
          </div>
        )}

        {/* STYLE 3: CLASSIC (Boxy 8-Card KPI Grid) */}
        {dashStyle === 'classic' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => setBreakdownModal('you_owe')}
              className="text-left cursor-pointer"
            >
              <Card className="p-5 h-full rounded-xl hover:border-rose-400 transition">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>You Owe (Click for details)</span>
                  <ArrowUpRight className="w-4 h-4 text-rose-500" />
                </div>
                <p className="mt-2 text-2xl font-bold text-rose-600 tabular-nums">
                  {isLoading ? '—' : formatCurrency(oweVal, cur)}
                </p>
              </Card>
            </button>

            <button
              type="button"
              onClick={() => setBreakdownModal('owed_to_you')}
              className="text-left cursor-pointer"
            >
              <Card className="p-5 h-full rounded-xl hover:border-emerald-400 transition">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Owed to You (Click for details)</span>
                  <ArrowDownLeft className="w-4 h-4 text-emerald-500" />
                </div>
                <p className="mt-2 text-2xl font-bold text-emerald-600 tabular-nums">
                  {isLoading ? '—' : formatCurrency(owedVal, cur)}
                </p>
              </Card>
            </button>

            <Card className="p-5 rounded-xl">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Net Balance</span>
                <TrendingUp className="w-4 h-4 text-indigo-500" />
              </div>
              <p
                className={`mt-2 text-2xl font-bold tabular-nums ${
                  (s?.netBalanceMinor ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                {isLoading ? '—' : formatCurrency(s?.netBalanceMinor ?? 0, cur, true)}
              </p>
            </Card>

            <Card className="p-5 rounded-xl">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Group Expenses</span>
                <Receipt className="w-4 h-4 text-indigo-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {isLoading ? '—' : formatCurrency(s?.totalGroupExpensesMinor ?? 0, cur)}
              </p>
            </Card>

            <Card className="p-5 rounded-xl">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Personal Spending</span>
                <Wallet className="w-4 h-4 text-violet-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {isLoading ? '—' : formatCurrency(s?.personalSpendingMinor ?? 0, cur)}
              </p>
            </Card>

            <Card className="p-5 rounded-xl">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Pending Settlements</span>
                <Clock className="w-4 h-4 text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {s?.pendingSettlementsCount ?? 0}
              </p>
            </Card>

            <Card className="p-5 rounded-xl">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Active Groups</span>
                <Users className="w-4 h-4 text-indigo-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">{s?.activeGroupsCount ?? 0}</p>
            </Card>

            <Card className="p-5 rounded-xl">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Partially Settled</span>
                <Layers className="w-4 h-4 text-amber-500" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums">
                {s?.partiallySettledExpensesCount ?? 0}
              </p>
            </Card>
          </div>
        )}

        {/* STYLE 4: SPLIT (2-Column Boxy Financial Statement) */}
        {dashStyle === 'split' && (
          <div className="grid lg:grid-cols-2 gap-4">
            <Card className="p-5 rounded-xl space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Balance Sheet
                </span>
                <span
                  className={`text-lg font-bold tabular-nums ${
                    (s?.netBalanceMinor ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  Net: {isLoading ? '—' : formatCurrency(s?.netBalanceMinor ?? 0, cur, true)}
                </span>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setBreakdownModal('owed_to_you')}
                  className="w-full p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 flex items-center justify-between hover:border-emerald-400 transition cursor-pointer"
                >
                  <span className="text-sm font-medium flex items-center gap-2">
                    <ArrowDownLeft className="w-4 h-4 text-emerald-600" /> Owed to You
                  </span>
                  <span className="font-bold text-emerald-600 tabular-nums">
                    {isLoading ? '—' : formatCurrency(owedVal, cur)} &rarr;
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setBreakdownModal('you_owe')}
                  className="w-full p-3.5 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20 flex items-center justify-between hover:border-rose-400 transition cursor-pointer"
                >
                  <span className="text-sm font-medium flex items-center gap-2">
                    <ArrowUpRight className="w-4 h-4 text-rose-600" /> You Owe
                  </span>
                  <span className="font-bold text-rose-600 tabular-nums">
                    {isLoading ? '—' : formatCurrency(oweVal, cur)} &rarr;
                  </span>
                </button>
              </div>
            </Card>

            <Card className="p-5 rounded-xl flex flex-col justify-between space-y-4">
              <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Spending &amp; Activity Summary
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs text-slate-500">Group Spend</p>
                  <p className="font-bold mt-0.5 tabular-nums">
                    {isLoading ? '—' : formatCurrency(s?.totalGroupExpensesMinor ?? 0, cur)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs text-slate-500">Personal Spend</p>
                  <p className="font-bold mt-0.5 tabular-nums">
                    {isLoading ? '—' : formatCurrency(s?.personalSpendingMinor ?? 0, cur)}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs text-slate-500">Active Groups</p>
                  <p className="font-bold mt-0.5 tabular-nums">{s?.activeGroupsCount ?? 0}</p>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                  <p className="text-xs text-slate-500">Pending / Partial</p>
                  <p className="font-bold mt-0.5 tabular-nums">
                    {s?.pendingSettlementsCount ?? 0} / {s?.partiallySettledExpensesCount ?? 0}
                  </p>
                </div>
              </div>
            </Card>
          </div>
        )}

        {/* People Balances */}
        {(friendsData?.friends ?? []).some((f) => f.myBalanceMinor !== 0) && (
          <Card className="p-5 rounded-xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-base font-semibold">People Balances</h2>
                <p className="text-xs text-slate-500">
                  Net per person across all active groups &amp; 1-on-1 expenses
                </p>
              </div>
              <Link href="/friends" className="text-xs font-medium text-indigo-600 hover:underline">
                Manage friends &rarr;
              </Link>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {friendsData?.friends
                .filter((f) => f.myBalanceMinor !== 0)
                .map((f) => (
                  <Link key={f.friendshipId} href={`/friends/${f.friendshipId}`}>
                    <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 hover:border-indigo-400 transition flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold text-white shrink-0 ${
                            f.myBalanceMinor < 0 ? 'bg-rose-600' : 'bg-emerald-600'
                          }`}
                        >
                          {f.friend.name.slice(0, 1).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-sm truncate">{f.friend.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {f.myBalanceMinor < 0 ? 'You owe' : 'Owes you'}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`font-bold text-sm tabular-nums shrink-0 ${
                          f.myBalanceMinor < 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {formatCurrency(Math.abs(f.myBalanceMinor), f.currency)}
                      </span>
                    </div>
                  </Link>
                ))}
            </div>
          </Card>
        )}

        {/* Groups & Activity (for non-fluid styles; fluid renders its own open layout above) */}
        {dashStyle !== 'fluid' && (
          <div className="grid lg:grid-cols-2 gap-6 items-start">
            <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Your Groups</h2>
              <Link href="/groups" className="text-sm font-medium text-indigo-600 hover:underline">
                View all &rarr;
              </Link>
            </div>
            {(data?.groups ?? []).length === 0 ? (
              <EmptyState
                icon={<Users className="w-6 h-6" />}
                title="No groups yet"
                description="Create a group for trips, roommates, or shared bills to start splitting."
                action={
                  <Link href="/groups">
                    <Button>Create Your First Group</Button>
                  </Link>
                }
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-3">
                {data?.groups.map((g) => (
                  <Link key={g.id} href={`/groups/${g.id}`}>
                    <Card className="p-4 rounded-2xl hover:border-teal-400 transition h-full flex flex-col justify-between">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-base truncate">{g.name}</h3>
                          <p className="text-xs text-slate-500 capitalize mt-0.5">
                            {g.category} &bull; {g.memberCount} members
                          </p>
                        </div>
                        <Badge
                          variant={
                            g.userBalanceMinor > 0
                              ? 'success'
                              : g.userBalanceMinor < 0
                              ? 'danger'
                              : 'neutral'
                          }
                          className="shrink-0"
                        >
                          {g.userBalanceMinor === 0
                            ? 'Settled'
                            : formatCurrency(g.userBalanceMinor, g.defaultCurrency, true)}
                        </Badge>
                      </div>
                      <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                        <span>Total Spending</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatCurrency(g.totalSpendingMinor, g.defaultCurrency)}
                        </span>
                      </div>
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Recent Activity</h2>
            <Card className="p-5 rounded-xl">
              {(activityData?.items ?? []).length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">No recent activity.</p>
              ) : (
                <div className="space-y-3">
                  {activityData?.items.map((act) => (
                    <div
                      key={act._id}
                      className="flex items-start gap-3 pb-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                    >
                      <div className="w-2 h-2 rounded-sm bg-indigo-500 mt-2 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm text-slate-800 dark:text-slate-200 leading-snug">
                          <span className="font-medium">{act.actorId?.name ?? 'Member'}</span>{' '}
                          {act.summary}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          {act.groupId?.name ? `${act.groupId.name} • ` : ''}
                          {formatRelativeTime(act.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
          </div>
        )}
      </div>

      {/* You Owe / Owed to You Breakdown Modal */}
      <Modal
        open={Boolean(breakdownModal)}
        onClose={() => setBreakdownModal(null)}
        title={breakdownModal === 'you_owe' ? 'You Owe — Breakdown' : 'Owed to You — Breakdown'}
        maxWidth="max-w-lg"
      >
        <div className="space-y-3">
          {activeBreakdownRows.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              {breakdownModal === 'you_owe'
                ? 'You do not owe anyone right now!'
                : 'No one currently owes you.'}
            </p>
          ) : (
            activeBreakdownRows.map((row, i) => (
              <Link
                key={`${row.expenseId}-${row.counterpartyId}-${i}`}
                href={`/expenses/${row.expenseId}`}
                onClick={() => setBreakdownModal(null)}
                className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 transition text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate">{row.expenseTitle}</p>
                  <p className="text-xs text-slate-500">
                    {breakdownModal === 'you_owe' ? 'You owe ' : ''}
                    <strong>{row.counterpartyName}</strong>
                    {breakdownModal === 'owed_to_you' ? ' owes you' : ''} &bull;{' '}
                    {row.isDirect ? '1-on-1' : row.groupName}
                  </p>
                </div>
                <span
                  className={`font-bold shrink-0 tabular-nums ${
                    breakdownModal === 'you_owe' ? 'text-rose-600' : 'text-emerald-600'
                  }`}
                >
                  {formatCurrency(row.amountMinor, row.currency)}
                </span>
              </Link>
            ))
          )}
        </div>
      </Modal>
    </AppShell>
  );
}
