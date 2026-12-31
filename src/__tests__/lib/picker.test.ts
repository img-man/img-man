// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ token: vi.fn(), key: vi.fn(), folder: vi.fn(), subtree: vi.fn() }));

vi.mock('@/lib/db', () => ({ connectToDatabase: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn() }));
vi.mock('@/lib/folder-tree', () => ({ folderSubtreeIds: m.subtree }));
vi.mock('@/models', () => ({
  PickerToken: { findOne: () => ({ lean: () => Promise.resolve(m.token()) }) },
  ApiKey: { findOne: () => ({ lean: () => Promise.resolve(m.key()) }) },
  Folder: { exists: () => Promise.resolve(m.folder()) },
}));

import { pickerAccess, pickerOrigin } from '@/lib/picker-token';

describe('pickerOrigin', () => {
  it('keeps only the origin', () => {
    expect(pickerOrigin('https://shop.example.com/admin?x=1')).toBe('https://shop.example.com');
    expect(pickerOrigin('http://localhost:3000')).toBe('http://localhost:3000');
  });

  it.each(['http://shop.example.com', 'javascript:alert(1)', 'https://a.com;b', '*', '', 7])(
    'refuses %s',
    (value) => expect(pickerOrigin(value)).toBeNull(),
  );
});

describe('pickerAccess', () => {
  beforeEach(() => {
    m.token.mockReturnValue({
      orgId: 'o1',
      apiKeyId: 'k1',
      folderId: 'f1',
      origin: 'https://shop.example.com',
      canUpload: false,
      expiresAt: new Date(Date.now() + 60_000),
    });
    m.key.mockReturnValue({ rateLimit: 60 });
    m.folder.mockReturnValue(true);
    m.subtree.mockImplementation(async (_org: string, root: string) =>
      root === 'f1' ? ['f1', 'f2'] : ['other'],
    );
  });

  it('gives the folder and what is under it', async () => {
    await expect(pickerAccess('imgp_x')).resolves.toMatchObject({ folderIds: ['f1', 'f2'] });
  });

  it('ignores other kinds of token', async () => {
    await expect(pickerAccess('imgt_x')).resolves.toBeNull();
    await expect(pickerAccess('img_x')).resolves.toBeNull();
  });

  it.each([
    ['an expired token', () => m.token.mockReturnValue({ expiresAt: new Date(0) })],
    ['a revoked key', () => m.key.mockReturnValue({ isRevoked: true })],
    ['an expired key', () => m.key.mockReturnValue({ expiresAt: new Date(0) })],
    ['a deleted folder', () => m.folder.mockReturnValue(null)],
    ['a folder moved outside the key', () => m.key.mockReturnValue({ folderScope: 'elsewhere' })],
  ])('refuses %s', async (_name, break_) => {
    break_();
    await expect(pickerAccess('imgp_x')).resolves.toBeNull();
  });
});
