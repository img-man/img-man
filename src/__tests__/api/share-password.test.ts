// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import bcrypt from 'bcryptjs';

const m = vi.hoisted(() => ({
  findOne: vi.fn(),
  update: vi.fn(),
  limit: vi.fn(),
  assetFind: vi.fn(),
  selected: [] as string[],
}));

vi.mock('@/lib/db', () => ({ connectToDatabase: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: m.limit }));
vi.mock('@/lib/auth-context', () => ({ requirePermission: vi.fn() }));
vi.mock('@/lib/storage', () => ({ getSignedDownloadUrl: vi.fn().mockResolvedValue('https://u') }));
vi.mock('@/models', () => ({
  ShareLink: { findOne: m.findOne, findByIdAndUpdate: m.update },
  Asset: {
    find: m.assetFind,
    findById: () => ({ select: () => ({ lean: () => Promise.resolve({ name: 'a.png' }) }) }),
  },
  Folder: {},
  Organization: {
    findById: () => ({ select: () => ({ lean: () => Promise.resolve({ name: 'Acme' }) }) }),
  },
}));

import { GET as resolveShare } from '@/app/api/share/[token]/route';
import { GET as listAssets } from '@/app/api/share/[token]/assets/route';

const PASSWORD = 'pässword 1';
const context = { params: Promise.resolve({ token: 't' }) };

/** Behaves like the model: the password comes back only when selected. */
function givenLink(password: string | null) {
  const link = { _id: 'l1', isActive: true, targetType: 'asset', targetId: 'a1', orgId: 'o1' };
  m.findOne.mockImplementation((_query: unknown, projection?: string) => ({
    lean: () => Promise.resolve(projection === '+password' ? { ...link, password } : link),
  }));
}

const assets = (password?: string) =>
  listAssets(
    new NextRequest('http://localhost/api/share/t/assets', {
      headers: password ? { 'x-share-password': encodeURIComponent(password) } : {},
    }),
    context,
  );

beforeEach(() => {
  vi.clearAllMocks();
  m.limit.mockResolvedValue({ allowed: true });
  m.assetFind.mockReturnValue({
    select: () => ({ lean: () => Promise.resolve([{ _id: 'a1', name: 'a.png', storageKey: 'k' }]) }),
  });
});

describe('a password-protected share', () => {
  let hash = '';
  beforeEach(async () => {
    hash = await bcrypt.hash(PASSWORD, 4);
    givenLink(hash);
  });

  it('tells the page to ask for the password', async () => {
    const res = await resolveShare(new NextRequest('http://localhost/api/share/t'), context);

    expect((await res.json()).share.requiresPassword).toBe(true);
  });

  it.each([undefined, 'wrong'])('lists nothing with password %s', async (password) => {
    const res = await assets(password);

    expect(res.status).toBe(401);
    expect(m.assetFind).not.toHaveBeenCalled();
  });

  it('lists the assets with the right password', async () => {
    expect((await assets(PASSWORD)).status).toBe(200);
  });

  it('stops repeated guessing', async () => {
    m.limit.mockResolvedValue({ allowed: false });

    expect((await assets(PASSWORD)).status).toBe(429);
  });
});

describe('the guess limit', () => {
  it('is counted per visitor as well as per link', async () => {
    givenLink(await bcrypt.hash(PASSWORD, 4));

    await listAssets(
      new NextRequest('http://localhost/api/share/t/assets', {
        headers: {
          'x-share-password': encodeURIComponent(PASSWORD),
          'x-forwarded-for': '203.0.113.7, 10.0.0.1',
        },
      }),
      context,
    );

    expect(m.limit).toHaveBeenCalledWith('sharepw:t:203.0.113.7', 60);
    expect(m.limit).toHaveBeenCalledWith('sharepw:t', 600);
  });
});

describe('an open share', () => {
  it('needs no password', async () => {
    givenLink(null);

    expect((await assets()).status).toBe(200);
  });
});
