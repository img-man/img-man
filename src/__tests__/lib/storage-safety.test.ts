// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ find: vi.fn(), versions: vi.fn() }));
vi.mock('@/models', () => ({
  Asset: { find: m.find },
  AssetVersion: { find: m.versions },
}));

import { isOrgStorageKey } from '@/lib/storage-keys';
import { unreferencedKeys } from '@/lib/storage-refs';

const ORG = '507f1f77bcf86cd799439011';

const rows = (value: unknown[]) => ({
  select: () => ({ lean: () => Promise.resolve(value) }),
});

beforeEach(() => {
  vi.clearAllMocks();
  m.versions.mockReturnValue(rows([]));
});

describe('isOrgStorageKey', () => {
  it('accepts the keys the app creates for this organization', () => {
    for (const key of [
      `${ORG}/a.png`,
      `orgs/${ORG}/assets/1_a.png`,
      `assets/${ORG}/x/a.png`,
      `variants/${ORG}/asset/a.png`,
      `thumbnails/${ORG}/a.webp`,
    ]) {
      expect(isOrgStorageKey(key, ORG)).toBe(true);
    }
  });

  it('rejects other keys', () => {
    for (const key of [
      '607f1f77bcf86cd799439022/a.png',
      `branding/${ORG}/logo.png`,
      `${ORG}/../607f1f77bcf86cd799439022/a.png`,
      `uploads/${ORG}.png`,
      42,
    ]) {
      expect(isOrgStorageKey(key, ORG)).toBe(false);
    }
  });
});

describe('unreferencedKeys', () => {
  it('keeps the files that a copy still uses', async () => {
    m.find.mockReturnValue({
      select: () => ({
        lean: () => Promise.resolve([{ storageKey: 'shared.png' }]),
      }),
    });

    const keys = await unreferencedKeys([
      {
        storageKey: 'shared.png',
        thumbnailStorageKey: 'thumb.webp',
        variants: [{ storageKey: 'variant.png' }],
      },
    ]);

    expect(keys).toEqual(['thumb.webp', 'variant.png']);
  });

  it('keeps the files of saved versions', async () => {
    m.find.mockReturnValue(rows([]));
    m.versions.mockReturnValue(rows([{ file: { storageKey: 'v1.png' } }]));

    await expect(
      unreferencedKeys([{ storageKey: 'v1.png', thumbnailStorageKey: 't.webp' }]),
    ).resolves.toEqual(['t.webp']);
  });
});
