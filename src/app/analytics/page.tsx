'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/layout/AppShell';
import { Button, Card } from '@/components/ui/primitives';
import { apiFetch, formatCurrency } from '@/lib/utils';
import { toMajorUnits } from '@/lib/currency';
import type { CurrencyCode } from '@/types';

const COLORS = ['#4f46e5', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

export default function AnalyticsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () =>
      apiFetch<{
        currency: CurrencyCode;
        metrics: {
          totalExpensesCount: number;
          totalSpendingMinor: number;
          groupSpendingMinor: number;
          personalSpendingMinor: number;
          averageExpenseMinor: number;
          largestExpenseMinor: number;
          partiallySettledCount: number;
          fullySettledCount: number;
        };
        spendingByCategory: Array<{ category: string; amountMinor: number }>;
        spendingByMonth: Array<{ month: string; groupMinor: number; personalMinor: number }>;
        spendingByGroup: Array<{ name: string; amountMinor: number }>;
      }>('/api/analytics/overview'),
  });

  const cur = data?.currency ?? 'INR';
  const m = data?.metrics;

  const categoryChartData = (data?.spendingByCategory ?? []).map((c) => ({
    name: c.category,
    value: toMajorUnits(c.amountMinor, cur),
  }));

  const monthChartData = (data?.spendingByMonth ?? []).map((item) => ({
    month: item.month,
    Group: toMajorUnits(item.groupMinor, cur),
    Personal: toMajorUnits(item.personalMinor, cur),
  }));

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Analytics &amp; Reports</h1>
            <p className="text-sm text-slate-500">
              Real-time spending insights and exportable financial reports.
            </p>
          </div>
          <a href="/api/reports/export?scope=all">
            <Button variant="outline">
              <Download className="w-4 h-4" /> Export CSV Report
            </Button>
          </a>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5">
            <p className="text-xs text-slate-500">Total Spending</p>
            <p className="text-2xl font-bold mt-1">
              {isLoading ? '—' : formatCurrency(m?.totalSpendingMinor ?? 0, cur)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">Average Expense</p>
            <p className="text-2xl font-bold mt-1">
              {isLoading ? '—' : formatCurrency(m?.averageExpenseMinor ?? 0, cur)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">Largest Expense</p>
            <p className="text-2xl font-bold mt-1">
              {isLoading ? '—' : formatCurrency(m?.largestExpenseMinor ?? 0, cur)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">Settled vs Partial</p>
            <p className="text-2xl font-bold mt-1">
              {m?.fullySettledCount ?? 0} / {m?.partiallySettledCount ?? 0}
            </p>
          </Card>
        </div>

        <div className="grid lg:grid-cols-2 gap-6">
          <Card className="p-5">
            <h3 className="font-semibold mb-4">Spending by Category ({cur})</h3>
            {categoryChartData.length === 0 ? (
              <p className="text-sm text-slate-500 py-16 text-center">No spending data yet.</p>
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
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <h3 className="font-semibold mb-4">Monthly Spending ({cur})</h3>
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
                    <Bar dataKey="Group" stackId="a" fill="#4f46e5" radius={[0, 0, 0, 0]} />
                    <Bar dataKey="Personal" stackId="a" fill="#10b981" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>
      </div>
    </AppShell>
  );
}
