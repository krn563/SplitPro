'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bell, Check, Layers, Plus, X } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, Input, Modal, Select } from '@/components/ui/primitives';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency, formatDate } from '@/lib/utils';
import { toMajorUnits, toMinorUnits } from '@/lib/currency';
import type { CurrencyCode, SplitType } from '@/types';

interface FriendExpenseItem {
  _id: string;
  title: string;
  totalAmountMinor: number;
  currency: CurrencyCode;
  categoryName: string;
  expenseDate: string;
  splitType: SplitType;
  settlementStatus: string;
  groupId: { _id: string; name: string; isDirect?: boolean };
  youOweMinor: number;
  youOweRemainingMinor: number;
  theyOweYouMinor: number;
  theyOweYouRemainingMinor: number;
}

interface FriendDetailResponse {
  friendshipId: string;
  directGroupId?: string;
  currency: CurrencyCode;
  friend: { id: string; name: string; username: string; email: string };
  summary: {
    totalYouOweMinor: number;
    totalTheyOweYouMinor: number;
    netBalanceMinor: number;
  };
  sharedGroups?: Array<{
    id: string;
    name: string;
    isDirect: boolean;
    defaultCurrency: CurrencyCode;
    netMinor: number;
    simplifiedNetMinor?: number;
  }>;
  expenses: FriendExpenseItem[];
  settlements: Array<{
    _id: string;
    payerId: { _id: string; name: string };
    recipientId: { _id: string; name: string };
    groupId: { _id: string; name: string; isDirect?: boolean };
    totalAmountMinor: number;
    currency: CurrencyCode;
    transactionType: string;
    status: string;
    paymentMethod: string;
    paymentDate: string;
  }>;
}

export default function FriendDetailPage() {
  const { friendshipId } = useParams<{ friendshipId: string }>();
  const { user, toast } = useApp();
  const qc = useQueryClient();

  const [tab, setTab] = useState<'expenses' | 'settlements'>('expenses');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [collectiveOpen, setCollectiveOpen] = useState(false);
  const [individualModal, setIndividualModal] = useState<FriendExpenseItem | null>(null);
  const [individualAmountMajor, setIndividualAmountMajor] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'cash' | 'bank_transfer' | 'other'>('upi');
  const [paymentRef, setPaymentRef] = useState('');

  // Add 1-on-1 expense state
  const [addOpen, setAddOpen] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expAmountMajor, setExpAmountMajor] = useState('');
  const [expCategory, setExpCategory] = useState('Food');
  const [expPayer, setExpPayer] = useState<'me' | 'friend'>('me');

  const { data, isLoading } = useQuery({
    queryKey: ['friend-detail', friendshipId],
    queryFn: () => apiFetch<FriendDetailResponse>(`/api/friends/${friendshipId}`),
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['friend-detail', friendshipId] });
    qc.invalidateQueries({ queryKey: ['friends'] });
    qc.invalidateQueries({ queryKey: ['financial-summary'] });
    qc.invalidateQueries({ queryKey: ['groups'] });
  };

  const settleIndividual = useMutation({
    mutationFn: () => {
      if (!individualModal) throw new Error('No expense selected');
      const amountMinor = toMinorUnits(
        Number(individualAmountMajor),
        individualModal.currency
      );
      return apiFetch(`/api/friends/${friendshipId}/settle`, {
        method: 'POST',
        body: JSON.stringify({
          mode: 'individual',
          expenseIds: [individualModal._id],
          amountMinor,
          paymentMethod,
          paymentReference: paymentRef || undefined,
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setIndividualModal(null);
      setIndividualAmountMajor('');
      setPaymentRef('');
      toast('Payment recorded (awaiting confirmation)', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const settleCollective = useMutation({
    mutationFn: () =>
      apiFetch(`/api/friends/${friendshipId}/settle`, {
        method: 'POST',
        body: JSON.stringify({
          mode: 'combined',
          expenseIds: selectedOwedByMeIds,
          paymentMethod,
          paymentReference: paymentRef || undefined,
        }),
      }),
    onSuccess: () => {
      invalidateAll();
      setCollectiveOpen(false);
      setSelectedIds([]);
      setPaymentRef('');
      toast('Selected expenses settled!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const sendReminder = useMutation({
    mutationFn: (expenseIds: string[]) =>
      apiFetch<{ sentCount: number; pushSentCount?: number; pushErrors?: string[] }>(
        '/api/reminders/send',
        {
          method: 'POST',
          body: JSON.stringify({
            expenseIds,
            friendId: data?.friend.id,
            friendshipId,
          }),
        }
      ),
    onSuccess: (res) => {
      if ((res.pushSentCount ?? 0) > 0) {
        toast(`Reminder & push notification sent to ${data?.friend.name ?? 'friend'}!`, 'success');
      } else {
        const reason = res.pushErrors?.[0] || 'recipient has not enabled push notifications in Settings';
        toast(`In-app reminder sent (no push: ${reason})`, 'info');
      }
      setSelectedIds([]);
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const addDirectExpense = useMutation({
    mutationFn: () => {
      if (!data?.directGroupId || !user) throw new Error('Direct ledger unavailable');
      const totalAmountMinor = toMinorUnits(Number(expAmountMajor), data.currency);
      const payerId = expPayer === 'me' ? user.id : data.friend.id;
      return apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          groupId: data.directGroupId,
          title: expTitle,
          totalAmountMinor,
          currency: data.currency,
          categoryName: expCategory,
          splitType: 'equal',
          payerAllocations: [{ userId: payerId, amountMinor: totalAmountMinor }],
          participantIds: [user.id, data.friend.id],
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setAddOpen(false);
      setExpTitle('');
      setExpAmountMajor('');
      toast('1-on-1 expense added!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const confirmSettlement = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/settlements/${id}/confirm`, { method: 'POST' }),
    onSuccess: () => {
      invalidateAll();
      toast('Payment confirmed and dues updated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const cancelSettlement = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/settlements/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => {
      invalidateAll();
      toast('Pending settlement cancelled', 'info');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const selectedOwedByMeIds = useMemo(
    () =>
      (data?.expenses ?? [])
        .filter((e) => selectedIds.includes(e._id) && e.youOweMinor > 0)
        .map((e) => e._id),
    [data?.expenses, selectedIds]
  );

  const selectedTheyOweIds = useMemo(
    () =>
      (data?.expenses ?? [])
        .filter((e) => selectedIds.includes(e._id) && e.theyOweYouMinor > 0)
        .map((e) => e._id),
    [data?.expenses, selectedIds]
  );

  const selectedExpenses = useMemo(
    () => (data?.expenses ?? []).filter((e) => selectedOwedByMeIds.includes(e._id)),
    [data?.expenses, selectedOwedByMeIds]
  );

  const selectedTotalMinor = useMemo(
    () => selectedExpenses.reduce((s, e) => s + e.youOweMinor, 0),
    [selectedExpenses]
  );

  const allOwedIds = useMemo(
    () => (data?.expenses ?? []).filter((e) => e.youOweMinor > 0).map((e) => e._id),
    [data?.expenses]
  );

  const allTheyOweIds = useMemo(
    () => (data?.expenses ?? []).filter((e) => e.theyOweYouMinor > 0).map((e) => e._id),
    [data?.expenses]
  );

  const allSelectableIds = useMemo(
    () =>
      (data?.expenses ?? [])
        .filter((e) => e.youOweMinor > 0 || e.theyOweYouMinor > 0)
        .map((e) => e._id),
    [data?.expenses]
  );

  const breakdownBySource = useMemo(() => {
    return (data?.sharedGroups ?? [])
      .filter((g) => g.netMinor !== 0 || (g.simplifiedNetMinor ?? 0) !== 0 || !g.isDirect)
      .map((g) => ({
        id: g.id,
        name: g.isDirect ? '1-on-1 Expenses' : g.name,
        isDirect: g.isDirect,
        netMinor: g.netMinor,
        simplifiedNetMinor: g.simplifiedNetMinor ?? 0,
        currency: g.defaultCurrency,
      }));
  }, [data?.sharedGroups]);

  if (isLoading || !data) {
    return (
      <AppShell>
        <div className="p-8 text-center text-slate-500">Loading friend ledger...</div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Link
              href="/friends"
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-600 mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Friends
            </Link>
            <h1 className="text-2xl font-bold">{data.friend.name}</h1>
            <p className="text-sm text-slate-500">
              @{data.friend.username} &bull; All shared groups &amp; 1-on-1 expenses
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {allTheyOweIds.length > 0 && selectedIds.length === 0 && (
              <Button
                variant="outline"
                disabled={sendReminder.isPending}
                onClick={() => sendReminder.mutate(allTheyOweIds)}
              >
                <Bell className="w-4 h-4" /> Remind All ({allTheyOweIds.length})
              </Button>
            )}
            {allOwedIds.length > 0 && selectedIds.length === 0 && (
              <Button
                variant="outline"
                onClick={() => {
                  setSelectedIds(allOwedIds);
                  setCollectiveOpen(true);
                }}
              >
                <Layers className="w-4 h-4" /> Settle All Owed
              </Button>
            )}
            {selectedTheyOweIds.length > 0 && (
              <Button
                variant="outline"
                disabled={sendReminder.isPending}
                onClick={() => sendReminder.mutate(selectedTheyOweIds)}
              >
                <Bell className="w-4 h-4" /> Send Reminder ({selectedTheyOweIds.length})
              </Button>
            )}
            {selectedOwedByMeIds.length > 0 && (
              <Button variant="success" onClick={() => setCollectiveOpen(true)}>
                <Layers className="w-4 h-4" /> Settle Selected ({selectedOwedByMeIds.length})
              </Button>
            )}
            <Button onClick={() => setAddOpen(true)}>
              <Plus className="w-4 h-4" /> Add 1-on-1 Expense
            </Button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid sm:grid-cols-3 gap-4">
          <Card className="p-4">
            <p className="text-xs text-slate-500">You Owe {data.friend.name}</p>
            <p className="text-xl font-bold text-red-600 mt-1">
              {formatCurrency(data.summary.totalYouOweMinor, data.currency)}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">{data.friend.name} Owes You</p>
            <p className="text-xl font-bold text-emerald-600 mt-1">
              {formatCurrency(data.summary.totalTheyOweYouMinor, data.currency)}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs text-slate-500">Overall Net Balance</p>
            <p
              className={`text-xl font-bold mt-1 ${
                data.summary.netBalanceMinor > 0
                  ? 'text-emerald-600'
                  : data.summary.netBalanceMinor < 0
                  ? 'text-red-600'
                  : 'text-slate-500'
              }`}
            >
              {data.summary.netBalanceMinor === 0
                ? 'Settled'
                : formatCurrency(data.summary.netBalanceMinor, data.currency, true)}
            </p>
          </Card>
        </div>

        {/* Breakdown by Source (1-on-1 & Each Shared Group) */}
        {breakdownBySource.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {breakdownBySource.map((src, i) => (
              <Link
                key={i}
                href={`/groups/${src.id}`}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs flex items-center gap-2 hover:border-indigo-400 transition"
              >
                <span className="font-medium text-slate-600 dark:text-slate-300">{src.name}:</span>
                <span
                  className={`font-bold ${
                    src.netMinor > 0
                      ? 'text-emerald-600'
                      : src.netMinor < 0
                      ? 'text-red-600'
                      : 'text-slate-400'
                  }`}
                >
                  {src.netMinor === 0
                    ? 'Direct ₹0'
                    : formatCurrency(src.netMinor, src.currency, true)}
                </span>
                {src.simplifiedNetMinor !== 0 && src.simplifiedNetMinor !== src.netMinor && (
                  <span className="text-[11px] text-indigo-600 dark:text-indigo-400">
                    (Group Plan: {formatCurrency(src.simplifiedNetMinor, src.currency, true)})
                  </span>
                )}
              </Link>
            ))}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
          <button
            onClick={() => setTab('expenses')}
            className={`px-4 py-2 rounded-xl text-sm font-medium cursor-pointer ${
              tab === 'expenses'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            All Shared Expenses ({data.expenses.length})
          </button>
          <button
            onClick={() => setTab('settlements')}
            className={`px-4 py-2 rounded-xl text-sm font-medium cursor-pointer ${
              tab === 'settlements'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Settlements ({data.settlements.length})
          </button>
        </div>

        {/* Expenses List */}
        {tab === 'expenses' && (
          <div className="space-y-3">
            {allSelectableIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 text-xs">
                <label className="flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      selectedIds.length === allSelectableIds.length && allSelectableIds.length > 0
                    }
                    onChange={(e) => setSelectedIds(e.target.checked ? allSelectableIds : [])}
                  />
                  Select all unsettled expenses ({allSelectableIds.length})
                </label>
                {selectedIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedOwedByMeIds.length > 0 && (
                      <>
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                          Owed: {selectedOwedByMeIds.length} &bull;{' '}
                          {formatCurrency(
                            selectedTotalMinor,
                            selectedExpenses[0]?.currency ?? data.currency
                          )}
                        </span>
                        <Button size="sm" variant="success" onClick={() => setCollectiveOpen(true)}>
                          Settle Selected
                        </Button>
                      </>
                    )}
                    {selectedTheyOweIds.length > 0 && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={sendReminder.isPending}
                        onClick={() => sendReminder.mutate(selectedTheyOweIds)}
                      >
                        <Bell className="w-3.5 h-3.5" /> Send Reminder ({selectedTheyOweIds.length})
                      </Button>
                    )}
                  </div>
                )}
              </div>
            )}

            {data.expenses.length === 0 ? (
              <Card className="p-8 text-center text-sm text-slate-500">
                No shared expenses with {data.friend.name} yet.
              </Card>
            ) : (
              data.expenses.map((exp) => {
                const canSelect = exp.youOweMinor > 0 || exp.theyOweYouMinor > 0;
                const checked = selectedIds.includes(exp._id);
                return (
                  <Card
                    key={exp._id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3">
                      {canSelect && (
                        <input
                          type="checkbox"
                          className="mt-1.5"
                          checked={checked}
                          onChange={(e) => {
                            setSelectedIds(
                              e.target.checked
                                ? [...selectedIds, exp._id]
                                : selectedIds.filter((id) => id !== exp._id)
                            );
                          }}
                        />
                      )}
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            href={`/expenses/${exp._id}`}
                            className="font-semibold hover:text-indigo-600"
                          >
                            {exp.title}
                          </Link>
                          <Badge variant="indigo">
                            {exp.groupId?.isDirect ? '1-on-1' : exp.groupId?.name}
                          </Badge>
                          <Badge variant="neutral">{exp.categoryName}</Badge>
                          <Badge
                            variant={
                              exp.settlementStatus === 'fully_paid'
                                ? 'success'
                                : exp.settlementStatus === 'partially_paid'
                                ? 'warning'
                                : exp.settlementStatus === 'pending_confirmation'
                                ? 'indigo'
                                : 'danger'
                            }
                          >
                            {exp.settlementStatus.replace('_', ' ')}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500 mt-1">
                          {formatDate(exp.expenseDate)} &bull; Total:{' '}
                          {formatCurrency(exp.totalAmountMinor, exp.currency)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="text-right text-xs">
                        {exp.youOweMinor > 0 && (
                          <p className="font-bold text-red-600">
                            You owe {formatCurrency(exp.youOweMinor, exp.currency)}
                          </p>
                        )}
                        {exp.theyOweYouMinor > 0 && (
                          <p className="font-bold text-emerald-600">
                            Owes you {formatCurrency(exp.theyOweYouMinor, exp.currency)}
                          </p>
                        )}
                        {exp.youOweMinor === 0 && exp.theyOweYouMinor === 0 && (
                          <p className="text-slate-400">No balance</p>
                        )}
                      </div>
                      {exp.youOweMinor > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setIndividualModal(exp);
                            setIndividualAmountMajor(
                              String(toMajorUnits(exp.youOweMinor, exp.currency))
                            );
                          }}
                        >
                          Settle / Partial
                        </Button>
                      )}
                      {exp.theyOweYouMinor > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={sendReminder.isPending}
                          onClick={() => sendReminder.mutate([exp._id])}
                        >
                          <Bell className="w-3.5 h-3.5" /> Remind
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        )}

        {/* Settlements Tab */}
        {tab === 'settlements' && (
          <div className="space-y-3">
            {data.settlements.length === 0 ? (
              <Card className="p-8 text-center text-sm text-slate-500">
                No settlement transactions between you and {data.friend.name} yet.
              </Card>
            ) : (
              data.settlements.map((tx) => {
                const isRecipient = tx.recipientId?._id === user?.id;
                const canCancel =
                  tx.status === 'pending' &&
                  (tx.payerId?._id === user?.id || tx.recipientId?._id === user?.id);
                return (
                  <Card
                    key={tx._id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm">
                          {tx.payerId?.name} &rarr; {tx.recipientId?.name}
                        </span>
                        <Badge variant="indigo">
                          {tx.groupId?.isDirect ? '1-on-1' : tx.groupId?.name}
                        </Badge>
                        <Badge
                          variant={
                            tx.status === 'confirmed'
                              ? 'success'
                              : tx.status === 'cancelled'
                              ? 'neutral'
                              : 'warning'
                          }
                        >
                          {tx.status}
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {formatDate(tx.paymentDate)} &bull; {tx.paymentMethod.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">
                        {formatCurrency(tx.totalAmountMinor, tx.currency)}
                      </span>
                      {tx.status === 'pending' && isRecipient && (
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => confirmSettlement.mutate(tx._id)}
                        >
                          <Check className="w-3.5 h-3.5" /> Confirm
                        </Button>
                      )}
                      {canCancel && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => cancelSettlement.mutate(tx._id)}
                        >
                          <X className="w-3.5 h-3.5" /> Cancel
                        </Button>
                      )}
                    </div>
                  </Card>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Add 1-on-1 Expense Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={`Add 1-on-1 Expense with ${data.friend.name}`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addDirectExpense.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-sm font-medium mb-1">Title</label>
            <Input
              required
              value={expTitle}
              onChange={(e) => setExpTitle(e.target.value)}
              placeholder="e.g., Coffee or Movie Tickets"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Amount ({data.currency})</label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={expAmountMajor}
                onChange={(e) => setExpAmountMajor(e.target.value)}
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <Select value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
                <option value="Food">Food</option>
                <option value="Transport">Transport</option>
                <option value="Entertainment">Entertainment</option>
                <option value="Shopping">Shopping</option>
                <option value="Miscellaneous">Miscellaneous</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Paid By</label>
            <Select
              value={expPayer}
              onChange={(e) => setExpPayer(e.target.value as 'me' | 'friend')}
            >
              <option value="me">You ({user?.name})</option>
              <option value="friend">{data.friend.name}</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={addDirectExpense.isPending}>
              Save Expense
            </Button>
          </div>
        </form>
      </Modal>

      {/* Individual Expense Settle / Partial Modal */}
      <Modal
        open={Boolean(individualModal)}
        onClose={() => setIndividualModal(null)}
        title={`Settle: ${individualModal?.title ?? ''}`}
      >
        {individualModal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              settleIndividual.mutate();
            }}
            className="space-y-4"
          >
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-sm flex justify-between">
              <span className="text-slate-500">Outstanding Owed</span>
              <strong className="text-red-600">
                {formatCurrency(individualModal.youOweMinor, individualModal.currency)}
              </strong>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Amount ({individualModal.currency})
              </label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                max={toMajorUnits(individualModal.youOweMinor, individualModal.currency)}
                required
                value={individualAmountMajor}
                onChange={(e) => setIndividualAmountMajor(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
              >
                <option value="upi">UPI</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="other">Other</option>
              </Select>
              <Input
                placeholder="Reference # (optional)"
                value={paymentRef}
                onChange={(e) => setPaymentRef(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setIndividualModal(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={settleIndividual.isPending}>
                Record Payment
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Collective Settle Selected Modal */}
      <Modal
        open={collectiveOpen}
        onClose={() => setCollectiveOpen(false)}
        title={`Settle ${selectedIds.length} Selected Expenses`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            settleCollective.mutate();
          }}
          className="space-y-4"
        >
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 text-sm space-y-1">
            {selectedExpenses.map((e) => (
              <div key={e._id} className="flex justify-between text-xs">
                <span>
                  {e.title} ({e.groupId?.isDirect ? '1-on-1' : e.groupId?.name})
                </span>
                <span className="font-medium">
                  {formatCurrency(e.youOweMinor, e.currency)}
                </span>
              </div>
            ))}
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex justify-between font-bold">
              <span>Total</span>
              <span>
                {formatCurrency(
                  selectedTotalMinor,
                  selectedExpenses[0]?.currency ?? data.currency
                )}
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
            >
              <option value="upi">UPI</option>
              <option value="bank_transfer">Bank Transfer</option>
              <option value="cash">Cash</option>
              <option value="other">Other</option>
            </Select>
            <Input
              placeholder="Reference # (optional)"
              value={paymentRef}
              onChange={(e) => setPaymentRef(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCollectiveOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={settleCollective.isPending}>
              Record Collective Settlement
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
