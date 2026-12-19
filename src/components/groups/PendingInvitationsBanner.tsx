'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Mail, X } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch } from '@/lib/utils';

interface PendingInvite {
  _id: string;
  role: string;
  groupId: {
    _id: string;
    name: string;
    category: string;
    defaultCurrency: string;
  };
  invitedBy: {
    name: string;
    username: string;
  };
}

export function PendingInvitationsBanner() {
  const { toast } = useApp();
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ['pending-invitations'],
    queryFn: () => apiFetch<{ invitations: PendingInvite[] }>('/api/invitations/pending'),
  });

  const respond = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'accept' | 'decline' }) =>
      apiFetch(`/api/invitations/${id}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      }),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['pending-invitations'] });
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: ['financial-summary'] });
      toast(
        vars.action === 'accept' ? 'Joined group!' : 'Invitation declined',
        vars.action === 'accept' ? 'success' : 'info'
      );
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const invitations = data?.invitations ?? [];
  if (invitations.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {invitations.map((inv) => (
        <Card
          key={inv._id}
          className="p-4 border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div className="text-sm">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Group Invitation: {inv.groupId?.name}
                </span>
                <Badge variant="indigo" className="capitalize">
                  {inv.role}
                </Badge>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Invited by <strong>{inv.invitedBy?.name}</strong> (@{inv.invitedBy?.username})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              disabled={respond.isPending}
              onClick={() => respond.mutate({ id: inv._id, action: 'decline' })}
            >
              <X className="w-3.5 h-3.5" /> Deny
            </Button>
            <Button
              size="sm"
              variant="success"
              disabled={respond.isPending}
              onClick={() => respond.mutate({ id: inv._id, action: 'accept' })}
            >
              <Check className="w-3.5 h-3.5" /> Confirm &amp; Join
            </Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
