'use client';

import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Shield } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card } from '@/components/ui/primitives';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch, formatDate } from '@/lib/utils';

export default function AdminDashboardPage() {
  const { toast } = useApp();
  const qc = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () =>
      apiFetch<{
        stats: {
          totalUsers: number;
          activeUsers: number;
          suspendedUsers: number;
          totalGroups: number;
          totalExpenses: number;
          totalSettlements: number;
        };
        users: Array<{
          _id: string;
          name: string;
          username: string;
          email: string;
          role: string;
          accountStatus: string;
          createdAt: string;
        }>;
        recentAuditLogs: Array<{
          _id: string;
          action: string;
          entityType: string;
          timestamp: string;
          actorId?: { name: string; email: string };
        }>;
      }>('/api/admin/overview'),
  });

  const toggleStatus = useMutation({
    mutationFn: ({ userId, accountStatus }: { userId: string; accountStatus: string }) =>
      apiFetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify({ accountStatus }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      toast('User status updated', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  if (error) {
    return (
      <AppShell>
        <Card className="p-8 text-center text-red-600">
          Administrator access required to view this page.
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center gap-2">
          <Shield className="w-6 h-6 text-indigo-600" />
          <h1 className="text-2xl font-bold tracking-tight">Admin Console</h1>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="p-5">
            <p className="text-xs text-slate-500">Total Users</p>
            <p className="text-2xl font-bold mt-1">{isLoading ? '—' : data?.stats.totalUsers}</p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">Active Groups</p>
            <p className="text-2xl font-bold mt-1">{isLoading ? '—' : data?.stats.totalGroups}</p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">Total Expenses</p>
            <p className="text-2xl font-bold mt-1">{isLoading ? '—' : data?.stats.totalExpenses}</p>
          </Card>
          <Card className="p-5">
            <p className="text-xs text-slate-500">Settlements</p>
            <p className="text-2xl font-bold mt-1">
              {isLoading ? '—' : data?.stats.totalSettlements}
            </p>
          </Card>
        </div>

        <Card className="p-5">
          <h2 className="font-semibold mb-4">User Management</h2>
          <div className="space-y-2.5">
            {data?.users.map((u) => (
              <div
                key={u._id}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
              >
                <div>
                  <span className="font-semibold">{u.name}</span>{' '}
                  <span className="text-slate-500">(@{u.username})</span>
                  <p className="text-xs text-slate-500">{u.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={u.role === 'admin' ? 'indigo' : 'neutral'}>{u.role}</Badge>
                  <Badge variant={u.accountStatus === 'active' ? 'success' : 'danger'}>
                    {u.accountStatus}
                  </Badge>
                  {u.role !== 'admin' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        toggleStatus.mutate({
                          userId: u._id,
                          accountStatus: u.accountStatus === 'active' ? 'suspended' : 'active',
                        })
                      }
                    >
                      {u.accountStatus === 'active' ? 'Suspend' : 'Reactivate'}
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="font-semibold mb-4">Recent Audit Events</h2>
          <div className="space-y-2 text-xs">
            {data?.recentAuditLogs.map((log) => (
              <div
                key={log._id}
                className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/40 flex justify-between"
              >
                <span>
                  <strong>{log.action}</strong> on {log.entityType} by{' '}
                  {log.actorId?.name ?? 'System'}
                </span>
                <span className="text-slate-400">{formatDate(log.timestamp)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
