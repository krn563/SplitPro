'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, EmptyState } from '@/components/ui/primitives';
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
          <Card className="p-8 text-center text-sm text-slate-500">Loading...</Card>
        ) : (data?.groups ?? []).length === 0 ? (
          <EmptyState
            icon={<ArrowLeftRight className="w-6 h-6" />}
            title="No groups to settle"
            description="Create or join a group to manage settlements."
          />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data?.groups.map((g) => (
              <Card key={g.id} className="p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">{g.name}</h3>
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
                  </div>
                </div>
                <Link href={`/groups/${g.id}`}>
                  <Button variant="outline" className="w-full">
                    Open Group Settlements &rarr;
                  </Button>
                </Link>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
