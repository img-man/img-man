// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({
  auth: vi.fn(),
  assetCreate: vi.fn(),
  assetFind: vi.fn(),
  assetCount: vi.fn(),
  folderFind: vi.fn(),
  folderFindOne: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ connectToDatabase: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({
  authenticateApiRequest: m.auth,
  isErrorResponse: () => false,
  addCorsHeaders: (res: unknown) => res,
  applyFolderScope: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/storage', () => ({
  getSignedDownloadUrl: vi.fn().mockResolvedValue('https://signed.url'),
  getSignedUploadUrl: vi.fn().mockResolvedValue('https://upload.url'),
  uploadBuffer: vi.fn(),
}));
vi.mock('@/models', () => ({
  Asset: { create: m.assetCreate, find: m.assetFind, countDocuments: m.assetCount },
  Folder: { find: m.folderFind, findOne: m.folderFindOne },
  Organization: {
    findById: () => ({ lean: () => Promise.resolve({ slug: 'acme', ownerId: 'owner1' }) }),
  },
}));

import { POST as signedUrl } from '@/app/api/v1/upload/signed-url/route';
import { GET as listAssets } from '@/app/api/v1/assets/route';
import { GET as listFolders } from '@/app/api/v1/folders/route';

const ROOT = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const CHILD = 'bbbbbbbbbbbbbbbbbbbbbbbb';
const GRANDCHILD = 'cccccccccccccccccccccccc';
const OTHER = 'dddddddddddddddddddddddd';

const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) });
const get = (path: string) => new NextRequest(`http://localhost${path}`);
const upload = (body: Record<string, unknown>) =>
  signedUrl(
    new NextRequest('http://localhost/api/v1/upload/signed-url', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );

let folderQueries: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.clearAllMocks();
  folderQueries = [];
  m.auth.mockResolvedValue({ orgId: 'org1', allowedDomains: [], permissions: ['read', 'write'] });
  m.assetCreate.mockResolvedValue({ _id: 'asset1' });
  m.assetFind.mockReturnValue({
    sort: () => ({ skip: () => ({ limit: () => lean([]) }) }),
  });
  m.assetCount.mockResolvedValue(0);
  m.folderFindOne.mockImplementation((q: { _id: string }) =>
    lean(q._id === OTHER ? null : { _id: q._id }),
  );
  m.folderFind.mockImplementation((q: Record<string, unknown>) => {
    folderQueries.push(q);
    const tree = [
      { _id: ROOT, parentId: null },
      { _id: CHILD, parentId: ROOT },
      { _id: GRANDCHILD, parentId: CHILD },
    ];
    return { select: () => lean(tree), sort: () => lean([]) };
  });
});

describe('POST /v1/upload/signed-url', () => {
  it('records every field the asset model requires', async () => {
    const res = await upload({ fileName: 'a/b.png', contentType: 'image/png', sizeBytes: 5 });

    expect(res.status).toBe(201);
    expect(m.assetCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'a_b.png',
        originalName: 'a_b.png',
        uploadedById: 'owner1',
        fileCategory: 'image',
      }),
    );
  });

  it.each([
    ['an executable', { fileName: 'x.exe', contentType: 'image/png' }],
    ['a disguised executable', { fileName: 'x.exe. ', contentType: 'image/png' }],
    ['a malformed folder id', { fileName: 'x.png', contentType: 'image/png', folderId: 'abc' }],
  ])('refuses %s', async (_label, body) => {
    expect((await upload(body)).status).toBe(400);
    expect(m.assetCreate).not.toHaveBeenCalled();
  });

  it("refuses another organization's folder", async () => {
    const res = await upload({ fileName: 'x.png', contentType: 'image/png', folderId: OTHER });

    expect(res.status).toBe(404);
  });
});

describe('GET /v1/assets', () => {
  it('accepts folder as an alias of folderId', async () => {
    await listAssets(get(`/api/v1/assets?folder=${ROOT}`));

    expect(m.assetCount).toHaveBeenCalledWith(expect.objectContaining({ folderId: ROOT }));
  });

  it('includes the subtree when asked', async () => {
    await listAssets(get(`/api/v1/assets?folderId=${ROOT}&includeSubfolders=true`));

    expect(m.assetCount).toHaveBeenCalledWith(
      expect.objectContaining({ folderId: { $in: [ROOT, CHILD, GRANDCHILD] } }),
    );
  });

  it.each(['folderId=abc', 'fodlerId=1'])('answers 400 to %s', async (query) => {
    expect((await listAssets(get(`/api/v1/assets?${query}`))).status).toBe(400);
  });
});

describe('GET /v1/folders', () => {
  it('lists only the direct children of parent', async () => {
    await listFolders(get(`/api/v1/folders?parent=${ROOT}`));

    expect(folderQueries.at(-1)).toEqual({ orgId: 'org1', parentId: ROOT });
  });

  it('lists everything under parent with recursive=true', async () => {
    await listFolders(get(`/api/v1/folders?parent=${ROOT}&recursive=true`));

    expect(folderQueries.at(-1)).toEqual({
      orgId: 'org1',
      parentId: { $in: [ROOT, CHILD, GRANDCHILD] },
    });
  });

  it.each(['parent=abc', 'folder=1'])('answers 400 to %s', async (query) => {
    expect((await listFolders(get(`/api/v1/folders?${query}`))).status).toBe(400);
  });
});
