// SPDX-License-Identifier: Apache-2.0
/**
 * Replacing a file keeps the asset's id and URL. The asset's own file fields
 * always mirror the current version, so readers need not know about versions.
 */
import { Asset, AssetVersion, Organization, User } from '@/models';
import { getGcsBucket } from '@/lib/storage';
import { unreferencedKeys } from '@/lib/storage-refs';

export const VERSIONS_KEPT = 10;
/** Signed URLs last up to an hour, so a superseded file outlives them. */
const PRUNE_DELAY_MS = 60 * 60 * 1000;

/** Fields that describe the file. Name, folder and sharing belong to the asset. */
const FILE_FIELDS = [
  'storageKey', 'thumbnailStorageKey', 'thumbnailBase64', 'mimeType', 'sizeBytes',
  'width', 'height', 'duration', 'pageCount', 'fileCategory', 'blurHash', 'variants',
  'faces', 'originalAiTags', 'aiTagsGenerated', 'embedding', 'embeddingModel',
  'embeddedAt', 'perceptualHash', 'dominantColors', 'exif', 'originalStorageKey', 'edits',
] as const;

export type VersionFile = Partial<Record<(typeof FILE_FIELDS)[number], unknown>> & {
  storageKey: string;
  mimeType: string;
  sizeBytes: number;
};

interface VersionedAsset {
  _id: unknown;
  orgId: unknown;
  storageKey: string;
  currentVersion?: number;
  uploadedById?: unknown;
  [field: string]: unknown;
}

export class VersionError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function snapshot(asset: VersionedAsset): VersionFile {
  const source = (
    typeof asset.toObject === 'function' ? (asset.toObject as () => unknown)() : asset
  ) as Record<string, unknown>;
  return Object.fromEntries(
    FILE_FIELDS.filter((f) => source[f] !== undefined).map((f) => [f, source[f]]),
  ) as VersionFile;
}

/** Point the asset at `file`, unless somebody else changed it in the meantime. */
async function promote(asset: VersionedAsset, file: VersionFile, number: number) {
  const set: Record<string, unknown> = { currentVersion: number };
  const unset: Record<string, 1> = {};
  for (const field of FILE_FIELDS) {
    if (file[field] === undefined || file[field] === null) unset[field] = 1;
    else set[field] = file[field];
  }
  const result = await Asset.updateOne(
    { _id: asset._id, orgId: asset.orgId, storageKey: asset.storageKey },
    { $set: set, $unset: { ...unset, pendingReplace: 1 } },
  );
  if (result.modifiedCount === 0) {
    throw new VersionError('The asset changed while you were replacing it', 409);
  }
}

/** Keep the current file's row up to date with what was learnt about it since. */
async function saveCurrent(asset: VersionedAsset) {
  const file = snapshot(asset);
  await AssetVersion.updateOne(
    { assetId: asset._id, number: asset.currentVersion ?? 1 },
    {
      $set: {
        file,
        storageKey: file.storageKey,
        thumbnailStorageKey: file.thumbnailStorageKey,
        supersededAt: new Date(),
      },
      $setOnInsert: { orgId: asset.orgId, createdById: asset.uploadedById },
    },
    { upsert: true },
  );
}

async function adjustUsage(orgId: unknown, bytes: number) {
  if (bytes) {
    await Organization.updateOne({ _id: String(orgId) }, { $inc: { 'usage.storageBytes': bytes } });
  }
}

/** Delete version rows, then whichever of their files nothing else uses. */
async function removeRows(
  orgId: unknown,
  rows: Array<{ _id: unknown; file: VersionFile }>,
) {
  // A row that is being made current again has no `supersededAt`, so one of
  // the two wins and a file in use is never deleted.
  const removed: typeof rows = [];
  for (const row of rows) {
    const { deletedCount } = await AssetVersion.deleteOne({
      _id: row._id,
      supersededAt: { $ne: null },
    });
    if (deletedCount) removed.push(row);
  }
  if (removed.length === 0) return;
  rows = removed;
  const bucket = await getGcsBucket(String(orgId));
  const keys = await unreferencedKeys(rows.map((r) => r.file as { storageKey: string }));
  await Promise.allSettled(keys.map((key) => bucket.file(key).delete({ ignoreNotFound: true })));
  await adjustUsage(orgId, -rows.reduce((sum, r) => sum + (Number(r.file.sizeBytes) || 0), 0));
}

/** Store `file` as a new version of the asset and make it current. */
export async function addVersion(
  asset: VersionedAsset,
  file: VersionFile,
  by: { userId?: string; note?: string; edit?: boolean } = {},
): Promise<number> {
  // An edit is the same picture, so what is known about it still holds. A
  // replacement is a different one and starts clean.
  if (by.edit) {
    file = { ...snapshot(asset), thumbnailStorageKey: undefined, variants: [], ...file };
  }
  await saveCurrent(asset);
  const latest = await AssetVersion.findOne({ assetId: asset._id })
    .sort({ number: -1 })
    .select('number')
    .lean();
  const number = ((latest as { number?: number } | null)?.number ?? 1) + 1;

  let row: { _id: unknown };
  try {
    row = await AssetVersion.create({
      orgId: asset.orgId,
      assetId: asset._id,
      number,
      file,
      storageKey: file.storageKey,
      thumbnailStorageKey: file.thumbnailStorageKey,
      createdById: by.userId || undefined,
      note: by.note,
    });
  } catch (err) {
    // Two changes at once ask for the same number.
    if ((err as { code?: number }).code === 11000) {
      throw new VersionError('The asset changed while you were replacing it', 409);
    }
    throw err;
  }
  try {
    await promote(asset, file, number);
  } catch (err) {
    await AssetVersion.deleteOne({ _id: row._id });
    throw err;
  }
  await adjustUsage(asset.orgId, file.sizeBytes);

  const old = await AssetVersion.find({ assetId: asset._id, number: { $ne: number } })
    .sort({ number: -1 })
    .skip(VERSIONS_KEPT - 1)
    .lean();
  await removeRows(
    asset.orgId,
    (old as unknown as Array<{ _id: unknown; file: VersionFile; supersededAt?: Date }>).filter(
      (r) => r.supersededAt && Date.now() - new Date(r.supersededAt).getTime() > PRUNE_DELAY_MS,
    ),
  );
  return number;
}

/** The asset's versions, newest first, with the number that is current. */
export async function listVersions(asset: VersionedAsset) {
  const rows = await AssetVersion.find({ assetId: asset._id }).sort({ number: -1 }).lean();
  const users = await User.find({ _id: { $in: rows.map((r) => r.createdById).filter(Boolean) } })
    .select('name email')
    .lean();
  const names = new Map(users.map((u) => [String(u._id), u.name || u.email]));
  const current = asset.currentVersion ?? 1;
  return {
    current,
    versions: rows.map((r) => ({
      number: r.number,
      current: r.number === current,
      thumbnail: r.file?.thumbnailBase64 ?? null,
      sizeBytes: r.file?.sizeBytes,
      width: r.file?.width,
      height: r.file?.height,
      createdAt: r.createdAt,
      author: names.get(String(r.createdById)) ?? null,
      note: r.note ?? null,
    })),
  };
}

/** Switch back to an older version. Nothing is uploaded or deleted. */
export async function makeCurrent(asset: VersionedAsset, number: number) {
  if (number === (asset.currentVersion ?? 1)) return;
  // Claim the row first, so that it cannot be deleted while being promoted.
  const row = await AssetVersion.findOneAndUpdate(
    { assetId: asset._id, number },
    { $set: { supersededAt: null } },
  ).lean();
  if (!row) throw new VersionError('Version not found', 404);
  try {
    await saveCurrent(asset);
    await promote(asset, (row as unknown as { file: VersionFile }).file, number);
  } catch (err) {
    await AssetVersion.updateOne({ assetId: asset._id, number }, { $set: { supersededAt: new Date() } });
    throw err;
  }
}

export async function deleteVersion(asset: VersionedAsset, number: number) {
  if (number === (asset.currentVersion ?? 1)) {
    throw new VersionError('The current version cannot be deleted', 400);
  }
  const row = await AssetVersion.findOne({ assetId: asset._id, number }).lean();
  if (!row) throw new VersionError('Version not found', 404);
  await removeRows(asset.orgId, [row as unknown as { _id: unknown; file: VersionFile }]);
}

/**
 * For permanent asset deletion. Removes every version row and returns their
 * files, for the caller to delete together with the assets' own.
 */
export async function takeVersions(orgId: unknown, assetIds: unknown[]) {
  const filter = { orgId, assetId: { $in: assetIds } };
  const rows = (await AssetVersion.find(filter).select('file').lean()) as unknown as Array<{
    file: VersionFile;
  }>;
  await AssetVersion.deleteMany(filter);
  return rows.map((r) => r.file as { storageKey: string });
}
