// SPDX-License-Identifier: Apache-2.0
import { Asset } from '@/models';

interface StoredKeys {
  storageKey?: string | null;
  thumbnailStorageKey?: string | null;
  originalStorageKey?: string | null;
  variants?: Array<{ storageKey?: string | null }> | null;
}

function keysOf(asset: StoredKeys): string[] {
  return [
    asset.storageKey,
    asset.thumbnailStorageKey,
    asset.originalStorageKey,
    ...(asset.variants ?? []).map((v) => v?.storageKey),
  ].filter((key): key is string => !!key);
}

/**
 * The files of deleted assets that no other asset still uses. Copies share
 * their original's files. Call this after the asset documents are deleted.
 */
export async function unreferencedKeys(deleted: StoredKeys[]): Promise<string[]> {
  const keys = [...new Set(deleted.flatMap(keysOf))];
  if (keys.length === 0) return [];

  const users = await Asset.find({
    $or: [
      { storageKey: { $in: keys } },
      { thumbnailStorageKey: { $in: keys } },
      { originalStorageKey: { $in: keys } },
      { 'variants.storageKey': { $in: keys } },
    ],
  })
    .select('storageKey thumbnailStorageKey originalStorageKey variants')
    .lean();

  const inUse = new Set((users as StoredKeys[]).flatMap(keysOf));
  return keys.filter((key) => !inUse.has(key));
}
