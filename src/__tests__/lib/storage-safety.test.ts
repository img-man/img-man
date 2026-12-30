// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ find: vi.fn() }));
vi.mock('@/models', () => ({ Asset: { find: m.find } }));

import { isOrgStorageKey } from '@/lib/storage-keys';
import { unreferencedKeys } from '@/lib/storage-refs';

const ORG = '507f1f77bcf86cd799439011';

beforeEach(() => vi.clearAllMocks());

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
});
