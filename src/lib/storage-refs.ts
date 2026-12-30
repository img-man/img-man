// SPDX-License-Identifier: Apache-2.0
import { Asset, AssetVersion } from '@/models';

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

  const [assets, versions] = await Promise.all([
    Asset.find({
      $or: [
        { storageKey: { $in: keys } },
        { thumbnailStorageKey: { $in: keys } },
        { originalStorageKey: { $in: keys } },
        { 'variants.storageKey': { $in: keys } },
      ],
    })
      .select('storageKey thumbnailStorageKey originalStorageKey variants')
      .lean(),
    AssetVersion.find({
      $or: [
        { storageKey: { $in: keys } },
        { thumbnailStorageKey: { $in: keys } },
        { 'file.variants.storageKey': { $in: keys } },
        { 'file.originalStorageKey': { $in: keys } },
      ],
    })
      .select('file')
      .lean(),
  ]);

  const inUse = new Set([
    ...(assets as StoredKeys[]).flatMap(keysOf),
    ...(versions as unknown as Array<{ file: StoredKeys }>).flatMap((v) => keysOf(v.file)),
  ]);
  return keys.filter((key) => !inUse.has(key));
}
