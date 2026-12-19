'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Users, X } from 'lucide-react';
import { Badge, Button, Card, Input, Select } from '@/components/ui/primitives';
import { useApp } from '@/components/providers/AppProviders';
import { apiFetch } from '@/lib/utils';

interface InviteInfo {
  invitation: {
    role: string;
    expiresAt: string;
    invitedEmail?: string;
    group: {
      _id: string;
      name: string;
      category: string;
      description?: string;
    };
    invitedBy: {
      name: string;
      username: string;
    };
  };
}

export default function ShareInvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { user, loadingUser, refreshUser, toast } = useApp();

  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [regForm, setRegForm] = useState({
    name: '',
    username: '',
    email: '',
    password: '',
    preferredCurrency: 'INR',
  });
  const [loginForm, setLoginForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');

  const { data, isLoading, error: loadError } = useQuery({
    queryKey: ['invite-info', token],
    queryFn: () => apiFetch<InviteInfo>(`/api/invitations/${token}/info`),
  });

  const respondInvite = useMutation({
    mutationFn: (action: 'accept' | 'decline') =>
      apiFetch<{ status: string; groupId?: string }>(`/api/invitations/${token}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      }),
    onSuccess: (res, action) => {
      if (action === 'accept' && res.groupId) {
        toast('Joined group!', 'success');
        router.push(`/groups/${res.groupId}`);
      } else {
        toast('Invitation declined', 'info');
        router.push('/groups');
      }
    },
    onError: (err: Error) => toast(err.message, 'error'),
  });

  const registerAndJoin = useMutation({
    mutationFn: () =>
      apiFetch<{ joinedGroupId?: string | null }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ ...regForm, inviteToken: token }),
      }),
    onSuccess: async (res) => {
      await refreshUser();
      toast('Profile created and added to group!', 'success');
      router.push(res.joinedGroupId ? `/groups/${res.joinedGroupId}` : '/groups');
    },
    onError: (err: Error) => setError(err.message),
  });

  const loginAndJoin = useMutation({
    mutationFn: () =>
      apiFetch<{ joinedGroupId?: string | null }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ ...loginForm, rememberMe: true, inviteToken: token }),
      }),
    onSuccess: async (res) => {
      await refreshUser();
      toast('Signed in and added to group!', 'success');
      router.push(res.joinedGroupId ? `/groups/${res.joinedGroupId}` : '/groups');
    },
    onError: (err: Error) => setError(err.message),
  });

  if (isLoading || loadingUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0b0f19]">
        <div className="h-8 w-8 rounded-full border-4 border-indigo-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (loadError || !data?.invitation) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-[#0b0f19]">
        <Card className="max-w-md w-full p-8 text-center space-y-4">
          <h1 className="text-xl font-bold">Invalid or Expired Invite</h1>
          <p className="text-sm text-slate-500">
            This invite link is no longer active. Ask a group member to generate a new invite link.
          </p>
          <Link href="/">
            <Button>Go to SplitPro</Button>
          </Link>
        </Card>
      </div>
    );
  }

  const inv = data.invitation;

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-[#0b0f19]">
      <Card className="max-w-md w-full p-8 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{inv.group.name}</h1>
              <Badge variant="indigo" className="capitalize">
                {inv.group.category}
              </Badge>
            </div>
            <p className="text-xs text-slate-500">
              Invited by <strong>{inv.invitedBy?.name}</strong> (@{inv.invitedBy?.username})
            </p>
          </div>
        </div>

        {inv.group.description && (
          <p className="text-sm text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl">
            {inv.group.description}
          </p>
        )}

        {user ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Signed in as <strong>{user.name}</strong> ({user.email}). Would you like to join this
              group?
            </p>
            <div className="flex gap-3">
              <Button
                variant="outline"
                className="flex-1"
                disabled={respondInvite.isPending}
                onClick={() => respondInvite.mutate('decline')}
              >
                <X className="w-4 h-4" /> Decline
              </Button>
              <Button
                variant="success"
                className="flex-1"
                disabled={respondInvite.isPending}
                onClick={() => respondInvite.mutate('accept')}
              >
                <Check className="w-4 h-4" /> Confirm &amp; Join
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 text-xs">
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`flex-1 py-2 rounded-lg font-medium cursor-pointer ${
                  mode === 'register'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Create Profile &amp; Join
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`flex-1 py-2 rounded-lg font-medium cursor-pointer ${
                  mode === 'login'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sign In &amp; Join
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs">
                {error}
              </div>
            )}

            {mode === 'register' ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setError('');
                  registerAndJoin.mutate();
                }}
                className="space-y-3"
              >
                <Input
                  required
                  placeholder="Full Name"
                  value={regForm.name}
                  onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                />
                <Input
                  required
                  placeholder="Username"
                  value={regForm.username}
                  onChange={(e) => setRegForm({ ...regForm, username: e.target.value })}
                />
                <Input
                  type="email"
                  required
                  placeholder="Email"
                  value={regForm.email}
                  onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                />
                <Input
                  type="password"
                  required
                  placeholder="Password (min 8 chars, upper, lower & number)"
                  value={regForm.password}
                  onChange={(e) => setRegForm({ ...regForm, password: e.target.value })}
                />
                <Select
                  value={regForm.preferredCurrency}
                  onChange={(e) => setRegForm({ ...regForm, preferredCurrency: e.target.value })}
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                </Select>
                <Button type="submit" className="w-full" disabled={registerAndJoin.isPending}>
                  {registerAndJoin.isPending ? 'Creating Profile...' : 'Create Profile & Join Group'}
                </Button>
              </form>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setError('');
                  loginAndJoin.mutate();
                }}
                className="space-y-3"
              >
                <Input
                  type="email"
                  required
                  placeholder="Email"
                  value={loginForm.email}
                  onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                />
                <Input
                  type="password"
                  required
                  placeholder="Password"
                  value={loginForm.password}
                  onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                />
                <Button type="submit" className="w-full" disabled={loginAndJoin.isPending}>
                  {loginAndJoin.isPending ? 'Signing In...' : 'Sign In & Join Group'}
                </Button>
              </form>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
