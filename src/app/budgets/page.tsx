'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Target } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '@/components/ui/primitives';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { CardGridSkeleton } from '@/components/ui/Skeleton';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency } from '@/lib/utils';
import { toMinorUnits } from '@/lib/currency';
import type { CurrencyCode } from '@/types';

export default function BudgetsPage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const currency = user?.preferredCurrency ?? 'INR';
  const [open, setOpen] = useState(false);

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);

  const [form, setForm] = useState({
    name: '',
    amountMajor: '',
    categoryName: '',
    startDate: monthStart,
    endDate: monthEnd,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['budgets'],
    queryFn: () =>
      apiFetch<{
        budgets: Array<{
          _id: string;
          name: string;
          amountMinor: number;
          spentMinor: number;
          remainingMinor: number;
          percentage: number;
          isOverBudget: boolean;
          currency: CurrencyCode;
          categoryName?: string;
        }>;
      }>('/api/budgets'),
  });

  const createBudget = useMutation({
    mutationFn: () =>
      apiFetch('/api/budgets', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          amountMinor: toMinorUnits(Number(form.amountMajor), currency),
          currency,
          categoryName: form.categoryName || undefined,
          startDate: form.startDate,
          endDate: form.endDate,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['budgets'] });
      setOpen(false);
      setForm({ name: '', amountMajor: '', categoryName: '', startDate: monthStart, endDate: monthEnd });
      toast('Budget created!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Budgets &amp; Limits</h1>
            <p className="text-sm text-slate-500">Monitor category and monthly spending limits.</p>
          </div>
          <Button onClick={() => setOpen(true)}>
            <Plus className="w-4 h-4" /> Create Budget
          </Button>
        </div>

        {isLoading ? (
          <CardGridSkeleton count={4} />
        ) : (data?.budgets ?? []).length === 0 ? (
          <EmptyState
            icon={<Target className="w-6 h-6" />}
            title="No budgets configured"
            description="Set monthly or category spending limits to get proactive overspending alerts."
            action={<Button onClick={() => setOpen(true)}>Create Budget</Button>}
          />
        ) : (
          <div className="grid sm:grid-cols-2 gap-4">
            {data?.budgets.map((b) => (
              <Card key={b._id} className="p-5 space-y-3 hover:border-indigo-400 hover:shadow-md transition-all">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <CategoryIcon category={b.categoryName || 'miscellaneous'} />
                    <div className="min-w-0">
                      <h3 className="font-semibold truncate">{b.name}</h3>
                      {b.categoryName && (
                        <span className="text-xs text-slate-500">{b.categoryName}</span>
                      )}
                    </div>
                  </div>
                  <Badge variant={b.isOverBudget ? 'danger' : b.percentage >= 80 ? 'warning' : 'success'}>
                    {b.percentage}% used
                  </Badge>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all ${
                      b.isOverBudget
                        ? 'bg-red-500'
                        : b.percentage >= 80
                        ? 'bg-amber-500'
                        : 'bg-indigo-600'
                    }`}
                    style={{ width: `${Math.min(100, b.percentage)}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Spent: {formatCurrency(b.spentMinor, b.currency)}</span>
                  <span>Limit: {formatCurrency(b.amountMinor, b.currency)}</span>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Create Budget">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createBudget.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-sm font-medium mb-1">Budget Name</label>
            <Input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Monthly Food Budget"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Limit ({currency})</label>
              <Input
                type="number"
                step="0.01"
                min="1"
                required
                value={form.amountMajor}
                onChange={(e) => setForm({ ...form, amountMajor: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Category (Optional)</label>
              <Select
                value={form.categoryName}
                onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
              >
                <option value="">All Categories</option>
                <option value="Food">Food</option>
                <option value="Groceries">Groceries</option>
                <option value="Transport">Transport</option>
                <option value="Entertainment">Entertainment</option>
                <option value="Shopping">Shopping</option>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Start Date</label>
              <Input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">End Date</label>
              <Input
                type="date"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createBudget.isPending}>
              Save Budget
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
