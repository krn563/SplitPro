'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Button, Card, Input } from '@/components/ui/primitives';
import { apiFetch } from '@/lib/utils';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [devResetToken, setDevResetToken] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ sent: boolean; resetToken?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: JSON.stringify({ email }),
        }
      );
      setSent(true);
      if (res.resetToken) {
        setDevResetToken(res.resetToken);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to request password reset');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-slate-50 dark:bg-[#0b0f19]">
      <Card className="w-full max-w-md p-8">
        <div className="flex items-center gap-2.5 mb-6">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white font-bold">
            S
          </div>
          <span className="font-bold text-xl">SplitPro</span>
        </div>

        <h1 className="text-2xl font-bold mb-2">Forgot Password</h1>
        <p className="text-sm text-slate-500 mb-6">
          Enter your email to receive a secure password reset link (valid for 1 hour).
        </p>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-sm">
            {error}
          </div>
        )}

        {sent ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm">
              If an active account exists for <strong>{email}</strong>, a password reset link has
              been sent.
            </div>

            {devResetToken && (
              <div className="p-4 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs space-y-2">
                <p className="font-semibold text-indigo-900 dark:text-indigo-200">
                  Development Mode Reset Link:
                </p>
                <Link href={`/reset-password?token=${devResetToken}`}>
                  <Button className="w-full" size="sm">
                    Reset Password Now &rarr;
                  </Button>
                </Link>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1.5">Email Address</label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Sending...' : 'Send Reset Link'}
            </Button>
          </form>
        )}

        <div className="mt-6 flex items-center justify-between text-xs text-slate-500">
          <Link href="/login" className="text-indigo-600 hover:underline">
            &larr; Back to login
          </Link>
          <Link href="/reset-password" className="text-indigo-600 hover:underline">
            Have a reset token?
          </Link>
        </div>
      </Card>
    </div>
  );
}
