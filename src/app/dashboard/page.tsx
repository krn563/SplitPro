'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Layers,
  Plus,
  Receipt,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Select } from '@/components/ui/primitives';
import { apiFetch, formatCurrency, formatDate } from '@/lib/utils';
import { PendingInvitationsBanner } from '@/components/groups/PendingInvitationsBanner';
import type { CurrencyCode } from '@/types';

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
  });

  const { data: activityData } = useQuery({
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
      }>('/api/users/me/activity?limit=10'),
  });

  const cur = data?.currency ?? 'INR';
  const s = data?.summary;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header + Filter + Quick Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Financial Overview</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Real-time balances calculated from your verified ledger records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className="w-40"
            >
              <option value="today">Today</option>
              <option value="this_week">This Week</option>
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="this_year">This Year</option>
            </Select>
            <Link href="/groups">
              <Button size="md">
                <Plus className="w-4 h-4" /> New Group
              </Button>
            </Link>
            <Link href="/settlements">
              <Button variant="outline" size="md">
                <Layers className="w-4 h-4" /> Settle
              </Button>
            </Link>
          </div>
        </div>

        {/* Pending Group Invitations */}
        <PendingInvitationsBanner />

        {/* 8 Financial Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>You Owe</span>
              <ArrowUpRight className="w-4 h-4 text-red-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-red-600 dark:text-red-400">
              {isLoading ? '—' : formatCurrency(s?.totalYouOweMinor ?? 0, cur)}
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Owed to You</span>
              <ArrowDownLeft className="w-4 h-4 text-emerald-500" />
            </div>
            <p className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              {isLoading ? '—' : formatCurrency(s?.totalOwedToYouMinor ?? 0, cur)}
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Net Balance</span>
              <TrendingUp className="w-4 h-4 text-indigo-500" />
            </div>
            <p
              className={`mt-2 text-2xl font-bold ${
                (s?.netBalanceMinor ?? 0) >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {isLoading ? '—' : formatCurrency(s?.netBalanceMinor ?? 0, cur, true)}
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Group Expenses</span>
              <Receipt className="w-4 h-4 text-indigo-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">
              {isLoading ? '—' : formatCurrency(s?.totalGroupExpensesMinor ?? 0, cur)}
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Personal Spending</span>
              <Wallet className="w-4 h-4 text-violet-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">
              {isLoading ? '—' : formatCurrency(s?.personalSpendingMinor ?? 0, cur)}
            </p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Pending Settlements</span>
              <Clock className="w-4 h-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">{s?.pendingSettlementsCount ?? 0}</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Active Groups</span>
              <Users className="w-4 h-4 text-indigo-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">{s?.activeGroupsCount ?? 0}</p>
          </Card>

          <Card className="p-5">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Partially Settled</span>
              <Layers className="w-4 h-4 text-amber-500" />
            </div>
            <p className="mt-2 text-2xl font-bold">{s?.partiallySettledExpensesCount ?? 0}</p>
          </Card>
        </div>

        {/* Simplified Balances by Person */}
        {(friendsData?.friends ?? []).some((f) => f.myBalanceMinor !== 0) && (
          <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="text-base font-semibold">Who You Owe &amp; Who Owes You</h2>
                <p className="text-xs text-slate-500">
                  Combined across all shared groups and 1-on-1 expenses
                </p>
              </div>
              <Link href="/friends" className="text-xs text-indigo-600 hover:underline">
                View all friends
              </Link>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {friendsData?.friends
                .filter((f) => f.myBalanceMinor !== 0)
                .map((f) => (
                  <Link key={f.friendshipId} href={`/friends/${f.friendshipId}`}>
                    <div
                      className={`p-3.5 rounded-xl border flex items-center justify-between gap-2 transition hover:shadow-xs ${
                        f.myBalanceMinor < 0
                          ? 'bg-red-50/60 dark:bg-red-950/20 border-red-200 dark:border-red-900'
                          : 'bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-sm truncate">{f.friend.name}</p>
                        <p className="text-xs text-slate-500">
                          {f.myBalanceMinor < 0 ? 'You owe' : 'Owes you'}
                        </p>
                      </div>
                      <span
                        className={`font-bold text-sm shrink-0 ${
                          f.myBalanceMinor < 0 ? 'text-red-600' : 'text-emerald-600'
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

        {/* Groups Overview & Recent Activity */}
        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Your Groups</h2>
              <Link href="/groups" className="text-sm text-indigo-600 hover:underline">
                View all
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
              <div className="grid sm:grid-cols-2 gap-4">
                {data?.groups.map((g) => (
                  <Link key={g.id} href={`/groups/${g.id}`}>
                    <Card className="p-5 hover:border-indigo-300 dark:hover:border-indigo-700 transition h-full">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-semibold text-base">{g.name}</h3>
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
                        >
                          {g.userBalanceMinor === 0
                            ? 'Settled'
                            : formatCurrency(g.userBalanceMinor, g.defaultCurrency, true)}
                        </Badge>
                      </div>
                      <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                        <span>Total Spending</span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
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
            <Card className="p-4">
              {(activityData?.items ?? []).length === 0 ? (
                <p className="text-sm text-slate-500 py-8 text-center">No recent activity.</p>
              ) : (
                <div className="space-y-3">
                  {activityData?.items.map((act) => (
                    <div
                      key={act._id}
                      className="flex items-start gap-3 pb-3 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                    >
                      <div className="w-2 h-2 rounded-full bg-indigo-500 mt-2 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm text-slate-800 dark:text-slate-200">
                          <span className="font-medium">{act.actorId?.name ?? 'Member'}</span>{' '}
                          {act.summary}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {act.groupId?.name ? `${act.groupId.name} • ` : ''}
                          {formatDate(act.createdAt)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
