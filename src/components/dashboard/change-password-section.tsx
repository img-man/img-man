// SPDX-License-Identifier: Apache-2.0
'use client';

/** Change your own password. Signs you out, so you sign in with the new one. */
import { useState } from 'react';
import { signOut } from 'next-auth/react';

export function ChangePasswordSection() {
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNext] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    const res = await fetch('/api/auth/change-credentials', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    if (res.ok) return signOut({ callbackUrl: '/signin' });
    const data = await res.json().catch(() => ({}));
    setError(data.error ?? 'Could not change the password');
    setSaving(false);
  };

  const field = (id: string, label: string, value: string, set: (v: string) => void, auto: string) => (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-dash-text2">
        {label}
      </label>
      <input
        id={id}
        type="password"
        autoComplete={auto}
        required
        value={value}
        onChange={(e) => set(e.target.value)}
        className="w-full rounded-lg border border-dash-border bg-dash-surface px-3 py-2 text-sm text-dash-text outline-none focus:border-primary"
      />
    </div>
  );

  return (
    <section className="rounded-xl border border-dash-border bg-dash-surface p-6">
      <h2 className="text-sm font-semibold text-dash-text">Change password</h2>
      <p className="mt-1 text-xs text-dash-text2">
        At least 12 characters with a lowercase letter, an uppercase letter and a number. You will be
        signed out.
      </p>
      <form onSubmit={submit} className="mt-4 max-w-sm space-y-3">
        {field('current-password', 'Current password', currentPassword, setCurrent, 'current-password')}
        {field('new-password', 'New password', newPassword, setNext, 'new-password')}
        {error && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-[var(--im-primary)] px-4 py-2 text-sm font-medium text-[var(--im-primary-fg)] disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Change password'}
        </button>
      </form>
    </section>
  );
}
