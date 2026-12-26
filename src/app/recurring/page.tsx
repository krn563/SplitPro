'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Pause,
  Play,
  Plus,
  Repeat,
  Trash2,
  User,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '@/components/ui/primitives';
import { ListSkeleton } from '@/components/ui/Skeleton';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency, formatDate } from '@/lib/utils';
import { toMinorUnits } from '@/lib/currency';
import type { CurrencyCode } from '@/types';

type PopulatedUser = {
  _id: string;
  name: string;
  username: string;
};

type RecurringItem = {
  _id: string;
  scope: 'group' | 'personal';
  status: string;
  nextOccurrence: string;
  lastOccurrence?: string;
  createdBy?: PopulatedUser | string;
  groupId?: {
    _id: string;
    name: string;
    defaultCurrency: CurrencyCode;
    isDirect?: boolean;
  };
  template: {
    title: string;
    amountMinor: number;
    currency: CurrencyCode;
    categoryName: string;
    splitType: string;
    payerAllocations: Array<{ userId: PopulatedUser | string; amountMinor: number }>;
    participantAllocations: Array<{ userId: PopulatedUser | string; amountMinor: number }>;
  };
  recurrenceRule: { frequency: string; interval?: number };
};

type GroupOption = {
  _id: string;
  name: string;
  defaultCurrency: CurrencyCode;
  memberCount: number;
};

type GroupMemberItem = {
  _id: string;
  userId: {
    _id: string;
    name: string;
    username: string;
    email: string;
  };
};

type FriendOption = {
  friendshipId: string;
  directGroupId: string;
  friend: {
    id: string;
    name: string;
    username: string;
    email: string;
  };
};

const CATEGORIES = [
  'Rent',
  'Utilities',
  'Internet',
  'Subscriptions',
  'Groceries',
  'Food',
  'Entertainment',
  'Miscellaneous',
];

function getUserName(ref: PopulatedUser | string | undefined, myId?: string): string {
  if (!ref) return 'Unknown';
  if (typeof ref === 'string') return ref === myId ? 'You' : 'Member';
  return ref._id === myId ? 'You' : ref.name;
}

export default function RecurringPage() {
  const { user, toast } = useApp();
  const qc = useQueryClient();
  const myId = user?.id ?? '';
  const defaultCurrency = user?.preferredCurrency ?? 'INR';

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'personal' | 'group' | 'friend'>('personal');
  const [selectedGroupId, setSelectedGroupId] = useState('');
  const [selectedFriendId, setSelectedFriendId] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [payerId, setPayerId] = useState('');
  const [splitType, setSplitType] = useState<'equal' | 'unequal'>('equal');
  const [customAmounts, setCustomAmounts] = useState<Record<string, string>>({});

  const [form, setForm] = useState({
    title: '',
    amountMajor: '',
    frequency: 'monthly',
    categoryName: 'Rent',
    startDate: new Date().toISOString().slice(0, 10),
  });

  const { data, isLoading } = useQuery({
    queryKey: ['recurring'],
    queryFn: () => apiFetch<{ items: RecurringItem[] }>('/api/recurring-expenses'),
  });

  const { data: groupsData } = useQuery({
    queryKey: ['groups'],
    queryFn: () => apiFetch<{ groups: GroupOption[] }>('/api/groups'),
    enabled: open,
  });

  const { data: friendsData } = useQuery({
    queryKey: ['friends'],
    queryFn: () => apiFetch<{ friends: FriendOption[] }>('/api/friends'),
    enabled: open,
  });

  const { data: groupMembersData, isLoading: loadingMembers } = useQuery({
    queryKey: ['group-members', selectedGroupId],
    queryFn: () =>
      apiFetch<{ members: GroupMemberItem[] }>(`/api/groups/${selectedGroupId}/members`),
    enabled: open && mode === 'group' && Boolean(selectedGroupId),
  });

  const groups = groupsData?.groups ?? [];
  const friends = friendsData?.friends ?? [];
  const groupMembers = useMemo(
    () => (groupMembersData?.members ?? []).map((m) => m.userId),
    [groupMembersData]
  );

  // Active currency follows selected group's currency if in group mode
  const activeCurrency: CurrencyCode = useMemo(() => {
    if (mode === 'group' && selectedGroupId) {
      const grp = groups.find((g) => g._id === selectedGroupId);
      if (grp?.defaultCurrency) return grp.defaultCurrency;
    }
    return defaultCurrency;
  }, [mode, selectedGroupId, groups, defaultCurrency]);

  // Default payer to current user
  useEffect(() => {
    if (myId && !payerId) setPayerId(myId);
  }, [myId, payerId]);

  // When group changes and members load, select all members by default
  useEffect(() => {
    if (mode === 'group' && groupMembers.length > 0) {
      setSelectedMemberIds(groupMembers.map((m) => m._id));
      if (!groupMembers.some((m) => m._id === payerId)) {
        setPayerId(myId || groupMembers[0]._id);
      }
    }
  }, [mode, groupMembers, myId, payerId]);

  // When friend changes, set participants to [myId, friendId]
  useEffect(() => {
    if (mode === 'friend' && selectedFriendId && myId) {
      setSelectedMemberIds([myId, selectedFriendId]);
      if (payerId !== myId && payerId !== selectedFriendId) {
        setPayerId(myId);
      }
    }
  }, [mode, selectedFriendId, myId, payerId]);

  // Reset modal state cleanly
  const resetForm = () => {
    setMode('personal');
    setSelectedGroupId('');
    setSelectedFriendId('');
    setSelectedMemberIds(myId ? [myId] : []);
    setPayerId(myId);
    setSplitType('equal');
    setCustomAmounts({});
    setForm({
      title: '',
      amountMajor: '',
      frequency: 'monthly',
      categoryName: 'Subscriptions',
      startDate: new Date().toISOString().slice(0, 10),
    });
  };

  // Available participants list for current mode
  const availableParticipants = useMemo(() => {
    if (mode === 'group') return groupMembers;
    if (mode === 'friend' && selectedFriendId) {
      const f = friends.find((fr) => fr.friend.id === selectedFriendId);
      return [
        { _id: myId, name: user?.name ?? 'You', username: user?.username ?? 'you' },
        ...(f
          ? [{ _id: f.friend.id, name: f.friend.name, username: f.friend.username }]
          : []),
      ];
    }
    return [];
  }, [mode, groupMembers, selectedFriendId, friends, myId, user]);

  const totalMinor = toMinorUnits(Number(form.amountMajor || 0), activeCurrency);

  // Live split preview
  const splitPreview = useMemo(() => {
    if (mode === 'personal' || selectedMemberIds.length === 0 || totalMinor <= 0) return [];
    if (splitType === 'equal') {
      const count = selectedMemberIds.length;
      const base = Math.floor(totalMinor / count);
      const rem = totalMinor - base * count;
      return selectedMemberIds.map((uid, idx) => ({
        userId: uid,
        amountMinor: base + (idx < rem ? 1 : 0),
      }));
    }
    return selectedMemberIds.map((uid) => ({
      userId: uid,
      amountMinor: toMinorUnits(Number(customAmounts[uid] || 0), activeCurrency),
    }));
  }, [mode, selectedMemberIds, totalMinor, splitType, customAmounts, activeCurrency]);

  const customSumMinor = useMemo(
    () => splitPreview.reduce((acc, s) => acc + s.amountMinor, 0),
    [splitPreview]
  );

  const toggleMember = (uid: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const createRec = useMutation({
    mutationFn: async () => {
      if (mode === 'group') {
        if (!selectedGroupId) throw new Error('Please select a group');
        if (selectedMemberIds.length === 0) {
          throw new Error('Select at least one member to split with');
        }
      }
      if (mode === 'friend' && !selectedFriendId) {
        throw new Error('Please select a friend');
      }
      if (mode !== 'personal' && splitType === 'unequal' && customSumMinor !== totalMinor) {
        throw new Error(
          `Custom split amounts (${formatCurrency(customSumMinor, activeCurrency)}) must equal total (${formatCurrency(totalMinor, activeCurrency)})`
        );
      }

      const payload: Record<string, unknown> = {
        scope: mode === 'personal' ? 'personal' : 'group',
        title: form.title,
        amountMinor: totalMinor,
        currency: activeCurrency,
        categoryName: form.categoryName,
        frequency: form.frequency,
        startDate: form.startDate,
      };

      if (mode === 'group') {
        payload.groupId = selectedGroupId;
        payload.payerId = payerId || myId;
        payload.participantIds = selectedMemberIds;
        payload.splitType = splitType;
        if (splitType === 'unequal') {
          payload.unequalAmountsMinor = Object.fromEntries(
            splitPreview.map((s) => [s.userId, s.amountMinor])
          );
        }
      } else if (mode === 'friend') {
        payload.friendId = selectedFriendId;
        payload.payerId = payerId || myId;
        payload.participantIds = selectedMemberIds;
        payload.splitType = splitType;
        if (splitType === 'unequal') {
          payload.unequalAmountsMinor = Object.fromEntries(
            splitPreview.map((s) => [s.userId, s.amountMinor])
          );
        }
      }

      return apiFetch('/api/recurring-expenses', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recurring'] });
      setOpen(false);
      resetForm();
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recurring'] });
      toast('Schedule updated', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const generateNow = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/recurring-expenses/${id}/generate`, {
        method: 'POST',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recurring'] });
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['groups'] });
      toast('Expense recorded and next due date updated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const deleteRec = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/recurring-expenses/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recurring'] });
      toast('Recurring schedule deleted', 'info');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Recurring Expenses</h1>
            <p className="text-sm text-slate-500">
              Automate personal bills or shared rent, utilities, and subscriptions with members.
            </p>
          </div>
          <Button
            onClick={() => {
              resetForm();
              setOpen(true);
            }}
          >
            <Plus className="w-4 h-4" /> New Schedule
          </Button>
        </div>

        {isLoading ? (
          <ListSkeleton rows={4} />
        ) : (data?.items ?? []).length === 0 ? (
          <EmptyState
            icon={<Repeat className="w-6 h-6" />}
            title="No recurring expenses"
            description="Schedule recurring bills like shared rent, Wi-Fi, or personal subscriptions."
            action={
              <Button
                onClick={() => {
                  resetForm();
                  setOpen(true);
                }}
              >
                Create Schedule
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {data?.items.map((item) => {
              const isShared = item.scope === 'group' && item.groupId;
              const isDirect = Boolean(item.groupId?.isDirect);
              const payerLabel = item.template.payerAllocations
                .map((p) => getUserName(p.userId, myId))
                .join(', ');
              const creatorId =
                typeof item.createdBy === 'string' ? item.createdBy : item.createdBy?._id;
              const canManage = !creatorId || creatorId === myId;

              return (
                <Card key={item._id} className="p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-base">{item.template.title}</span>
                        <Badge variant="indigo" className="capitalize">
                          {item.recurrenceRule.frequency}
                        </Badge>
                        <Badge
                          variant={
                            item.status === 'active'
                              ? 'success'
                              : item.status === 'paused'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {item.status}
                        </Badge>
                        {isShared ? (
                          <Badge variant="neutral" className="flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            {isDirect ? '1-on-1 Shared' : item.groupId?.name}
                          </Badge>
                        ) : (
                          <Badge variant="neutral" className="flex items-center gap-1">
                            <User className="w-3 h-3" />
                            Personal
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        Next due: <span className="font-medium">{formatDate(item.nextOccurrence)}</span>
                        {item.lastOccurrence && (
                          <>
                            {' '}
                            &bull; Last recorded: {formatDate(item.lastOccurrence)}
                          </>
                        )}{' '}
                        &bull; {item.template.categoryName}
                        {isShared && (
                          <>
                            {' '}
                            &bull; Paid by <span className="font-medium">{payerLabel}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-base mr-2">
                        {formatCurrency(item.template.amountMinor, item.template.currency)}
                      </span>
                      {item.status === 'active' && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={generateNow.isPending}
                          onClick={() => generateNow.mutate(item._id)}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Record Now
                        </Button>
                      )}
                      {canManage && item.status !== 'completed' && item.status !== 'cancelled' && (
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
                      )}
                      {canManage && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-rose-500 hover:text-rose-600"
                          onClick={() => deleteRec.mutate(item._id)}
                          aria-label="Delete schedule"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {isShared && item.template.participantAllocations.length > 0 && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                      {item.template.participantAllocations.map((part, idx) => {
                        const name = getUserName(part.userId, myId);
                        return (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300"
                          >
                            <span className="font-medium">{name}:</span>
                            <span>{formatCurrency(part.amountMinor, item.template.currency)}</span>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Schedule Recurring Expense">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createRec.mutate();
          }}
          className="space-y-4 max-h-[80vh] overflow-y-auto pr-1"
        >
          <div>
            <label className="block text-sm font-medium mb-1.5">Who is this for?</label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('personal');
                  setForm((f) => ({ ...f, categoryName: 'Subscriptions' }));
                }}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition ${
                  mode === 'personal'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <User className="w-3.5 h-3.5" /> Personal
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('group');
                  setForm((f) => ({ ...f, categoryName: 'Rent' }));
                }}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition ${
                  mode === 'group'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Users className="w-3.5 h-3.5" /> Group
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('friend');
                  setForm((f) => ({ ...f, categoryName: 'Rent' }));
                }}
                className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition ${
                  mode === 'friend'
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" /> Friend
              </button>
            </div>
          </div>

          {mode === 'group' && (
            <div>
              <label className="block text-sm font-medium mb-1">Select Group</label>
              <Select
                required
                value={selectedGroupId}
                onChange={(e) => setSelectedGroupId(e.target.value)}
              >
                <option value="">Choose a group...</option>
                {groups.map((g) => (
                  <option key={g._id} value={g._id}>
                    {g.name} ({g.memberCount} members · {g.defaultCurrency})
                  </option>
                ))}
              </Select>
            </div>
          )}

          {mode === 'friend' && (
            <div>
              <label className="block text-sm font-medium mb-1">Select Friend</label>
              <Select
                required
                value={selectedFriendId}
                onChange={(e) => setSelectedFriendId(e.target.value)}
              >
                <option value="">Choose a friend...</option>
                {friends.map((fr) => (
                  <option key={fr.friend.id} value={fr.friend.id}>
                    {fr.friend.name} (@{fr.friend.username})
                  </option>
                ))}
              </Select>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1">Title</label>
            <Input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={mode === 'personal' ? 'e.g., Netflix Subscription' : 'e.g., Monthly Apartment Rent'}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Amount ({activeCurrency})</label>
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
              <label className="block text-sm font-medium mb-1">Category</label>
              <Select
                value={form.categoryName}
                onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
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
            <div>
              <label className="block text-sm font-medium mb-1">Start Date</label>
              <Input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
              />
            </div>
          </div>

          {mode !== 'personal' && availableParticipants.length > 0 && (
            <div className="space-y-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Paid By
                  </label>
                  <Select value={payerId} onChange={(e) => setPayerId(e.target.value)}>
                    {availableParticipants.map((m) => (
                      <option key={m._id} value={m._id}>
                        {m._id === myId ? `${m.name} (You)` : m.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Split Method
                  </label>
                  <Select
                    value={splitType}
                    onChange={(e) => setSplitType(e.target.value as 'equal' | 'unequal')}
                  >
                    <option value="equal">Equal Split</option>
                    <option value="unequal">Custom Amounts</option>
                  </Select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Split Among Members ({selectedMemberIds.length} selected)
                  </span>
                  {mode === 'group' && (
                    <button
                      type="button"
                      className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                      onClick={() => setSelectedMemberIds(availableParticipants.map((m) => m._id))}
                    >
                      Select All
                    </button>
                  )}
                </div>

                {loadingMembers ? (
                  <p className="text-xs text-slate-500">Loading members...</p>
                ) : (
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {availableParticipants.map((m) => {
                      const checked = selectedMemberIds.includes(m._id);
                      const previewEntry = splitPreview.find((s) => s.userId === m._id);

                      return (
                        <div
                          key={m._id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-700/70"
                        >
                          <label className="flex items-center gap-2 text-sm cursor-pointer flex-1">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleMember(m._id)}
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span className="truncate">
                              {m._id === myId ? `${m.name} (You)` : m.name}
                            </span>
                          </label>

                          {checked && splitType === 'equal' && previewEntry && (
                            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                              {formatCurrency(previewEntry.amountMinor, activeCurrency)}
                            </span>
                          )}

                          {checked && splitType === 'unequal' && (
                            <Input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder="0.00"
                              value={customAmounts[m._id] ?? ''}
                              onChange={(e) =>
                                setCustomAmounts((prev) => ({
                                  ...prev,
                                  [m._id]: e.target.value,
                                }))
                              }
                              className="w-24 h-7 text-xs text-right"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {splitType === 'unequal' && totalMinor > 0 && (
                  <p
                    className={`text-xs mt-1.5 ${
                      customSumMinor === totalMinor ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    Allocated: {formatCurrency(customSumMinor, activeCurrency)} /{' '}
                    {formatCurrency(totalMinor, activeCurrency)}
                  </p>
                )}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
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
