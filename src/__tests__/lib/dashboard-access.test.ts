// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ org: vi.fn(), membership: vi.fn(), user: vi.fn() }));
const query = (fn: () => unknown) => ({ select: () => ({ lean: () => Promise.resolve(fn()) }) });

vi.mock('@/lib/db', () => ({ connectToDatabase: vi.fn() }));
vi.mock('@/models', () => ({
  Organization: { findById: () => query(m.org) },
  OrgMembership: { findOne: () => query(m.membership) },
  User: { findOne: () => query(m.user) },
}));

import { cookieSessionAllowed, oauthAllowed } from '@/lib/dashboard-access';

const member = { _id: 'u2', email: 'm@example.com', orgId: 'o1' };

beforeEach(() => {
  vi.clearAllMocks();
  m.org.mockReturnValue({ ownerId: 'u1' });
  m.user.mockReturnValue(member);
  m.membership.mockReturnValue({ role: 'editor', dashboardLogin: true });
});

describe('cookie sessions', () => {
  const allowed = (signedInAt = Date.now(), change = false) =>
    cookieSessionAllowed(undefined, 'm@example.com', signedInAt, change);

  it('lets in a member whose access is on', async () => {
    await expect(allowed()).resolves.toBe(true);
  });

  it('refuses a member without it, even an admin', async () => {
    m.membership.mockReturnValue({ role: 'admin' });
    await expect(allowed()).resolves.toBe(false);
  });

  it('always lets in the owner', async () => {
    m.org.mockReturnValue({ ownerId: 'u2' });
    m.membership.mockReturnValue(null);
    await expect(allowed()).resolves.toBe(true);
  });

  it('ends sessions from before a password change', async () => {
    m.user.mockReturnValue({ ...member, passwordChangedAt: new Date() });
    await expect(allowed(Date.now() - 60_000)).resolves.toBe(false);
  });

  it('refuses a session whose address is no longer the account’s', async () => {
    const id = '507f1f77bcf86cd799439011';
    await expect(cookieSessionAllowed(id, 'old@example.com', Date.now(), false)).resolves.toBe(false);
    m.user.mockReturnValue(null);
    await expect(cookieSessionAllowed(id, 'm@example.com', Date.now(), false)).resolves.toBe(false);
  });

  it('allows a temporary password only to change itself', async () => {
    m.user.mockReturnValue({ ...member, mustChangeCredentials: true });
    await expect(allowed()).resolves.toBe(false);
    await expect(allowed(Date.now(), true)).resolves.toBe(true);
  });
});

describe('Google and GitHub', () => {
  it('refuses members, even with access on', async () => {
    await expect(oauthAllowed('m@example.com')).resolves.toBe(false);
  });

  it('allows someone who has no account yet', async () => {
    m.user.mockReturnValue(null);
    await expect(oauthAllowed('new@example.com')).resolves.toBe(true);
  });
});
