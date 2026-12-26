'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bell, CalendarClock, Check, Layers, MessageCircle, Plus, X } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, Input, Modal, Select } from '@/components/ui/primitives';
import { DateTime12hInput } from '@/components/ui/DateTime12hInput';
import {
  TimeFrameFilterBar,
  isWithinDateRange,
  matchesDirectionFilters,
  type ExpenseDirectionFilter,
  type ExpenseStatusFilter,
} from '@/components/ui/TimeFrameFilterBar';
import { AvatarBadge, CategoryIcon } from '@/components/ui/CategoryIcon';
import { DetailHeroSkeleton } from '@/components/ui/Skeleton';
import { UpiPayBox } from '@/components/settlement/UpiPayBox';
import { WhatsAppSummaryModal } from '@/components/settlement/WhatsAppSummaryModal';
import { ExpenseDetailModal } from '@/components/expense/ExpenseDetailModal';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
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
  friend: { id: string; name: string; username: string; email: string; upiId?: string };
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
  const router = useRouter();
  const { user, toast } = useApp();
  const qc = useQueryClient();

  const [tab, setTab] = useState<'expenses' | 'settlements'>('expenses');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [collectiveOpen, setCollectiveOpen] = useState(false);
  const [whatsappOpen, setWhatsappOpen] = useState(false);
  const [detailExpenseId, setDetailExpenseId] = useState<string | null>(null);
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
  const [expSplitMode, setExpSplitMode] = useState<'equal' | 'full' | 'unequal'>('equal');
  const [expMyShareMajor, setExpMyShareMajor] = useState('');
  const [expFriendShareMajor, setExpFriendShareMajor] = useState('');
  const [expDateIso, setExpDateIso] = useState(() => new Date().toISOString());

  // Edit Date modal state
  const [editDateTarget, setEditDateTarget] = useState<FriendExpenseItem | null>(null);
  const [editDateIso, setEditDateIso] = useState('');

  // Time frame & direction filter state
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [directionFilters, setDirectionFilters] = useState<ExpenseDirectionFilter[]>([]);
  const [statusFilters, setStatusFilters] = useState<ExpenseStatusFilter[]>([]);
  const [categoryFilters, setCategoryFilters] = useState<string[]>([]);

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

      let splitType: SplitType = 'equal';
      let unequalAmountsMinor: Record<string, number> | undefined;

      if (expSplitMode === 'full') {
        splitType = 'unequal';
        unequalAmountsMinor =
          expPayer === 'me'
            ? { [user.id]: 0, [data.friend.id]: totalAmountMinor }
            : { [user.id]: totalAmountMinor, [data.friend.id]: 0 };
      } else if (expSplitMode === 'unequal') {
        splitType = 'unequal';
        const myMinor = toMinorUnits(Number(expMyShareMajor || 0), data.currency);
        const friendMinor = toMinorUnits(Number(expFriendShareMajor || 0), data.currency);
        if (myMinor + friendMinor !== totalAmountMinor) {
          throw new Error('Your share and friend share must equal the total amount');
        }
        unequalAmountsMinor = { [user.id]: myMinor, [data.friend.id]: friendMinor };
      }

      return apiFetch('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          groupId: data.directGroupId,
          title: expTitle,
          totalAmountMinor,
          currency: data.currency,
          expenseDate: expDateIso,
          categoryName: expCategory,
          splitType,
          payerAllocations: [{ userId: payerId, amountMinor: totalAmountMinor }],
          participantIds: [user.id, data.friend.id],
          unequalAmountsMinor,
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setAddOpen(false);
      setExpTitle('');
      setExpAmountMajor('');
      setExpSplitMode('equal');
      setExpMyShareMajor('');
      setExpFriendShareMajor('');
      setExpDateIso(new Date().toISOString());
      toast('1-on-1 expense added!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const updateExpenseDate = useMutation({
    mutationFn: () => {
      if (!editDateTarget) throw new Error('No expense selected');
      return apiFetch(`/api/expenses/${editDateTarget._id}`, {
        method: 'PATCH',
        body: JSON.stringify({ expenseDate: editDateIso }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setEditDateTarget(null);
      toast('Expense date & time updated!', 'success');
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

  const availableFriendCategories = useMemo(
    () => Array.from(new Set((data?.expenses ?? []).map((e) => e.categoryName))).sort(),
    [data?.expenses]
  );

  const filteredExpenses = useMemo(
    () =>
      (data?.expenses ?? []).filter(
        (e) =>
          isWithinDateRange(e.expenseDate, fromDate, toDate) &&
          (statusFilters.length === 0 ||
            statusFilters.includes(e.settlementStatus as ExpenseStatusFilter)) &&
          (categoryFilters.length === 0 || categoryFilters.includes(e.categoryName)) &&
          matchesDirectionFilters(
            {
              youOwe: e.youOweMinor > 0,
              owedToYou: e.theyOweYouMinor > 0,
              isSettled:
                e.settlementStatus === 'fully_paid' ||
                (e.youOweMinor === 0 && e.theyOweYouMinor === 0),
            },
            directionFilters
          )
      ),
    [data?.expenses, fromDate, toDate, directionFilters, statusFilters, categoryFilters]
  );

  const rangeTotalSpendMinor = useMemo(
    () => filteredExpenses.reduce((s, e) => s + e.totalAmountMinor, 0),
    [filteredExpenses]
  );

  const rangeYouOweMinor = useMemo(
    () => filteredExpenses.reduce((s, e) => s + e.youOweMinor, 0),
    [filteredExpenses]
  );

  const rangeTheyOweYouMinor = useMemo(
    () => filteredExpenses.reduce((s, e) => s + e.theyOweYouMinor, 0),
    [filteredExpenses]
  );

  const rangeOwedIds = useMemo(
    () => filteredExpenses.filter((e) => e.youOweMinor > 0).map((e) => e._id),
    [filteredExpenses]
  );

  const allOwedIds = useMemo(
    () => filteredExpenses.filter((e) => e.youOweMinor > 0).map((e) => e._id),
    [filteredExpenses]
  );

  const allTheyOweIds = useMemo(
    () => filteredExpenses.filter((e) => e.theyOweYouMinor > 0).map((e) => e._id),
    [filteredExpenses]
  );

  const allSelectableIds = useMemo(
    () =>
      filteredExpenses
        .filter((e) => e.youOweMinor > 0 || e.theyOweYouMinor > 0)
        .map((e) => e._id),
    [filteredExpenses]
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

  const whatsappSummaryText = useMemo(() => {
    if (!data) return '';
    const net = data.summary.netBalanceMinor;
    const netLine =
      net > 0
        ? `${data.friend.name} owes ${user?.name ?? 'You'} ${formatCurrency(net, data.currency)}`
        : net < 0
          ? `${user?.name ?? 'You'} owes ${data.friend.name} ${formatCurrency(Math.abs(net), data.currency)}`
          : 'All balances are settled! 🎉';

    const lines: string[] = [
      `*SplitPro Summary — ${user?.name ?? 'You'} & ${data.friend.name}*`,
      '',
      `• *Status:* ${netLine}`,
    ];

    if (net > 0 && user?.upiId) {
      lines.push(`• *Pay via UPI:* ${user.upiId}`);
    } else if (net < 0 && data.friend.upiId) {
      lines.push(`• *${data.friend.name}'s UPI:* ${data.friend.upiId}`);
    }

    const activeSources = breakdownBySource.filter((s) => s.netMinor !== 0);
    if (activeSources.length > 0) {
      lines.push('', '*Breakdown:*');
      for (const s of activeSources) {
        lines.push(`• ${s.name}: ${formatCurrency(s.netMinor, s.currency, true)}`);
      }
    }

    const unsettled = data.expenses.filter((e) => e.youOweMinor > 0 || e.theyOweYouMinor > 0);
    if (unsettled.length > 0) {
      lines.push('', `*Unsettled Expenses (${unsettled.length}):*`);
      for (const e of unsettled.slice(0, 8)) {
        const owedText =
          e.theyOweYouMinor > 0
            ? `owes ${formatCurrency(e.theyOweYouMinor, e.currency)}`
            : `you owe ${formatCurrency(e.youOweMinor, e.currency)}`;
        lines.push(`• ${e.title} (${formatCurrency(e.totalAmountMinor, e.currency)}) — ${owedText}`);
      }
      if (unsettled.length > 8) {
        lines.push(`• ...and ${unsettled.length - 8} more`);
      }
    }

    return lines.join('\n');
  }, [data, user, breakdownBySource]);

  if (isLoading || !data) {
    return (
      <AppShell>
        <DetailHeroSkeleton />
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
            <div className="flex items-center gap-3">
              <AvatarBadge name={data.friend.name} size="lg" />
              <div>
                <h1 className="text-2xl font-bold">{data.friend.name}</h1>
                <p className="text-sm text-slate-500">
                  @{data.friend.username} &bull; All shared groups &amp; 1-on-1 expenses
                </p>
              </div>
            </div>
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
            <Button variant="outline" onClick={() => setWhatsappOpen(true)}>
              <MessageCircle className="w-4 h-4 text-emerald-600" /> WhatsApp Summary
            </Button>
            <Button
              onClick={() => {
                setExpDateIso(new Date().toISOString());
                setAddOpen(true);
              }}
            >
              <Plus className="w-4 h-4" /> Add 1-on-1 Expense
            </Button>
          </div>
        </div>

        {/* Immersive Balance Hero */}
        <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-teal-950 to-emerald-950 text-white p-5 sm:p-6 shadow-lg border border-teal-500/20">
          <div className="pointer-events-none absolute -top-14 -right-14 w-44 h-44 rounded-full bg-teal-400/20 blur-2xl" />
          <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-indigo-200/80 font-medium">
                Overall Net Balance
              </p>
              <p
                className={`text-3xl font-extrabold mt-1 ${
                  data.summary.netBalanceMinor > 0
                    ? 'text-emerald-300'
                    : data.summary.netBalanceMinor < 0
                    ? 'text-rose-300'
                    : 'text-slate-200'
                }`}
              >
                {data.summary.netBalanceMinor === 0
                  ? 'All Settled 🎉'
                  : formatCurrency(data.summary.netBalanceMinor, data.currency, true)}
              </p>
              <p className="text-xs text-indigo-200/75 mt-1">
                {data.summary.netBalanceMinor > 0
                  ? `${data.friend.name} owes you overall`
                  : data.summary.netBalanceMinor < 0
                  ? `You owe ${data.friend.name} overall`
                  : `You and ${data.friend.name} are even`}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <div className="px-4 py-2.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15">
                <p className="text-[11px] text-indigo-200">You Owe</p>
                <p className="text-base font-bold text-rose-300">
                  {formatCurrency(data.summary.totalYouOweMinor, data.currency)}
                </p>
              </div>
              <div className="px-4 py-2.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15">
                <p className="text-[11px] text-indigo-200">{data.friend.name} Owes You</p>
                <p className="text-base font-bold text-emerald-300">
                  {formatCurrency(data.summary.totalTheyOweYouMinor, data.currency)}
                </p>
              </div>
            </div>
          </div>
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
                ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            All Shared Expenses ({data.expenses.length})
          </button>
          <button
            onClick={() => setTab('settlements')}
            className={`px-4 py-2 rounded-xl text-sm font-medium cursor-pointer ${
              tab === 'settlements'
                ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            Settlements ({data.settlements.length})
          </button>
        </div>

        {/* Expenses List */}
        {tab === 'expenses' && (
          <div className="space-y-3">
            <TimeFrameFilterBar
              fromDate={fromDate}
              toDate={toDate}
              onFromChange={setFromDate}
              onToChange={setToDate}
              directionFilters={directionFilters}
              onDirectionFiltersChange={setDirectionFilters}
              statusFilters={statusFilters}
              onStatusFiltersChange={setStatusFilters}
              availableCategories={availableFriendCategories}
              categoryFilters={categoryFilters}
              onCategoryFiltersChange={setCategoryFilters}
              filteredCount={filteredExpenses.length}
              totalSpendMinor={rangeTotalSpendMinor}
              youOweMinor={rangeYouOweMinor}
              theyOweYouMinor={rangeTheyOweYouMinor}
              currency={data.currency}
              owedCount={rangeOwedIds.length}
              onSettleAllInRange={() => {
                setSelectedIds(rangeOwedIds);
                setCollectiveOpen(true);
              }}
            />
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

            {filteredExpenses.length === 0 ? (
              <Card className="p-8 text-center text-sm text-slate-500">
                {data.expenses.length === 0
                  ? `No shared expenses with ${data.friend.name} yet.`
                  : 'No expenses found in the selected time frame.'}
              </Card>
            ) : (
              filteredExpenses.map((exp) => {
                const canSelect = exp.youOweMinor > 0 || exp.theyOweYouMinor > 0;
                const checked = selectedIds.includes(exp._id);
                return (
                  <Card
                    key={exp._id}
                    onClick={() => setDetailExpenseId(exp._id)}
                    className="p-4 hover:border-indigo-400 hover:shadow-md transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3">
                      {canSelect && (
                        <input
                          type="checkbox"
                          className="mt-2.5"
                          checked={checked}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            setSelectedIds(
                              e.target.checked
                                ? [...selectedIds, exp._id]
                                : selectedIds.filter((id) => id !== exp._id)
                            );
                          }}
                        />
                      )}
                      <CategoryIcon category={exp.categoryName} className="mt-0.5" />
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold hover:text-indigo-600">
                            {exp.title}
                          </span>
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
                        <p className="text-xs text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
                          <span>
                            {formatDateTime(exp.expenseDate)} &bull; Total:{' '}
                            {formatCurrency(exp.totalAmountMinor, exp.currency)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditDateTarget(exp);
                              setEditDateIso(new Date(exp.expenseDate).toISOString());
                            }}
                            className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                            title="Edit expense date & time"
                          >
                            <CalendarClock className="w-3 h-3" /> Edit Date
                          </button>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 sm:gap-3">
                      <div className="text-left sm:text-right text-xs">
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
                          onClick={(e) => {
                            e.stopPropagation();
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
                          onClick={(e) => {
                            e.stopPropagation();
                            sendReminder.mutate([exp._id]);
                          }}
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
          <div>
            <label className="block text-sm font-medium mb-1">How to Split</label>
            <Select
              value={expSplitMode}
              onChange={(e) => setExpSplitMode(e.target.value as 'equal' | 'full' | 'unequal')}
            >
              <option value="equal">Split Equally (50/50)</option>
              <option value="full">
                {expPayer === 'me'
                  ? `Full on ${data.friend.name} (You gave / lent 100%)`
                  : `Full on You (Borrowed / Loan 100%)`}
              </option>
              <option value="unequal">Unequal / Custom Amounts</option>
            </Select>
            {expSplitMode === 'full' && (
              <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1">
                {expPayer === 'me'
                  ? `${data.friend.name} will owe you the entire amount.`
                  : `You will owe ${data.friend.name} the entire amount.`}
              </p>
            )}
          </div>
          {expSplitMode === 'unequal' && (
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div>
                <label className="block text-xs font-medium mb-1">Your Share ({data.currency})</label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={expMyShareMajor}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExpMyShareMajor(val);
                    const total = Number(expAmountMajor || 0);
                    const myNum = Number(val || 0);
                    if (total > 0 && myNum >= 0 && myNum <= total) {
                      setExpFriendShareMajor((total - myNum).toFixed(2));
                    }
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  {data.friend.name}&apos;s Share ({data.currency})
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={expFriendShareMajor}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExpFriendShareMajor(val);
                    const total = Number(expAmountMajor || 0);
                    const frNum = Number(val || 0);
                    if (total > 0 && frNum >= 0 && frNum <= total) {
                      setExpMyShareMajor((total - frNum).toFixed(2));
                    }
                  }}
                />
              </div>
            </div>
          )}
          <DateTime12hInput value={expDateIso} onChange={setExpDateIso} />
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
            {paymentMethod === 'upi' && (
              <UpiPayBox
                recipientName={data.friend.name}
                recipientUpiId={data.friend.upiId}
                amountMinor={toMinorUnits(Number(individualAmountMajor || 0), individualModal.currency)}
                currency={individualModal.currency}
                note={`SplitPro: ${individualModal.title}`}
              />
            )}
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
              <div key={e._id} className="flex justify-between text-xs gap-2">
                <span className="truncate">
                  {e.title}{' '}
                  <span className="text-slate-400">({formatDate(e.expenseDate)})</span>
                </span>
                <span className="font-medium shrink-0">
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
          {paymentMethod === 'upi' && (
            <UpiPayBox
              recipientName={data.friend.name}
              recipientUpiId={data.friend.upiId}
              amountMinor={selectedTotalMinor}
              currency={selectedExpenses[0]?.currency ?? data.currency}
              note={`SplitPro: ${selectedExpenses.length} expenses`}
            />
          )}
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
      <WhatsAppSummaryModal
        open={whatsappOpen}
        onClose={() => setWhatsappOpen(false)}
        title={`WhatsApp Summary — ${data.friend.name}`}
        initialText={whatsappSummaryText}
      />

      <Modal
        open={Boolean(editDateTarget)}
        onClose={() => setEditDateTarget(null)}
        title={`Modify Date — ${editDateTarget?.title ?? ''}`}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateExpenseDate.mutate();
          }}
          className="space-y-4"
        >
          <DateTime12hInput value={editDateIso} onChange={setEditDateIso} defaultCalendarOpen />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditDateTarget(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateExpenseDate.isPending}>
              {updateExpenseDate.isPending ? 'Saving...' : 'Update Date'}
            </Button>
          </div>
        </form>
      </Modal>
      <ExpenseDetailModal
        expenseId={detailExpenseId}
        onClose={() => setDetailExpenseId(null)}
      />
    </AppShell>
  );
}
