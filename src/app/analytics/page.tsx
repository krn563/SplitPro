'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Download, Sparkles } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, Select } from '@/components/ui/primitives';
import { Skeleton } from '@/components/ui/Skeleton';
import { apiFetch, formatCurrency } from '@/lib/utils';
import { toMajorUnits } from '@/lib/currency';
import type { CurrencyCode } from '@/types';

const COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

interface AnalyticsResponse {
  currency: CurrencyCode;
  availableGroups: Array<{ id: string; name: string }>;
  metrics: {
    totalExpensesCount: number;
    myTotalSpendingMinor: number;
    myGroupShareMinor: number;
    myPaidInGroupsMinor: number;
    totalGroupBillMinor: number;
    personalExpenseMinor: number;
    personalIncomeMinor: number;
    netPersonalCashflowMinor: number;
    averageExpenseMinor: number;
    largestExpenseMinor: number;
    partiallySettledCount: number;
    fullySettledCount: number;
    unpaidCount: number;
    topCategory: string | null;
    topGroup: string | null;
  };
  spendingByCategory: Array<{ category: string; amountMinor: number }>;
  spendingByMonth: Array<{
    month: string;
    groupShareMinor: number;
    personalMinor: number;
    incomeMinor: number;
  }>;
  groupBreakdown: Array<{
    groupId: string;
    name: string;
    isDirect: boolean;
    totalGroupSpendMinor: number;
    myShareMinor: number;
    myPaidMinor: number;
    expenseCount: number;
    sharePercentage: number;
  }>;
}

export default function AnalyticsPage() {
  const [scope, setScope] = useState<'all' | 'personal' | 'groups'>('all');
  const [groupId, setGroupId] = useState('');
  const [range, setRange] = useState('all_time');

  const { data, isLoading } = useQuery({
    queryKey: ['analytics-overview', scope, groupId, range],
    queryFn: () => {
      const params = new URLSearchParams({ scope, range });
      if (groupId && scope === 'groups') params.set('groupId', groupId);
      return apiFetch<AnalyticsResponse>(`/api/analytics/overview?${params.toString()}`);
    },
  });

  const cur = data?.currency ?? 'INR';
  const m = data?.metrics;

  const myTotal = m?.myTotalSpendingMinor ?? 0;
  const myGroupShare = m?.myGroupShareMinor ?? 0;
  const myPersonal = m?.personalExpenseMinor ?? 0;
  const groupPct = myTotal > 0 ? Math.round((myGroupShare / myTotal) * 100) : 0;
  const personalPct = myTotal > 0 ? 100 - groupPct : 0;

  const income = m?.personalIncomeMinor ?? 0;
  const savingsRate = income > 0 ? Math.round(((income - myPersonal) / income) * 100) : null;

  const categoryChartData = (data?.spendingByCategory ?? []).map((c) => ({
    name: c.category,
    value: toMajorUnits(c.amountMinor, cur),
  }));

  const monthChartData = (data?.spendingByMonth ?? []).map((item) => ({
    month: item.month,
    ...(scope !== 'personal' ? { 'My Group Share': toMajorUnits(item.groupShareMinor, cur) } : {}),
    ...(scope !== 'groups' ? { Personal: toMajorUnits(item.personalMinor, cur) } : {}),
    ...(scope === 'personal' ? { Income: toMajorUnits(item.incomeMinor, cur) } : {}),
  }));

  const groupChartData = (data?.groupBreakdown ?? []).map((g) => ({
    name: g.name,
    'Total Bill': toMajorUnits(g.totalGroupSpendMinor, cur),
    'My Share': toMajorUnits(g.myShareMinor, cur),
  }));

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header & Controls */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Analytics</h1>
            <p className="text-sm text-slate-500">
              Clear breakdown of what you actually spent across groups and personal expenses.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1 text-xs">
              {(
                [
                  { id: 'all', label: 'Combined (All)' },
                  { id: 'personal', label: 'Personal Only' },
                  { id: 'groups', label: 'Group-Wise' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setScope(tab.id);
                    if (tab.id !== 'groups') setGroupId('');
                  }}
                  className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                    scope === tab.id
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {scope === 'groups' && (data?.availableGroups ?? []).length > 0 && (
              <Select
                className="w-44"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
              >
                <option value="">All Groups</option>
                {data?.availableGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </Select>
            )}

            <Select className="w-36" value={range} onChange={(e) => setRange(e.target.value)}>
              <option value="all_time">All Time</option>
              <option value="this_month">This Month</option>
              <option value="last_month">Last Month</option>
              <option value="this_year">This Year</option>
            </Select>

            <a
              href={`/api/reports/export?scope=${
                scope === 'personal' ? 'personal' : scope === 'groups' ? 'group' : 'all'
              }`}
            >
              <Button variant="outline">
                <Download className="w-4 h-4" /> CSV
              </Button>
            </a>
          </div>
        </div>

        {/* TAB 1: COMBINED (Groups + Personal) */}
        {scope === 'all' && (
          <div className="grid lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-6 p-6 rounded-xl bg-gradient-to-br from-slate-900 via-indigo-950 to-violet-950 text-white border border-slate-800 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs text-indigo-200">
                <span className="uppercase tracking-wider font-semibold">
                  My Total Spending (Groups + Personal)
                </span>
                {m?.topCategory && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10">
                    <Sparkles className="w-3 h-3" /> Top: {m.topCategory}
                  </span>
                )}
              </div>

              <div className="my-4">
                <p className="text-3xl sm:text-4xl font-bold tabular-nums">
                  {isLoading ? <Skeleton className="h-10 w-36 bg-white/20" /> : formatCurrency(myTotal, cur)}
                </p>
                <p className="text-xs text-indigo-200/80 mt-1">
                  Your actual share in shared groups plus your personal expenses
                </p>
              </div>

              <div className="space-y-2">
                <div className="h-2.5 w-full rounded-sm bg-white/10 overflow-hidden flex">
                  <div className="h-full bg-indigo-400" style={{ width: `${groupPct}%` }} />
                  <div className="h-full bg-emerald-400" style={{ width: `${personalPct}%` }} />
                </div>
                <div className="flex justify-between text-xs text-indigo-100">
                  <span>
                    Groups ({groupPct}%):{' '}
                    <strong className="tabular-nums">{formatCurrency(myGroupShare, cur)}</strong>
                  </span>
                  <span>
                    Personal ({personalPct}%):{' '}
                    <strong className="tabular-nums">{formatCurrency(myPersonal, cur)}</strong>
                  </span>
                </div>
              </div>
            </Card>

            <div className="lg:col-span-6 grid grid-cols-2 gap-4">
              <Card className="p-5 rounded-xl">
                <p className="text-xs text-slate-500">My Share in Groups</p>
                <p className="text-2xl font-bold text-indigo-600 mt-1 tabular-nums">
                  {isLoading ? '—' : formatCurrency(myGroupShare, cur)}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  From {formatCurrency(m?.totalGroupBillMinor ?? 0, cur)} total group bills
                </p>
              </Card>
              <Card className="p-5 rounded-xl">
                <p className="text-xs text-slate-500">Personal Expenses</p>
                <p className="text-2xl font-bold text-emerald-600 mt-1 tabular-nums">
                  {isLoading ? '—' : formatCurrency(myPersonal, cur)}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">Private non-group spending</p>
              </Card>
              <Card className="p-5 rounded-xl">
                <p className="text-xs text-slate-500">Average Expense (My Share)</p>
                <p className="text-2xl font-bold mt-1 tabular-nums">
                  {isLoading ? '—' : formatCurrency(m?.averageExpenseMinor ?? 0, cur)}
                </p>
              </Card>
              <Card className="p-5 rounded-xl">
                <p className="text-xs text-slate-500">Largest Single Share</p>
                <p className="text-2xl font-bold mt-1 tabular-nums">
                  {isLoading ? '—' : formatCurrency(m?.largestExpenseMinor ?? 0, cur)}
                </p>
              </Card>
            </div>
          </div>
        )}

        {/* TAB 2: PERSONAL ONLY */}
        {scope === 'personal' && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5 rounded-xl border-l-4 border-l-rose-500">
              <p className="text-xs text-slate-500">Personal Spending</p>
              <p className="text-2xl font-bold text-rose-600 mt-1 tabular-nums">
                {isLoading ? '—' : formatCurrency(myPersonal, cur)}
              </p>
            </Card>
            <Card className="p-5 rounded-xl border-l-4 border-l-emerald-500">
              <p className="text-xs text-slate-500">Personal Income</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1 tabular-nums">
                {isLoading ? '—' : formatCurrency(income, cur)}
              </p>
            </Card>
            <Card className="p-5 rounded-xl border-l-4 border-l-indigo-500">
              <p className="text-xs text-slate-500">Net Savings</p>
              <p className="text-2xl font-bold mt-1 tabular-nums">
                {isLoading ? '—' : formatCurrency(m?.netPersonalCashflowMinor ?? 0, cur, true)}
              </p>
              {savingsRate !== null && (
                <p className="text-[11px] text-slate-400 mt-0.5">Savings rate: {savingsRate}%</p>
              )}
            </Card>
            <Card className="p-5 rounded-xl">
              <p className="text-xs text-slate-500">Top Personal Category</p>
              <p className="text-2xl font-bold mt-1 truncate">{m?.topCategory ?? '—'}</p>
            </Card>
          </div>
        )}

        {/* TAB 3: GROUP-WISE */}
        {scope === 'groups' && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="p-5 rounded-xl border-l-4 border-l-indigo-500">
              <p className="text-xs text-slate-500">My Group Share</p>
              <p className="text-2xl font-bold text-indigo-600 mt-1 tabular-nums">
                {isLoading ? '—' : formatCurrency(myGroupShare, cur)}
              </p>
            </Card>
            <Card className="p-5 rounded-xl border-l-4 border-l-emerald-500">
              <p className="text-xs text-slate-500">Total I Paid</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1 tabular-nums">
                {isLoading ? '—' : formatCurrency(m?.myPaidInGroupsMinor ?? 0, cur)}
              </p>
            </Card>
            <Card className="p-5 rounded-xl">
              <p className="text-xs text-slate-500">Total Group Bills</p>
              <p className="text-2xl font-bold mt-1 tabular-nums">
                {isLoading ? '—' : formatCurrency(m?.totalGroupBillMinor ?? 0, cur)}
              </p>
            </Card>
            <Card className="p-5 rounded-xl">
              <p className="text-xs text-slate-500">Settled / Partial / Unpaid</p>
              <p className="text-2xl font-bold mt-1 tabular-nums">
                {m?.fullySettledCount ?? 0} / {m?.partiallySettledCount ?? 0} / {m?.unpaidCount ?? 0}
              </p>
            </Card>
          </div>
        )}

        {/* Charts Row */}
        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="p-5 rounded-xl">
            <h3 className="font-semibold mb-4">
              {scope === 'personal'
                ? 'Personal Spending by Category'
                : scope === 'groups'
                ? 'Group Share by Category'
                : 'Combined Spending by Category'}{' '}
              ({cur})
            </h3>
            {categoryChartData.length === 0 ? (
              <p className="text-sm text-slate-500 py-16 text-center">No data for this view.</p>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={95}
                      paddingAngle={3}
                    >
                      {categoryChartData.map((_, index) => (
                        <Cell key={index} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card className="p-5 rounded-xl">
            <h3 className="font-semibold mb-4">Monthly Trend ({cur})</h3>
            {monthChartData.length === 0 ? (
              <p className="text-sm text-slate-500 py-16 text-center">No monthly data yet.</p>
            ) : (
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={monthChartData}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="month" fontSize={12} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Legend />
                    {scope !== 'personal' && (
                      <Bar dataKey="My Group Share" stackId="a" fill="#4f46e5" />
                    )}
                    {scope !== 'groups' && (
                      <Bar dataKey="Personal" stackId="a" fill="#10b981" />
                    )}
                    {scope === 'personal' && <Bar dataKey="Income" fill="#6366f1" />}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>

        {/* Group-Wise Share Table & Chart */}
        {scope !== 'personal' && (data?.groupBreakdown ?? []).length > 0 && (
          <div className="grid lg:grid-cols-2 gap-6">
            <Card className="p-5 rounded-xl">
              <h3 className="font-semibold mb-4">Group-Wise: Total Bill vs My Share ({cur})</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={groupChartData}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                    <XAxis dataKey="name" fontSize={11} />
                    <YAxis fontSize={12} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="Total Bill" fill="#94a3b8" />
                    <Bar dataKey="My Share" fill="#4f46e5" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5 rounded-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold">Group-Wise Share Breakdown</h3>
                {m?.topGroup && <Badge variant="indigo">Top: {m.topGroup}</Badge>}
              </div>
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {data?.groupBreakdown.map((g) => (
                  <Link
                    key={g.groupId}
                    href={`/groups/${g.groupId}`}
                    className="block p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 transition space-y-2"
                  >
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold">{g.name}</span>
                      <Badge variant="indigo">{g.sharePercentage}% of group share</Badge>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-indigo-600"
                        style={{ width: `${g.sharePercentage}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap justify-between text-xs text-slate-500 gap-2">
                      <span>My Share: {formatCurrency(g.myShareMinor, cur)}</span>
                      <span>I Paid: {formatCurrency(g.myPaidMinor, cur)}</span>
                      <span>Total Bill: {formatCurrency(g.totalGroupSpendMinor, cur)}</span>
                    </div>
                  </Link>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
