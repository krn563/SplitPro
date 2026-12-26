'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Input, Modal, Select } from '@/components/ui/primitives';
import { GroupIcon } from '@/components/ui/CategoryIcon';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency } from '@/lib/utils';
import { PendingInvitationsBanner } from '@/components/groups/PendingInvitationsBanner';
import type { CurrencyCode } from '@/types';

interface GroupSummary {
  id: string;
  name: string;
  description?: string;
  category: string;
  defaultCurrency: CurrencyCode;
  memberCount: number;
  totalSpendingMinor: number;
  myBalanceMinor: number;
  myRole: string;
  archived?: boolean;
}

export default function GroupsPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'trip',
    defaultCurrency: 'INR',
    privacy: 'invite_only',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['groups', showArchived],
    queryFn: () =>
      apiFetch<{ groups: GroupSummary[] }>(
        `/api/groups${showArchived ? '?includeArchived=true' : ''}`
      ),
  });

  const restoreGroup = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/api/groups/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ archived: false }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      toast('Group restored!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const createGroup = useMutation({
    mutationFn: () =>
      apiFetch('/api/groups', {
        method: 'POST',
        body: JSON.stringify(form),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      setOpen(false);
      setForm({ name: '', description: '', category: 'trip', defaultCurrency: 'INR', privacy: 'invite_only' });
      toast('Group created!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Groups</h1>
            <p className="text-sm text-slate-500">
              Organize trips, roommates, households, and shared projects.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => setShowArchived(!showArchived)}
            >
              {showArchived ? 'Hide Archived' : 'Show Archived'}
            </Button>
            <Button onClick={() => setOpen(true)}>
              <Plus className="w-4 h-4" /> Create Group
            </Button>
          </div>
        </div>

        <PendingInvitationsBanner />

        {isLoading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <Card key={i} className="p-6 h-36 animate-pulse bg-slate-100 dark:bg-slate-800/40">
                <div />
              </Card>
            ))}
          </div>
        ) : (data?.groups ?? []).length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="No groups found"
            description="Create a group to invite members, split expenses, and track settlements."
            action={<Button onClick={() => setOpen(true)}>Create Group</Button>}
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data?.groups.map((g) => (
              <Link key={g.id} href={`/groups/${g.id}`}>
                <Card className="p-5 hover:border-indigo-400 hover:shadow-md hover:-translate-y-0.5 transition-all h-full flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <GroupIcon category={g.category} />
                        <div className="min-w-0">
                          <h3 className="font-semibold text-base truncate">{g.name}</h3>
                          <span className="text-[11px] text-slate-400 capitalize">
                            {g.category} &bull; {g.defaultCurrency}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {g.archived && <Badge variant="warning">Archived</Badge>}
                      </div>
                    </div>
                    {g.description && (
                      <p className="text-xs text-slate-500 mt-3 line-clamp-2">{g.description}</p>
                    )}
                  </div>
                  <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <span className="text-slate-500 inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" /> {g.memberCount} members
                    </span>
                    {g.archived && g.myRole === 'owner' ? (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.preventDefault();
                          restoreGroup.mutate(g.id);
                        }}
                      >
                        Restore
                      </Button>
                    ) : (
                      <span
                        className={`font-semibold ${
                          g.myBalanceMinor > 0
                            ? 'text-emerald-600'
                            : g.myBalanceMinor < 0
                            ? 'text-red-600'
                            : 'text-slate-500'
                        }`}
                      >
                        {g.myBalanceMinor === 0
                          ? 'Settled'
                          : formatCurrency(g.myBalanceMinor, g.defaultCurrency, true)}
                      </span>
                    )}
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Create New Group">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createGroup.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-sm font-medium mb-1">Group Name</label>
            <Input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Goa Beach Trip"
            />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">Description</label>
            <Input
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Optional details"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium mb-1">Category</label>
              <Select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                <option value="trip">Trip</option>
                <option value="roommates">Roommates</option>
                <option value="family">Family</option>
                <option value="couple">Couple</option>
                <option value="party">Party</option>
                <option value="event">Event</option>
                <option value="household">Household</option>
                <option value="general">General</option>
              </Select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Currency</label>
              <Select
                value={form.defaultCurrency}
                onChange={(e) => setForm({ ...form, defaultCurrency: e.target.value })}
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="AED">AED</option>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createGroup.isPending}>
              {createGroup.isPending ? 'Creating...' : 'Create Group'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
