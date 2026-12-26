'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, Wallet } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '@/components/ui/primitives';
import { CategoryIcon } from '@/components/ui/CategoryIcon';
import { ListSkeleton } from '@/components/ui/Skeleton';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency, formatDate } from '@/lib/utils';
import { toMinorUnits } from '@/lib/currency';
import type { CurrencyCode } from '@/types';

export default function PersonalFinancePage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const currency = user?.preferredCurrency ?? 'INR';
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    type: 'expense' as 'expense' | 'income',
    title: '',
    amountMajor: '',
    categoryName: 'Food',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['personal-expenses'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          _id: string;
          type: 'expense' | 'income';
          title: string;
          amountMinor: number;
          currency: CurrencyCode;
          categoryName: string;
          expenseDate: string;
        }>;
      }>('/api/personal-expenses'),
  });

  const createItem = useMutation({
    mutationFn: () =>
      apiFetch('/api/personal-expenses', {
        method: 'POST',
        body: JSON.stringify({
          type: form.type,
          title: form.title,
          amountMinor: toMinorUnits(Number(form.amountMajor), currency),
          currency,
          categoryName: form.categoryName,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['personal-expenses'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      setOpen(false);
      setForm({ type: 'expense', title: '', amountMajor: '', categoryName: 'Food' });
      toast('Entry added', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const deleteItem = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/personal-expenses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['personal-expenses'] });
      toast('Deleted', 'info');
    },
  });

  const items = data?.items ?? [];
  const totalIncome = items
    .filter((i) => i.type === 'income')
    .reduce((s, i) => s + i.amountMinor, 0);
  const totalExpense = items
    .filter((i) => i.type === 'expense')
    .reduce((s, i) => s + i.amountMinor, 0);

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Personal Finance</h1>
            <p className="text-sm text-slate-500">
              Private personal expenses and income, separate from groups.
            </p>
          </div>
          <Button onClick={() => setOpen(true)}>
            <Plus className="w-4 h-4" /> Add Entry
          </Button>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <Card className="p-5">
            <p className="text-xs text-slate-500">Total Personal Expenses</p>
            <p className="text-2xl font-bold text-red-600 mt-1">
              {formatCurrency(totalExpense, currency)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">Total Income</p>
            <p className="text-2xl font-bold text-emerald-600 mt-1">
              {formatCurrency(totalIncome, currency)}
            </p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">Net Personal Cashflow</p>
            <p className="text-2xl font-bold mt-1">
              {formatCurrency(totalIncome - totalExpense, currency, true)}
            </p>
          </Card>
        </div>

        {isLoading ? (
          <ListSkeleton rows={5} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Wallet className="w-6 h-6" />}
            title="No personal entries yet"
            description="Track your private spending and income independently of shared groups."
            action={<Button onClick={() => setOpen(true)}>Add First Entry</Button>}
          />
        ) : (
          <div className="space-y-2.5">
            {items.map((item) => (
              <Card key={item._id} className="p-4 hover:border-indigo-400 hover:shadow-md transition-all flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <CategoryIcon category={item.type === 'income' ? 'income' : item.categoryName} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold truncate">{item.title}</span>
                      <Badge variant={item.type === 'income' ? 'success' : 'neutral'}>
                        {item.categoryName}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">{formatDate(item.expenseDate)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`font-bold ${
                      item.type === 'income' ? 'text-emerald-600' : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {item.type === 'income' ? '+' : '-'}
                    {formatCurrency(item.amountMinor, item.currency)}
                  </span>
                  <button
                    onClick={() => deleteItem.mutate(item._id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Personal Entry">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createItem.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Type</label>
              <Select
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value as 'expense' | 'income' })}
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <Select
                value={form.categoryName}
                onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
              >
                <option value="Food">Food</option>
                <option value="Groceries">Groceries</option>
                <option value="Rent">Rent</option>
                <option value="Utilities">Utilities</option>
                <option value="Transport">Transport</option>
                <option value="Subscriptions">Subscriptions</option>
                <option value="Shopping">Shopping</option>
                <option value="Salary">Salary</option>
                <option value="Miscellaneous">Miscellaneous</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Title</label>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Coffee or Monthly Salary"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Amount ({currency})</label>
            <Input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={form.amountMajor}
              onChange={(e) => setForm({ ...form, amountMajor: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createItem.isPending}>
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
