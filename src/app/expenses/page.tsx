'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Receipt, Search } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Card, EmptyState, Input, Select } from '@/components/ui/primitives';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { ListSkeleton } from '@/components/ui/Skeleton';
import { ExpenseDetailModal } from '@/components/expense/ExpenseDetailModal';
import { apiFetch, formatCurrency, formatDateTime } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

interface ExpenseRow {
  _id: string;
  title: string;
  totalAmountMinor: number;
  currency: CurrencyCode;
  categoryName: string;
  expenseDate: string;
  splitType: string;
  settlementStatus: string;
  groupId: { _id: string; name: string };
}

export default function ExpensesPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [detailExpenseId, setDetailExpenseId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['all-expenses', search, statusFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statusFilter) params.set('settlementStatus', statusFilter);
      return apiFetch<{ expenses: ExpenseRow[] }>(`/api/expenses?${params.toString()}`);
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">All Expenses</h1>
          <p className="text-sm text-slate-500">Search and filter shared expenses across your groups.</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <Input
              className="pl-9"
              placeholder="Search by title, description, or tag..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <Select
            className="sm:w-52"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="unpaid">Unpaid</option>
            <option value="partially_paid">Partially Paid</option>
            <option value="pending_confirmation">Pending Confirmation</option>
            <option value="fully_paid">Fully Paid</option>
          </Select>
        </div>

        {isLoading ? (
          <ListSkeleton rows={6} />
        ) : (data?.expenses ?? []).length === 0 ? (
          <EmptyState
            icon={<Receipt className="w-6 h-6" />}
            title="No expenses found"
            description="Add an expense inside any group to see it here."
          />
        ) : (
          <Card className="overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
            {data?.expenses.map((exp) => (
              <div
                key={exp._id}
                onClick={() => setDetailExpenseId(exp._id)}
                className="p-4 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors cursor-pointer flex items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <CategoryIcon category={exp.categoryName} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm sm:text-base truncate">
                        {exp.title}
                      </span>
                      <Badge variant="indigo">{exp.groupId?.name}</Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {formatDateTime(exp.expenseDate)} &bull; {exp.categoryName} &bull;{' '}
                      {exp.splitType}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-bold text-sm sm:text-base">
                    {formatCurrency(exp.totalAmountMinor, exp.currency)}
                  </p>
                  <Badge
                    variant={
                      exp.settlementStatus === 'fully_paid'
                        ? 'success'
                        : exp.settlementStatus === 'partially_paid'
                        ? 'warning'
                        : 'danger'
                    }
                    className="mt-1"
                  >
                    {exp.settlementStatus.replace('_', ' ')}
                  </Badge>
                </div>
              </div>
            ))}
          </Card>
        )}
      </div>
      <ExpenseDetailModal
        expenseId={detailExpenseId}
        onClose={() => setDetailExpenseId(null)}
      />
    </AppShell>
  );
}
