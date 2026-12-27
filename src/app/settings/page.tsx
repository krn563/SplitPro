'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, Check, Download, LogOut, Palette } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { Badge, Button, Card, Input, PasswordInput } from '@/components/ui/primitives';
import { useApp, type AccentColor, type ThemeMode } from '@/components/providers/AppProviders';
import { apiFetch } from '@/lib/utils';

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
  const {
    user,
    refreshUser,
    logout,
    theme,
    setTheme,
    accentColor,
    setAccentColor,
    toast,
  } = useApp();
  const qc = useQueryClient();
  const [name, setName] = useState(user?.name ?? '');
  const [upiId, setUpiId] = useState(user?.upiId ?? '');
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
        body: JSON.stringify({ name, upiId, preferredCurrency: 'INR' }),
      }),
    onSuccess: async () => {
      await refreshUser();
      toast('Profile updated!', 'success');
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const updateAccent = useMutation({
    mutationFn: (color: AccentColor) =>
      apiFetch('/api/users/me/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ preferences: { accentColor: color } }),
      }),
    onSuccess: async () => {
      await refreshUser();
      toast('Accent color saved!', 'success');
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
          <h2 className="font-semibold text-lg">Profile &amp; UPI</h2>
          <div>
            <label className="block text-sm font-medium mb-1">Full Name</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className="block text-sm font-medium mb-1">
              UPI ID <span className="text-xs text-slate-400 font-normal">(for receiving payments)</span>
            </label>
            <Input
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="e.g., yourname@okicici or 9876543210@ybl"
            />
            <p className="text-xs text-slate-500 mt-1">
              Friends &amp; group members can tap &ldquo;Pay via UPI&rdquo; or scan your QR code when settling with you.
            </p>
          </div>
          <Button onClick={() => updateProfile.mutate()} disabled={updateProfile.isPending}>
            Save Profile
          </Button>
        </Card>

        <Card className="p-6 space-y-4">
          <div>
            <h2 className="font-semibold text-lg flex items-center gap-2">
              <Palette className="w-5 h-5 text-accent" /> Accent Color &amp; Theme
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Choose your preferred color palette across buttons, active tabs, and dashboard hero.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {(
              [
                { id: 'neutral', label: 'Neutral Slate', swatch: 'from-slate-600 to-slate-700' },
                { id: 'teal', label: 'Teal & Emerald', swatch: 'from-teal-500 to-emerald-600' },
                { id: 'indigo', label: 'Indigo & Violet', swatch: 'from-indigo-600 to-violet-600' },
                { id: 'blue', label: 'Ocean Blue', swatch: 'from-blue-600 to-cyan-600' },
                { id: 'rose', label: 'Rose & Coral', swatch: 'from-rose-600 to-orange-600' },
                { id: 'amber', label: 'Amber & Gold', swatch: 'from-amber-600 to-orange-600' },
              ] as const
            ).map((opt) => {
              const active = accentColor === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAccentColor(opt.id);
                    updateAccent.mutate(opt.id);
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border transition cursor-pointer ${
                    active
                      ? 'border-slate-900 dark:border-white bg-stone-100 dark:bg-white/[0.1] shadow-xs'
                      : 'border-stone-200 dark:border-white/[0.1] hover:bg-stone-50 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full bg-gradient-to-br ${opt.swatch} inline-flex items-center justify-center text-white`}
                  >
                    {active && <Check className="w-2.5 h-2.5" />}
                  </span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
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
