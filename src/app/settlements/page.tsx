'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, ChevronRight } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Card, EmptyState } from '@/components/ui/primitives';
import { GroupIcon } from '@/components/ui/CategoryIcon';
import { ListSkeleton } from '@/components/ui/Skeleton';
import { apiFetch, formatCurrency } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

export default function SettlementsHubPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['groups'],
    queryFn: () =>
      apiFetch<{
        groups: Array<{
          id: string;
          name: string;
          defaultCurrency: CurrencyCode;
          myBalanceMinor: number;
        }>;
      }>('/api/groups'),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settlements</h1>
          <p className="text-sm text-slate-500">
            Select a group to settle individual expenses, make partial payments, or combine daily
            expenses into one transaction.
          </p>
        </div>

        {isLoading ? (
          <ListSkeleton rows={4} />
        ) : (data?.groups ?? []).length === 0 ? (
          <EmptyState
            icon={<ArrowLeftRight className="w-6 h-6" />}
            title="No groups to settle"
            description="Create or join a group to manage settlements."
          />
        ) : (
          <Card className="overflow-hidden divide-y divide-slate-100 dark:divide-slate-800/80">
            {data?.groups.map((g) => (
              <Link
                key={g.id}
                href={`/groups/${g.id}`}
                className="flex items-center justify-between gap-4 p-4 hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <GroupIcon />
                  <div className="min-w-0">
                    <h3 className="font-semibold text-sm sm:text-base truncate">{g.name}</h3>
                    <p className="text-xs text-slate-500">Tap to view dues &amp; settle</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <Badge
                    variant={
                      g.myBalanceMinor > 0
                        ? 'success'
                        : g.myBalanceMinor < 0
                        ? 'danger'
                        : 'neutral'
                    }
                  >
                    {g.myBalanceMinor === 0
                      ? 'Settled'
                      : formatCurrency(g.myBalanceMinor, g.defaultCurrency, true)}
                  </Badge>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                </div>
              </Link>
            ))}
          </Card>
        )}
      </div>
    </AppShell>
  );
}
