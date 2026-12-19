'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pause, Play, Plus, Repeat } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '@/components/ui/primitives';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency, formatDate } from '@/lib/utils';
import { toMinorUnits } from '@/lib/currency';
import type { CurrencyCode } from '@/types';

export default function RecurringPage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const currency = user?.preferredCurrency ?? 'INR';
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    title: '',
    amountMajor: '',
    frequency: 'monthly',
    categoryName: 'Subscriptions',
    startDate: new Date().toISOString().slice(0, 10),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['recurring'],
    queryFn: () =>
      apiFetch<{
        items: Array<{
          _id: string;
          status: string;
          nextOccurrence: string;
          template: {
            title: string;
            amountMinor: number;
            currency: CurrencyCode;
            categoryName: string;
          };
          recurrenceRule: { frequency: string };
        }>;
      }>('/api/recurring-expenses'),
  });

  const createRec = useMutation({
    mutationFn: () =>
      apiFetch('/api/recurring-expenses', {
        method: 'POST',
        body: JSON.stringify({
          title: form.title,
          amountMinor: toMinorUnits(Number(form.amountMajor), currency),
          currency,
          categoryName: form.categoryName,
          frequency: form.frequency,
          startDate: form.startDate,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recurring'] });
      setOpen(false);
      setForm({ ...form, title: '', amountMajor: '' });
      toast('Recurring expense scheduled!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const toggleStatus = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      apiFetch(`/api/recurring-expenses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recurring'] }),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Recurring Expenses</h1>
            <p className="text-sm text-slate-500">Automate rent, utilities, and subscriptions.</p>
          </div>
          <Button onClick={() => setOpen(true)}>
            <Plus className="w-4 h-4" /> New Schedule
          </Button>
        </div>

        {isLoading ? (
          <Card className="p-8 text-center text-sm text-slate-500">Loading...</Card>
        ) : (data?.items ?? []).length === 0 ? (
          <EmptyState
            icon={<Repeat className="w-6 h-6" />}
            title="No recurring expenses"
            description="Schedule recurring bills like rent, Wi-Fi, or streaming subscriptions."
            action={<Button onClick={() => setOpen(true)}>Create Schedule</Button>}
          />
        ) : (
          <div className="space-y-3">
            {data?.items.map((item) => (
              <Card key={item._id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">{item.template.title}</span>
                    <Badge variant="indigo" className="capitalize">
                      {item.recurrenceRule.frequency}
                    </Badge>
                    <Badge variant={item.status === 'active' ? 'success' : 'warning'}>
                      {item.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Next due: {formatDate(item.nextOccurrence)} &bull; {item.template.categoryName}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-bold">
                    {formatCurrency(item.template.amountMinor, item.template.currency)}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      toggleStatus.mutate({
                        id: item._id,
                        status: item.status === 'active' ? 'paused' : 'active',
                      })
                    }
                  >
                    {item.status === 'active' ? (
                      <>
                        <Pause className="w-3.5 h-3.5" /> Pause
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" /> Resume
                      </>
                    )}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Schedule Recurring Expense">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRec.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-sm font-medium mb-1">Title</label>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Monthly Apartment Rent"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Amount ({currency})</label>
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
              <label className="block text-sm font-medium mb-1">Frequency</label>
              <Select
                value={form.frequency}
                onChange={(e) => setForm({ ...form, frequency: e.target.value })}
              >
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Start Date</label>
            <Input
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createRec.isPending}>
              Save Schedule
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
