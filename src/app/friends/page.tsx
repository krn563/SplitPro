'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check, UserCheck, UserPlus, X } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState, Input, Modal } from '@/components/ui/primitives';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatCurrency } from '@/lib/utils';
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

export default function FriendsPage() {
  const { toast } = useApp();
  const qc = useQueryClient();
  const [addOpen, setAddOpen] = useState(false);
  const [identifier, setIdentifier] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['friends'],
    queryFn: () =>
      apiFetch<{
        friends: FriendItem[];
        incomingRequests: IncomingRequest[];
        outgoingRequests: OutgoingRequest[];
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

  const incoming = data?.incomingRequests ?? [];
  const outgoing = data?.outgoingRequests ?? [];
  const friends = data?.friends ?? [];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Friends</h1>
            <p className="text-sm text-slate-500">
              Add expenses directly 1-on-1 with friends without creating a group.
            </p>
          </div>
          <Button onClick={() => setAddOpen(true)}>
            <UserPlus className="w-4 h-4" /> Add Friend
          </Button>
        </div>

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
          <Card className="p-8 text-center text-sm text-slate-500">Loading friends...</Card>
        ) : friends.length === 0 ? (
          <EmptyState
            icon={<UserCheck className="w-6 h-6" />}
            title="No friends added yet"
            description="Send a friend request by email or username to start splitting 1-on-1 expenses."
            action={<Button onClick={() => setAddOpen(true)}>Add Your First Friend</Button>}
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {friends.map((f) => (
              <Card key={f.friendshipId} className="p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-base">{f.friend.name}</h3>
                      <p className="text-xs text-slate-500">@{f.friend.username}</p>
                    </div>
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
                  </div>
                  <p className="text-xs text-slate-400 mt-2">
                    {f.expenseCount} shared expense{f.expenseCount === 1 ? '' : 's'}
                  </p>
                </div>

                <Link href={`/friends/${f.friendshipId}`}>
                  <Button variant="outline" className="w-full">
                    View All Expenses &amp; Settle <ArrowRight className="w-4 h-4" />
                  </Button>
                </Link>
              </Card>
            ))}
          </div>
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
    </AppShell>
  );
}
