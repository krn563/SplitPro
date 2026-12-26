'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Copy, ExternalLink, MessageSquare, Trash2 } from 'lucide-react';
import { Badge, Button, Input, Modal } from '@/components/ui/primitives';
import { AvatarBadge, CategoryIcon } from '@/components/ui/CategoryIcon';
import { Skeleton } from '@/components/ui/Skeleton';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

interface ExpenseDetailModalProps {
  expenseId: string | null;
  onClose: () => void;
}

export function ExpenseDetailModal({ expenseId, onClose }: ExpenseDetailModalProps) {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const [commentText, setCommentText] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['expense-detail', expenseId],
    queryFn: () =>
      apiFetch<{
        expense: {
          _id: string;
          title: string;
          description?: string;
          totalAmountMinor: number;
          currency: CurrencyCode;
          categoryName: string;
          expenseDate: string;
          splitType: string;
          settlementStatus: string;
          settledAmountMinor: number;
          groupId: { _id: string; name: string };
          createdBy?: { _id: string; name: string };
          payerAllocations: Array<{ userId: { _id: string; name: string }; amountMinor: number }>;
          participantAllocations: Array<{
            userId: { _id: string; name: string };
            amountMinor: number;
            settledAmountMinor: number;
          }>;
        };
        debts: Array<{
          debtorId: string;
          creditorId: string;
          originalDebtMinor: number;
          confirmedPaidMinor: number;
          pendingPaidMinor: number;
          remainingMinor: number;
        }>;
        allocations: Array<{
          _id: string;
          amountMinor: number;
          status: string;
          createdAt: string;
          payerId: { name: string };
          recipientId: { name: string };
        }>;
      }>(`/api/expenses/${expenseId}`),
    enabled: Boolean(expenseId),
  });

  const groupId = data?.expense?.groupId?._id;

  const { data: commentsData } = useQuery({
    queryKey: ['expense-comments', expenseId],
    queryFn: () =>
      apiFetch<{
        comments: Array<{
          _id: string;
          content: string;
          createdAt: string;
          userId: { name: string };
        }>;
      }>(`/api/comments?entityType=expense&entityId=${expenseId}&groupId=${groupId}`),
    enabled: Boolean(expenseId && groupId),
  });

  const addComment = useMutation({
    mutationFn: () =>
      apiFetch('/api/comments', {
        method: 'POST',
        body: JSON.stringify({
          entityType: 'expense',
          entityId: expenseId,
          groupId,
          content: commentText,
        }),
      }),
    onSuccess: () => {
      setCommentText('');
      qc.invalidateQueries({ queryKey: ['expense-comments', expenseId] });
      toast('Comment posted', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const duplicateExpense = useMutation({
    mutationFn: () => apiFetch(`/api/expenses/${expenseId}/duplicate`, { method: 'POST' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['group-expenses'] });
      qc.invalidateQueries({ queryKey: ['all-expenses'] });
      toast('Expense duplicated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const sendReminder = useMutation({
    mutationFn: () =>
      apiFetch<{ sentCount: number; pushSentCount?: number; pushErrors?: string[] }>(
        '/api/reminders/send',
        {
          method: 'POST',
          body: JSON.stringify({ expenseIds: [expenseId] }),
        }
      ),
    onSuccess: (res) => {
      if ((res.pushSentCount ?? 0) > 0) {
        toast(
          `Reminder & push sent (${res.pushSentCount} device${res.pushSentCount === 1 ? '' : 's'})!`,
          'success'
        );
      } else {
        const reason =
          res.pushErrors?.[0] || 'recipients have not enabled push notifications in Settings';
        toast(`In-app reminder sent (no push: ${reason})`, 'info');
      }
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const deleteExpense = useMutation({
    mutationFn: () => apiFetch(`/api/expenses/${expenseId}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['group-expenses'] });
      qc.invalidateQueries({ queryKey: ['group-balances'] });
      qc.invalidateQueries({ queryKey: ['group-outstanding'] });
      qc.invalidateQueries({ queryKey: ['friend-detail'] });
      qc.invalidateQueries({ queryKey: ['all-expenses'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      toast('Expense deleted', 'info');
      onClose();
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const exp = data?.expense;
  const debts = data?.debts ?? [];
  const totalDebt = debts.reduce((s, d) => s + d.originalDebtMinor, 0);
  const confirmed = debts.reduce((s, d) => s + d.confirmedPaidMinor, 0);
  const pendingTotal = debts.reduce((s, d) => s + d.pendingPaidMinor, 0);
  const pct = totalDebt > 0 ? Math.min(100, Math.round((confirmed / totalDebt) * 100)) : 100;

  // Compute current user's personal status if they owe on this expense, else live overall status
  const myDebtsOnExp = debts.filter((d) => d.debtorId === user?.id);
  const myOrig = myDebtsOnExp.reduce((s, d) => s + d.originalDebtMinor, 0);
  const myConf = myDebtsOnExp.reduce((s, d) => s + d.confirmedPaidMinor, 0);
  const myPend = myDebtsOnExp.reduce((s, d) => s + d.pendingPaidMinor, 0);
  const myAvail = myDebtsOnExp.reduce(
    (s, d) =>
      s + Math.max(0, d.originalDebtMinor - d.confirmedPaidMinor - d.pendingPaidMinor),
    0
  );

  let displayStatus: string = exp?.settlementStatus ?? 'unpaid';
  if (myDebtsOnExp.length > 0) {
    if (myAvail <= 0 && myConf >= myOrig) displayStatus = 'fully_paid';
    else if (myAvail <= 0 && myPend > 0) displayStatus = 'pending_confirmation';
    else if (myConf > 0 || myPend > 0) displayStatus = 'partially_paid';
    else displayStatus = 'unpaid';
  } else if (totalDebt > 0) {
    if (confirmed >= totalDebt) displayStatus = 'fully_paid';
    else if (pendingTotal > 0 && confirmed + pendingTotal >= totalDebt)
      displayStatus = 'pending_confirmation';
    else if (confirmed > 0 || pendingTotal > 0) displayStatus = 'partially_paid';
    else displayStatus = 'unpaid';
  }

  return (
    <Modal
      open={Boolean(expenseId)}
      onClose={onClose}
      title={exp?.title ?? 'Expense Details'}
      maxWidth="max-w-2xl"
    >
      {isLoading || !exp ? (
        <div className="space-y-4 py-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Skeleton className="w-11 h-11 rounded-2xl" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-36" />
                <Skeleton className="h-3 w-48" />
              </div>
            </div>
            <Skeleton className="h-7 w-20" />
          </div>
          <Skeleton className="h-16 w-full rounded-xl" />
          <div className="grid sm:grid-cols-2 gap-3">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Header Meta */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <CategoryIcon category={exp.categoryName} size="lg" />
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="indigo">{exp.categoryName}</Badge>
                  <Badge
                    variant={
                      displayStatus === 'fully_paid'
                        ? 'success'
                        : displayStatus === 'partially_paid'
                          ? 'warning'
                          : displayStatus === 'pending_confirmation'
                            ? 'indigo'
                            : 'danger'
                    }
                  >
                    {displayStatus.replace('_', ' ')}
                  </Badge>
                  {exp.groupId?.name && <Badge variant="neutral">{exp.groupId.name}</Badge>}
                </div>
                <p className="text-xs text-slate-500 mt-1.5">
                  {formatDateTime(exp.expenseDate)} &bull; Split: {exp.splitType}
                  {exp.createdBy?.name ? ` • Added by ${exp.createdBy.name}` : ''}
                </p>
                {exp.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {exp.description}
                  </p>
                )}
              </div>
            </div>

            <div className="text-right">
              <p className="text-xl font-bold">
                {formatCurrency(exp.totalAmountMinor, exp.currency)}
              </p>
              <Link
                href={`/expenses/${exp._id}`}
                onClick={onClose}
                className="inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline mt-0.5"
              >
                Full Page <ExternalLink className="w-3 h-3" />
              </Link>
            </div>
          </div>

          {/* Settlement Progress */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">
                Settlement Progress
              </span>
              <span className="font-bold text-indigo-600 dark:text-indigo-400">{pct}% Settled</span>
            </div>
            <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>Total: {formatCurrency(exp.totalAmountMinor, exp.currency)}</span>
              <span>Confirmed Paid: {formatCurrency(confirmed, exp.currency)}</span>
            </div>
          </div>

          {/* Payers & Participants */}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Paid By
              </h4>
              <div className="space-y-2">
                {exp.payerAllocations.map((p, i) => (
                  <div key={i} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 min-w-0">
                      <AvatarBadge name={p.userId?.name ?? 'M'} size="sm" />
                      <span className="truncate">{p.userId?.name ?? 'Member'}</span>
                    </span>
                    <span className="font-semibold shrink-0">
                      {formatCurrency(p.amountMinor, exp.currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Participant Shares
              </h4>
              <div className="space-y-2">
                {exp.participantAllocations.map((p, i) => {
                  const uid = p.userId?._id;
                  const uDebts = debts.filter((d) => d.debtorId === uid);
                  const uOrig = uDebts.reduce((s, d) => s + d.originalDebtMinor, 0);
                  const uConf = uDebts.reduce((s, d) => s + d.confirmedPaidMinor, 0);
                  const uPend = uDebts.reduce((s, d) => s + d.pendingPaidMinor, 0);
                  const uAvail = uDebts.reduce(
                    (s, d) =>
                      s + Math.max(0, d.originalDebtMinor - d.confirmedPaidMinor - d.pendingPaidMinor),
                    0
                  );
                  const isPayer = exp.payerAllocations.some((pa) => pa.userId?._id === uid);

                  let statusLabel = '';
                  let statusVariant: 'success' | 'warning' | 'indigo' | 'danger' | 'neutral' =
                    'neutral';
                  if (uDebts.length === 0) {
                    statusLabel = isPayer ? 'Payer' : 'Settled';
                    statusVariant = 'success';
                  } else if (uAvail <= 0 && uConf >= uOrig) {
                    statusLabel = 'Paid';
                    statusVariant = 'success';
                  } else if (uAvail <= 0 && uPend > 0) {
                    statusLabel = 'Pending';
                    statusVariant = 'indigo';
                  } else if (uConf > 0 || uPend > 0) {
                    statusLabel = 'Partial';
                    statusVariant = 'warning';
                  } else {
                    statusLabel = 'Unpaid';
                    statusVariant = 'danger';
                  }

                  return (
                    <div key={i} className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-2 min-w-0">
                        <AvatarBadge name={p.userId?.name ?? 'M'} size="sm" />
                        <span className="truncate">{p.userId?.name ?? 'Member'}</span>
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge variant={statusVariant} className="text-[10px] px-2 py-0">
                          {statusLabel}
                        </Badge>
                        <span className="font-semibold">
                          {formatCurrency(p.amountMinor, exp.currency)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Payment History */}
          {(data?.allocations ?? []).length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Payment History
              </h4>
              <div className="space-y-1.5">
                {data.allocations.map((a) => (
                  <div
                    key={a._id}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs"
                  >
                    <div>
                      <span className="font-medium">
                        {a.payerId?.name} &rarr; {a.recipientId?.name}
                      </span>
                      <span className="text-slate-400 ml-2">{formatDate(a.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">
                        {formatCurrency(a.amountMinor, exp.currency)}
                      </span>
                      <Badge
                        variant={
                          a.status === 'confirmed'
                            ? 'success'
                            : a.status === 'cancelled'
                              ? 'neutral'
                              : 'warning'
                        }
                      >
                        {a.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Comments */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-indigo-500" /> Discussion
            </h4>
            {(commentsData?.comments ?? []).length > 0 && (
              <div className="space-y-1.5 max-h-32 overflow-y-auto">
                {commentsData?.comments.map((c) => (
                  <div
                    key={c._id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs"
                  >
                    <div className="flex justify-between">
                      <span className="font-semibold">{c.userId?.name}</span>
                      <span className="text-[11px] text-slate-400">{formatDate(c.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 text-slate-700 dark:text-slate-300">{c.content}</p>
                  </div>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (commentText.trim()) addComment.mutate();
              }}
              className="flex gap-2"
            >
              <Input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Write a comment..."
                className="h-9 text-xs"
              />
              <Button type="submit" size="sm" disabled={addComment.isPending}>
                Post
              </Button>
            </form>
          </div>

          {/* Actions Footer */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              {exp.settlementStatus !== 'fully_paid' && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={sendReminder.isPending}
                  onClick={() => sendReminder.mutate()}
                >
                  <Bell className="w-3.5 h-3.5" /> Send Reminder
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                disabled={duplicateExpense.isPending}
                onClick={() => duplicateExpense.mutate()}
              >
                <Copy className="w-3.5 h-3.5" /> Duplicate
              </Button>
              {exp.createdBy?._id === user?.id && exp.settlementStatus === 'unpaid' && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={deleteExpense.isPending}
                  onClick={() => deleteExpense.mutate()}
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </Button>
              )}
            </div>
            <Button size="sm" variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
