'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Download, LogOut } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, Input, PasswordInput, Select } from '@/components/ui/primitives';
import { useApp, type ThemeMode } from '@/components/providers/AppProviders';
import { apiFetch } from '@/lib/utils';
import type { CurrencyCode } from '@/types';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function SettingsPage() {
  const { user, refreshUser, logout, theme, setTheme, toast } = useApp();
  const qc = useQueryClient();
  const [name, setName] = useState(user?.name ?? '');
  const [currency, setCurrency] = useState(user?.preferredCurrency ?? 'INR');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pushBusy, setPushBusy] = useState(false);

  const { data: pushStatus } = useQuery({
    queryKey: ['push-status'],
    queryFn: () =>
      apiFetch<{ subscribed: boolean; deviceCount: number; vapidPublicKey: string | null }>(
        '/api/push/subscribe'
      ),
  });

  async function enablePush() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      toast('Push notifications are not supported in this browser', 'error');
      return;
    }
    if (!pushStatus?.vapidPublicKey) {
      toast('VAPID keys are not configured on the server yet', 'error');
      return;
    }
    setPushBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') {
        toast('Notification permission was denied', 'error');
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const keyBytes = urlBase64ToUint8Array(pushStatus.vapidPublicKey);
      let sub: PushSubscription;
      try {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes.buffer as ArrayBuffer,
        });
      } catch {
        // Clear stale subscription (e.g., from a previous VAPID key) and retry
        const existing = await reg.pushManager.getSubscription();
        if (existing) {
          await existing.unsubscribe();
        }
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes.buffer as ArrayBuffer,
        });
      }
      const json = sub.toJSON();
      await apiFetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
        }),
      });
      qc.invalidateQueries({ queryKey: ['push-status'] });
      toast('Push notifications enabled on this device!', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to enable push', 'error');
    } finally {
      setPushBusy(false);
    }
  }

  async function disablePush() {
    setPushBusy(true);
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          await sub.unsubscribe();
        }
      }
      await apiFetch('/api/push/subscribe', {
        method: 'DELETE',
        body: JSON.stringify({ all: true }),
      });
      qc.invalidateQueries({ queryKey: ['push-status'] });
      toast('Push notifications disabled', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to disable push', 'error');
    } finally {
      setPushBusy(false);
    }
  }

  async function sendTestPush() {
    setPushBusy(true);
    try {
      const res = await apiFetch<{ sent: number; deviceCount?: number; error?: string }>(
        '/api/push/subscribe',
        {
          method: 'POST',
          body: JSON.stringify({ test: true }),
        }
      );
      toast(
        res.sent > 0
          ? `Test notification sent to ${res.sent} device(s)!`
          : res.error || 'No active push devices found',
        res.sent > 0 ? 'success' : 'error'
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Failed to send test push', 'error');
    } finally {
      setPushBusy(false);
    }
  }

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
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-lg flex items-center gap-2">
                <BellRing className="w-5 h-5 text-indigo-600" /> Mobile &amp; Browser Push
                Notifications
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Get instant alerts on your Android PWA or browser when expenses or payments arrive.
              </p>
            </div>
            <Badge variant={pushStatus?.subscribed ? 'success' : 'neutral'}>
              {pushStatus?.subscribed
                ? `Enabled (${pushStatus.deviceCount} device${pushStatus.deviceCount === 1 ? '' : 's'})`
                : 'Off'}
            </Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={enablePush} disabled={pushBusy}>
              Enable on This Device
            </Button>
            {pushStatus?.subscribed && (
              <>
                <Button variant="outline" onClick={sendTestPush} disabled={pushBusy}>
                  Send Test Notification
                </Button>
                <Button variant="ghost" onClick={disablePush} disabled={pushBusy}>
                  Disable All
                </Button>
              </>
            )}
          </div>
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
            <PasswordInput
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
            <PasswordInput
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
