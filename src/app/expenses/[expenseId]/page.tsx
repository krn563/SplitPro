'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bell, CalendarClock, Copy, MessageSquare, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, Input, Modal } from '@/components/ui/primitives';
import { DateTime12hInput } from '@/components/ui/DateTime12hInput';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

export default function ExpenseDetailPage() {
  const { expenseId } = useParams<{ expenseId: string }>();
  const router = useRouter();
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const [commentText, setCommentText] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editDateOpen, setEditDateOpen] = useState(false);
  const [editDateIso, setEditDateIso] = useState('');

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
    enabled: Boolean(groupId),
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
  });

  const duplicateExpense = useMutation({
    mutationFn: () => apiFetch(`/api/expenses/${expenseId}/duplicate`, { method: 'POST' }),
    onSuccess: () => toast('Expense duplicated!', 'success'),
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
        const reason = res.pushErrors?.[0] || 'recipients have not enabled push notifications in Settings';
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
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      toast('Expense deleted', 'info');
      router.push(groupId ? `/groups/${groupId}` : '/expenses');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const updateDate = useMutation({
    mutationFn: () =>
      apiFetch(`/api/expenses/${expenseId}`, {
        method: 'PATCH',
        body: JSON.stringify({ expenseDate: editDateIso }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expense-detail', expenseId] });
      qc.invalidateQueries({ queryKey: ['group-expenses'] });
      qc.invalidateQueries({ queryKey: ['all-expenses'] });
      qc.invalidateQueries({ queryKey: ['friend-detail'] });
      setEditDateOpen(false);
      toast('Expense date & time updated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  if (isLoading || !data) {
    return (
      <AppShell>
        <div className="p-8 text-center text-slate-500">Loading expense details...</div>
        <Modal
        open={editDateOpen}
        onClose={() => setEditDateOpen(false)}
        title="Modify Expense Date & Time"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateDate.mutate();
          }}
          className="space-y-4"
        >
          <DateTime12hInput value={editDateIso} onChange={setEditDateIso} defaultCalendarOpen />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditDateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateDate.isPending}>
              {updateDate.isPending ? 'Saving...' : 'Update Date'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
    );
  }

  const exp = data.expense;
  const totalDebt = data.debts.reduce((s, d) => s + d.originalDebtMinor, 0);
  const confirmed = data.debts.reduce((s, d) => s + d.confirmedPaidMinor, 0);
  const pct = totalDebt > 0 ? Math.min(100, Math.round((confirmed / totalDebt) * 100)) : 100;

  return (
    <AppShell>
      <div className="space-y-6 max-w-4xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <Link
              href={`/groups/${exp.groupId._id}`}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-600 mb-2"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back to {exp.groupId.name}
            </Link>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold">{exp.title}</h1>
              <Badge variant="indigo">{exp.categoryName}</Badge>
              <Badge
                variant={
                  exp.settlementStatus === 'fully_paid'
                    ? 'success'
                    : exp.settlementStatus === 'partially_paid'
                    ? 'warning'
                    : 'danger'
                }
              >
                {exp.settlementStatus.replace('_', ' ')}
              </Badge>
            </div>
            <p className="text-sm text-slate-500 mt-1 flex items-center gap-2 flex-wrap">
              <span>{formatDateTime(exp.expenseDate)}</span>
              <button
                type="button"
                onClick={() => {
                  setEditDateIso(new Date(exp.expenseDate).toISOString());
                  setEditDateOpen(true);
                }}
                className="inline-flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" /> Edit Date
              </button>
              <span>&bull; Split method: {exp.splitType}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {exp.settlementStatus !== 'fully_paid' && (
              <Button
                variant="outline"
                disabled={sendReminder.isPending}
                onClick={() => sendReminder.mutate()}
              >
                <Bell className="w-4 h-4" /> Send Reminder
              </Button>
            )}
            <Button variant="outline" onClick={() => duplicateExpense.mutate()}>
              <Copy className="w-4 h-4" /> Duplicate
            </Button>
            {exp.createdBy?._id === user?.id && (
              <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                <Trash2 className="w-4 h-4" /> Delete
              </Button>
            )}
          </div>
        </div>

        {/* Settlement Progress */}
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">Expense Settlement Progress</span>
            <span className="text-sm font-bold text-indigo-600">{pct}% Settled</span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex justify-between text-xs text-slate-500">
            <span>Total: {formatCurrency(exp.totalAmountMinor, exp.currency)}</span>
            <span>Confirmed Paid: {formatCurrency(confirmed, exp.currency)}</span>
          </div>
        </Card>

        <div className="grid md:grid-cols-2 gap-6">
          <Card className="p-5">
            <h3 className="font-semibold mb-3">Paid By</h3>
            <div className="space-y-2 text-sm">
              {exp.payerAllocations.map((p, i) => (
                <div key={i} className="flex justify-between">
                  <span>{p.userId?.name}</span>
                  <span className="font-semibold">
                    {formatCurrency(p.amountMinor, exp.currency)}
                  </span>
                </div>
              ))}
            </div>
          </Card>

          <Card className="p-5">
            <h3 className="font-semibold mb-3">Participant Shares</h3>
            <div className="space-y-2 text-sm">
              {exp.participantAllocations.map((p, i) => (
                <div key={i} className="flex justify-between">
                  <span>{p.userId?.name}</span>
                  <span className="font-semibold">
                    {formatCurrency(p.amountMinor, exp.currency)}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        {/* Payment Allocation History */}
        <Card className="p-5">
          <h3 className="font-semibold mb-3">Payment &amp; Allocation History</h3>
          {data.allocations.length === 0 ? (
            <p className="text-sm text-slate-500">No payments recorded for this expense yet.</p>
          ) : (
            <div className="space-y-2">
              {data.allocations.map((a) => (
                <div
                  key={a._id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex items-center justify-between text-sm"
                >
                  <div>
                    <span className="font-medium">
                      {a.payerId?.name} &rarr; {a.recipientId?.name}
                    </span>
                    <p className="text-xs text-slate-500">{formatDate(a.createdAt)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">
                      {formatCurrency(a.amountMinor, exp.currency)}
                    </span>
                    <Badge variant={a.status === 'confirmed' ? 'success' : 'warning'}>
                      {a.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Comments */}
        <Card className="p-5 space-y-4">
          <h3 className="font-semibold flex items-center gap-2">
            <MessageSquare className="w-4 h-4" /> Discussion
          </h3>
          <div className="space-y-2">
            {(commentsData?.comments ?? []).map((c) => (
              <div key={c._id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-sm">
                <div className="flex justify-between text-xs text-slate-500 mb-1">
                  <strong className="text-slate-900 dark:text-slate-100">{c.userId?.name}</strong>
                  <span>{formatDate(c.createdAt)}</span>
                </div>
                <p>{c.content}</p>
              </div>
            ))}
          </div>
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
            />
            <Button type="submit" disabled={addComment.isPending}>
              Post
            </Button>
          </form>
        </Card>
      </div>

      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete Expense">
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Are you sure you want to delete <strong>{exp.title}</strong>? Group balances will be
            recalculated automatically.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              disabled={deleteExpense.isPending}
              onClick={() => deleteExpense.mutate()}
            >
              {deleteExpense.isPending ? 'Deleting...' : 'Confirm Delete'}
            </Button>
          </div>
        </div>
      </Modal>
      <Modal
        open={editDateOpen}
        onClose={() => setEditDateOpen(false)}
        title="Modify Expense Date & Time"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateDate.mutate();
          }}
          className="space-y-4"
        >
          <DateTime12hInput value={editDateIso} onChange={setEditDateIso} defaultCalendarOpen />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditDateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={updateDate.isPending}>
              {updateDate.isPending ? 'Saving...' : 'Update Date'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
