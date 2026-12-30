// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({
  verifyKey: vi.fn(),
  assetFindOne: vi.fn(),
  assetCount: vi.fn(),
  folderFindById: vi.fn(),
  shareFindOne: vi.fn(),
  folderUpdate: vi.fn(),
  folderUpdateMany: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
}));

const TREE = [
  { _id: 'root', parentId: null },
  { _id: 'mine', parentId: 'root' },
  { _id: 'child', parentId: 'mine' },
  { _id: 'other', parentId: 'root' },
];
const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) });

vi.mock('@/lib/db', () => ({ connectToDatabase: vi.fn() }));
vi.mock('@/lib/api-keys', () => ({ verifyApiKey: m.verifyKey }));
vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ allowed: true }),
}));
vi.mock('@/lib/storage', () => ({
  getSignedDownloadUrl: vi.fn().mockResolvedValue('https://signed.url'),
}));
vi.mock('@/models', () => ({
  Asset: { findOne: m.assetFindOne, countDocuments: m.assetCount },
  Folder: {
    find: () => ({ select: () => lean(TREE) }),
    findOne: (q: { _id: string }) => lean(TREE.find((f) => f._id === q._id) ?? null),
    findById: m.folderFindById,
    findOneAndUpdate: m.folderUpdate,
    updateMany: m.folderUpdateMany,
  },
  ShareLink: { findOne: m.shareFindOne },
  AccessToken: {},
  ApiKey: {},
  User: {},
}));

import { GET as getAsset } from '@/app/api/v1/assets/[id]/route';
import { GET as listJobs } from '@/app/api/v1/ai/jobs/route';
import { GET as browseShare } from '@/app/api/share/[token]/assets/route';
import { PATCH as patchFolder } from '@/app/api/v1/folders/[id]/route';
import { propagateAccessMode } from '@/lib/folder-access';
import { shareInScope } from '@/lib/v1-helpers';
import { getActorFromRequest } from '@/lib/actor-auth';

const scopedAuth = { orgId: 'org1', folderScope: 'mine' } as never;
const bearer = (url: string) =>
  new NextRequest(`http://localhost${url}`, { headers: { authorization: 'Bearer img_key' } });

beforeEach(() => {
  vi.clearAllMocks();
  m.verifyKey.mockResolvedValue({
    id: 'k1',
    orgId: 'org1',
    name: 'scoped',
    permissions: ['read', 'write', 'ai'],
    allowedDomains: [],
    rateLimit: 60,
    folderScope: 'mine',
  });
});

describe('a folder-scoped API key', () => {
  it('looks up a single asset only inside its folder', async () => {
    m.assetFindOne.mockReturnValue(lean(null));

    const res = await getAsset(bearer('/api/v1/assets/a1'), {
      params: Promise.resolve({ id: 'a1' }),
    });

    expect(res.status).toBe(404);
    expect(m.assetFindOne).toHaveBeenCalledWith(
      expect.objectContaining({ _id: 'a1', folderId: { $in: ['mine', 'child'] } }),
    );
  });

  it('is refused by organization-wide operations', async () => {
    expect((await listJobs(bearer('/api/v1/ai/jobs'))).status).toBe(403);
  });

  it('cannot use the session-style upload routes', async () => {
    const actor = await getActorFromRequest(bearer('/api/assets/upload-url'), 'write');

    expect((actor as { status: number }).status).toBe(403);
  });

  it.each([
    ['a folder inside', { targetType: 'folder', targetId: 'child' }, true],
    ['a folder outside', { targetType: 'folder', targetId: 'other' }, false],
    ['one folder of two outside', { targetType: 'folder', targetIds: ['child', 'other'] }, false],
    ['the whole organization', { targetType: 'root' }, false],
  ])('judges a share of %s', async (_label, link, allowed) => {
    expect(await shareInScope(scopedAuth, link)).toBe(allowed);
  });

  it('judges an asset share by where every asset lives', async () => {
    m.assetCount.mockResolvedValue(1);

    expect(await shareInScope(scopedAuth, { targetType: 'asset', targetIds: ['a1', 'a2'] })).toBe(false);
  });
});

describe('editing folders with a scoped key', () => {
  const patch = (id: string) =>
    patchFolder(
      new NextRequest(`http://localhost/api/v1/folders/${id}`, {
        method: 'PATCH',
        headers: { authorization: 'Bearer img_key' },
        body: JSON.stringify({ name: 'renamed' }),
      }),
      { params: Promise.resolve({ id }) },
    );

  it('allows a folder inside the scope', async () => {
    m.folderUpdate.mockReturnValue(lean({ _id: 'child', name: 'renamed' }));

    expect((await patch('child')).status).toBe(200);
  });

  it('refuses a folder outside it', async () => {
    expect((await patch('other')).status).toBe(403);
    expect(m.folderUpdate).not.toHaveBeenCalled();
  });
});

describe('cascading folder access', () => {
  it('follows parentId, not the folder name', async () => {
    await propagateAccessMode('org1', { _id: 'mine', name: 'other', path: '/' } as never);

    expect(m.folderUpdateMany).toHaveBeenCalledWith(
      { orgId: 'org1', _id: { $in: ['child'] } },
      expect.anything(),
    );
  });
});

describe('browsing a folder share', () => {
  const browse = (folderId: string) => {
    m.shareFindOne.mockReturnValue(
      lean({ isActive: true, targetType: 'folder', targetId: 'mine', includeNested: true, orgId: 'org1' }),
    );
    return browseShare(
      new NextRequest(`http://localhost/api/share/t/assets?folderId=${folderId}`),
      { params: Promise.resolve({ token: 't' }) },
    );
  };

  it.each(['other', 'root', 'unknown'])('refuses the folder %s', async (folderId) => {
    expect((await browse(folderId)).status).toBe(403);
  });
});
