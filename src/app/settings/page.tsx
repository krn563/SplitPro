'use client';

import React, { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Download, LogOut } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Button, Card, Input, Select } from '@/components/ui/primitives';
import { useApp, type ThemeMode } from '@/components/providers/AppProviders';
import { apiFetch } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

export default function SettingsPage() {
  const { user, refreshUser, logout, theme, setTheme, toast } = useApp();
  const [name, setName] = useState(user?.name ?? '');
  const [currency, setCurrency] = useState(user?.preferredCurrency ?? 'INR');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const updateProfile = useMutation({
    mutationFn: () =>
      apiFetch('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({ name, preferredCurrency: currency }),
      }),
    onSuccess: async () => {
      await refreshUser();
      toast('Profile updated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const changePassword = useMutation({
    mutationFn: () =>
      apiFetch('/api/users/me/password', {
        method: 'PATCH',
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      toast('Password updated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  return (
    <AppShell>
      <div className="space-y-6 max-w-3xl">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Account &amp; Settings</h1>
          <p className="text-sm text-slate-500">
            Manage your profile, currency, theme, security, and data exports.
          </p>
        </div>

        <Card className="p-6 space-y-4">
          <h2 className="font-semibold text-lg">Profile &amp; Currency</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Full Name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Preferred Currency</label>
              <Select value={currency} onChange={(e) => setCurrency(e.target.value as CurrencyCode)}>
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
                <option value="EUR">EUR (€)</option>
                <option value="GBP">GBP (£)</option>
                <option value="CAD">CAD (CA$)</option>
                <option value="AUD">AUD (A$)</option>
                <option value="SGD">SGD (S$)</option>
                <option value="AED">AED</option>
              </Select>
            </div>
          </div>
          <Button onClick={() => updateProfile.mutate()} disabled={updateProfile.isPending}>
            Save Profile
          </Button>
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="font-semibold text-lg">Appearance</h2>
          <div className="flex gap-3">
            {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => (
              <Button
                key={mode}
                variant={theme === mode ? 'primary' : 'outline'}
                onClick={() => setTheme(mode)}
                className="capitalize"
              >
                {mode}
              </Button>
            ))}
          </div>
        </Card>

        <Card className="p-6 space-y-4">
          <h2 className="font-semibold text-lg">Change Password</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input
              type="password"
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <Input
              type="password"
              placeholder="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <Button
            variant="outline"
            onClick={() => changePassword.mutate()}
            disabled={changePassword.isPending}
          >
            Update Password
          </Button>
        </Card>

        <Card className="p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold text-lg">Data &amp; Sessions</h2>
            <p className="text-xs text-slate-500">
              Export all your personal financial data or sign out of all devices.
            </p>
          </div>
          <div className="flex gap-2">
            <a href="/api/users/me/export">
              <Button variant="outline">
                <Download className="w-4 h-4" /> Export JSON
              </Button>
            </a>
            <Button variant="danger" onClick={() => logout(true)}>
              <LogOut className="w-4 h-4" /> Logout All Devices
            </Button>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
