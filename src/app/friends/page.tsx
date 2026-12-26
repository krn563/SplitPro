'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, Plus, Receipt, UserCheck, UserPlus, X } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '@/components/ui/primitives';
import { AvatarBadge } from '@/components/ui/CategoryIcon';
import { ListSkeleton } from '@/components/ui/Skeleton';
import { DateTime12hInput } from '@/components/ui/DateTime12hInput';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency } from '@/lib/utils';
import { toMinorUnits } from '@/lib/currency';
import type { CurrencyCode } from '@/types';

interface FriendItem {
  friendshipId: string;
  directGroupId: string;
  currency: CurrencyCode;
  myBalanceMinor: number;
  expenseCount: number;
  friend: {
    id: string;
    name: string;
    username: string;
    email: string;
  };
}

interface IncomingRequest {
  friendshipId: string;
  requester: {
    _id: string;
    name: string;
    username: string;
    email: string;
  };
}

interface OutgoingRequest {
  friendshipId: string;
  recipient: {
    _id: string;
    name: string;
    username: string;
    email: string;
  };
}

interface PendingDirectExpense {
  _id: string;
  title: string;
  totalAmountMinor: number;
  currency: CurrencyCode;
  categoryName: string;
  createdBy: { name: string; username: string; email: string };
}

export default function FriendsPage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [identifier, setIdentifier] = useState('');

  // Direct expense with anyone (even before they are a friend)
  const [directOpen, setDirectOpen] = useState(false);
  const [directForm, setDirectForm] = useState({
    identifier: '',
    title: '',
    amountMajor: '',
    categoryName: 'Food',
    paidBy: 'me' as 'me' | 'them',
    splitType: 'equal' as 'equal' | 'full' | 'unequal',
    myShareMajor: '',
    themShareMajor: '',
    expenseDate: new Date().toISOString(),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['friends'],
    queryFn: () =>
      apiFetch<{
        friends: FriendItem[];
        incomingRequests: IncomingRequest[];
        outgoingRequests: OutgoingRequest[];
        pendingDirectExpenses: PendingDirectExpense[];
      }>('/api/friends'),
  });

  const sendRequest = useMutation({
    mutationFn: () =>
      apiFetch('/api/friends', {
        method: 'POST',
        body: JSON.stringify({ identifier }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['friends'] });
      setAddOpen(false);
      setIdentifier('');
      toast('Friend request sent!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const respondRequest = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'accept' | 'decline' }) =>
      apiFetch(`/api/friends/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['friends'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      toast(
        vars.action === 'accept' ? 'Friend added! You can now split expenses.' : 'Request declined',
        vars.action === 'accept' ? 'success' : 'info'
      );
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const createDirectExpense = useMutation({
    mutationFn: () => {
      const currency = user?.preferredCurrency ?? 'INR';
      const totalAmountMinor = toMinorUnits(Number(directForm.amountMajor), currency);
      const myShareMinor =
        directForm.splitType === 'unequal'
          ? toMinorUnits(Number(directForm.myShareMajor || 0), currency)
          : undefined;
      const themShareMinor =
        directForm.splitType === 'unequal'
          ? toMinorUnits(Number(directForm.themShareMajor || 0), currency)
          : undefined;

      if (
        directForm.splitType === 'unequal' &&
        (myShareMinor ?? 0) + (themShareMinor ?? 0) !== totalAmountMinor
      ) {
        throw new Error('Your share and their share must equal the total amount');
      }

      return apiFetch<{ requiresAcceptance: boolean }>('/api/friends/direct-expense', {
        method: 'POST',
        body: JSON.stringify({
          identifier: directForm.identifier,
          title: directForm.title,
          totalAmountMinor,
          currency,
          categoryName: directForm.categoryName,
          paidBy: directForm.paidBy,
          splitType: directForm.splitType,
          myShareMinor,
          themShareMinor,
          expenseDate: directForm.expenseDate,
        }),
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['friends'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      setDirectOpen(false);
      setDirectForm({
        identifier: '',
        title: '',
        amountMajor: '',
        categoryName: 'Food',
        paidBy: 'me',
        splitType: 'equal',
        myShareMajor: '',
        themShareMajor: '',
        expenseDate: new Date().toISOString(),
      });
      toast(
        res.requiresAcceptance
          ? 'Expense sent! Once they accept, they will be added to your Friends.'
          : 'Direct expense added!',
        'success'
      );
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const respondDirectExpense = useMutation({
    mutationFn: ({ expenseId, action }: { expenseId: string; action: 'accept' | 'decline' }) =>
      apiFetch(`/api/friends/direct-expense/${expenseId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['friends'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      toast(
        vars.action === 'accept'
          ? 'Expense accepted & added to your Friends!'
          : 'Expense declined',
        vars.action === 'accept' ? 'success' : 'info'
      );
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const incoming = data?.incomingRequests ?? [];
  const outgoing = data?.outgoingRequests ?? [];
  const friends = data?.friends ?? [];
  const pendingExpenses = data?.pendingDirectExpenses ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Friends</h1>
            <p className="text-sm text-slate-500">
              All group co-members &amp; 1-on-1 friends in one simplified place.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setAddOpen(true)}>
              <UserPlus className="w-4 h-4" /> Add Friend
            </Button>
            <Button onClick={() => setDirectOpen(true)}>
              <Plus className="w-4 h-4" /> Add Direct Expense
            </Button>
          </div>
        </div>

        {/* Pending Direct Expense Confirmations */}
        {pendingExpenses.length > 0 && (
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-amber-600 uppercase tracking-wider">
              Direct Expenses Awaiting Your Confirmation
            </h2>
            {pendingExpenses.map((exp) => (
              <Card
                key={exp._id}
                className="p-4 border-amber-200 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3">
                  <Receipt className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                  <div className="text-sm">
                    <p className="font-semibold">
                      {exp.title} — {formatCurrency(exp.totalAmountMinor, exp.currency)}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      Added by <strong>{exp.createdBy?.name}</strong> (@{exp.createdBy?.username})
                      &bull; Accepting adds them to your Friends
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={respondDirectExpense.isPending}
                    onClick={() =>
                      respondDirectExpense.mutate({ expenseId: exp._id, action: 'decline' })
                    }
                  >
                    <X className="w-3.5 h-3.5" /> Decline
                  </Button>
                  <Button
                    size="sm"
                    variant="success"
                    disabled={respondDirectExpense.isPending}
                    onClick={() =>
                      respondDirectExpense.mutate({ expenseId: exp._id, action: 'accept' })
                    }
                  >
                    <Check className="w-3.5 h-3.5" /> Accept &amp; Add Friend
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* Incoming Friend Requests */}
        {incoming.length > 0 && (
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-500 uppercase tracking-wider">
              Friend Requests
            </h2>
            {incoming.map((req) => (
              <Card
                key={req.friendshipId}
                className="p-4 border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-sm">
                  <p className="font-semibold">
                    {req.requester?.name}{' '}
                    <span className="text-slate-500 font-normal">
                      (@{req.requester?.username})
                    </span>
                  </p>
                  <p className="text-xs text-slate-500">{req.requester?.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={respondRequest.isPending}
                    onClick={() =>
                      respondRequest.mutate({ id: req.friendshipId, action: 'decline' })
                    }
                  >
                    <X className="w-3.5 h-3.5" /> Deny
                  </Button>
                  <Button
                    size="sm"
                    variant="success"
                    disabled={respondRequest.isPending}
                    onClick={() =>
                      respondRequest.mutate({ id: req.friendshipId, action: 'accept' })
                    }
                  >
                    <Check className="w-3.5 h-3.5" /> Confirm
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* Friends List */}
        {isLoading ? (
          <ListSkeleton rows={5} />
        ) : friends.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="w-6 h-6" />}
            title="No friends added yet"
            description="Send a friend request by email or username to start splitting 1-on-1 expenses."
            action={<Button onClick={() => setAddOpen(true)}>Add Your First Friend</Button>}
          />
        ) : (
            <Card className="overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
              {friends.map((f) => (
                <Link
                  key={f.friendshipId}
                  href={`/friends/${f.friendshipId}`}
                  className="flex items-center justify-between gap-4 p-4 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <AvatarBadge name={f.friend.name} className="rounded-full" />
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm sm:text-base truncate">
                        {f.friend.name}
                      </h3>
                      <p className="text-xs text-slate-500 truncate">
                        @{f.friend.username} &bull; {f.expenseCount} shared{' '}
                        {f.expenseCount === 1 ? 'expense' : 'expenses'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <Badge
                      variant={
                        f.myBalanceMinor > 0
                          ? 'success'
                          : f.myBalanceMinor < 0
                          ? 'danger'
                          : 'neutral'
                      }
                    >
                      {f.myBalanceMinor === 0
                        ? 'Settled'
                        : formatCurrency(f.myBalanceMinor, f.currency, true)}
                    </Badge>
                    <ArrowRight className="w-4 h-4 text-slate-400" />
                  </div>
                </Link>
              ))}
            </Card>
        )}

        {/* Outgoing Pending Requests */}
        {outgoing.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Sent Requests (Awaiting Confirmation)
            </h2>
            <div className="flex flex-wrap gap-2">
              {outgoing.map((req) => (
                <Badge key={req.friendshipId} variant="warning">
                  {req.recipient?.name} (@{req.recipient?.username}) — Pending
                </Badge>
              ))}
            </div>
          </div>
        )}
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Friend">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendRequest.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-xs text-slate-500">
            Enter your friend&apos;s SplitPro email or username. They will need to confirm your
            request before you can add 1-on-1 expenses.
          </p>
          <div>
            <label className="block text-sm font-medium mb-1">Email or Username</label>
            <Input
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="friend@example.com or username"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={sendRequest.isPending}>
              {sendRequest.isPending ? 'Sending...' : 'Send Request'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={directOpen} onClose={() => setDirectOpen(false)} title="Add Direct Expense with Someone">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createDirectExpense.mutate();
          }}
          className="space-y-4"
        >
          <p className="text-xs text-slate-500">
            Enter anyone&apos;s SplitPro email or username. If they aren&apos;t your friend yet,
            they&apos;ll be asked to accept the expense and will automatically be added as your
            friend.
          </p>
          <div>
            <label className="block text-sm font-medium mb-1">Person&apos;s Email or Username</label>
            <Input
              required
              value={directForm.identifier}
              onChange={(e) => setDirectForm({ ...directForm, identifier: e.target.value })}
              placeholder="friend@example.com or username"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Expense Title</label>
              <Input
                required
                value={directForm.title}
                onChange={(e) => setDirectForm({ ...directForm, title: e.target.value })}
                placeholder="e.g., Coffee or Cab"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">
                Amount ({user?.preferredCurrency ?? 'INR'})
              </label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={directForm.amountMajor}
                onChange={(e) => setDirectForm({ ...directForm, amountMajor: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <Select
                value={directForm.categoryName}
                onChange={(e) => setDirectForm({ ...directForm, categoryName: e.target.value })}
              >
                <option value="Food">Food</option>
                <option value="Transport">Transport</option>
                <option value="Entertainment">Entertainment</option>
                <option value="Shopping">Shopping</option>
                <option value="Miscellaneous">Miscellaneous</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Paid By</label>
              <Select
                value={directForm.paidBy}
                onChange={(e) =>
                  setDirectForm({ ...directForm, paidBy: e.target.value as 'me' | 'them' })
                }
              >
                <option value="me">You ({user?.name})</option>
                <option value="them">Them</option>
              </Select>
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">How to Split</label>
            <Select
              value={directForm.splitType}
              onChange={(e) =>
                setDirectForm({
                  ...directForm,
                  splitType: e.target.value as 'equal' | 'full' | 'unequal',
                })
              }
            >
              <option value="equal">Split Equally (50/50)</option>
              <option value="full">
                {directForm.paidBy === 'me'
                  ? 'Full on Them (You gave / lent 100%)'
                  : 'Full on You (Borrowed / Loan 100%)'}
              </option>
              <option value="unequal">Unequal / Custom Amounts</option>
            </Select>
            {directForm.splitType === 'full' && (
              <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1">
                {directForm.paidBy === 'me'
                  ? 'They will owe you the entire amount.'
                  : 'You will owe them the entire amount.'}
              </p>
            )}
          </div>
          {directForm.splitType === 'unequal' && (
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
              <div>
                <label className="block text-xs font-medium mb-1">
                  Your Share ({user?.preferredCurrency ?? 'INR'})
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={directForm.myShareMajor}
                  onChange={(e) => {
                    const val = e.target.value;
                    const total = Number(directForm.amountMajor || 0);
                    const myNum = Number(val || 0);
                    setDirectForm({
                      ...directForm,
                      myShareMajor: val,
                      themShareMajor:
                        total > 0 && myNum >= 0 && myNum <= total
                          ? (total - myNum).toFixed(2)
                          : directForm.themShareMajor,
                    });
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  Their Share ({user?.preferredCurrency ?? 'INR'})
                </label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={directForm.themShareMajor}
                  onChange={(e) => {
                    const val = e.target.value;
                    const total = Number(directForm.amountMajor || 0);
                    const themNum = Number(val || 0);
                    setDirectForm({
                      ...directForm,
                      themShareMajor: val,
                      myShareMajor:
                        total > 0 && themNum >= 0 && themNum <= total
                          ? (total - themNum).toFixed(2)
                          : directForm.myShareMajor,
                    });
                  }}
                />
              </div>
            </div>
          )}
          <DateTime12hInput
            value={directForm.expenseDate}
            onChange={(iso) => setDirectForm({ ...directForm, expenseDate: iso })}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDirectOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createDirectExpense.isPending}>
              {createDirectExpense.isPending ? 'Saving...' : 'Add Direct Expense'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
