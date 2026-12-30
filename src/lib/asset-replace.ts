// SPDX-License-Identifier: Apache-2.0
/**
 * Replacing an asset's file: hand out an upload URL, then verify what arrived
 * and make it the new current version.
 */
import { randomUUID } from 'node:crypto';
import { Asset } from '@/models';
import { getGcsBucket, getSignedUploadUrl } from '@/lib/storage';
import { addVersion, VersionError, type VersionFile } from '@/lib/asset-versions';
import { processAsset } from '@/lib/upload-finalize';
import { isBlockedFileName, sanitizeFileName } from '@/lib/v1-helpers';

interface ReplaceableAsset {
  _id: unknown;
  orgId: unknown;
  storageKey: string;
  mimeType: string;
  fileCategory?: string;
  uploadedById?: unknown;
  pendingReplace?: { storageKey?: string; mimeType?: string } | null;
  [field: string]: unknown;
}

/** Links keep working only if an image stays an image, a PDF a PDF, and so on. */
function family(mimeType: string): string {
  const type = mimeType.split('/')[0];
  return ['image', 'video', 'audio'].includes(type) ? type : mimeType;
}

export async function startReplace(
  asset: ReplaceableAsset,
  body: { fileName?: unknown; contentType?: unknown },
): Promise<{ uploadUrl: string }> {
  const name = typeof body.fileName === 'string' ? sanitizeFileName(body.fileName) : '';
  if (!name || isBlockedFileName(name)) throw new VersionError('fileName is not allowed', 400);
  const mimeType = typeof body.contentType === 'string' ? body.contentType : '';
  if (!mimeType || family(mimeType) !== family(asset.mimeType)) {
    throw new VersionError(`Replace with the same kind of file (${asset.mimeType})`, 400);
  }

  const orgId = String(asset.orgId);
  const ext = name.includes('.') ? name.split('.').pop() : 'bin';
  const storageKey = `${orgId}/${randomUUID()}.${ext}`;
  const uploadUrl = await getSignedUploadUrl(storageKey, mimeType, undefined, undefined, orgId);
  await Asset.updateOne(
    { _id: asset._id, orgId: asset.orgId },
    { $set: { pendingReplace: { storageKey, mimeType } } },
  );
  return { uploadUrl };
}

export async function confirmReplace(
  asset: ReplaceableAsset,
  by: { userId?: string; note?: unknown },
): Promise<number> {
  const { storageKey, mimeType } = asset.pendingReplace ?? {};
  if (!storageKey || !mimeType) throw new VersionError('No replacement is waiting', 409);

  const orgId = String(asset.orgId);
  const bucket = await getGcsBucket(orgId);
  // Only images are read into memory; a video can be very large.
  const isImage = mimeType.startsWith('image/');
  let buffer: Buffer | null = null;
  let sizeBytes: number;
  try {
    if (isImage) {
      [buffer] = await bucket.file(storageKey).download();
      sizeBytes = buffer.length;
    } else {
      const [metadata] = await bucket.file(storageKey).getMetadata();
      sizeBytes = Number(metadata.size) || 0;
    }
  } catch {
    throw new VersionError('The file has not been uploaded yet', 409);
  }

  const file: VersionFile = {
    storageKey,
    mimeType,
    sizeBytes,
    fileCategory: asset.fileCategory,
  };
  if (buffer) Object.assign(file, await imageDetails(buffer, storageKey, orgId));

  const number = await addVersion(asset, file, {
    userId: by.userId,
    note: typeof by.note === 'string' ? by.note.slice(0, 200) : undefined,
  });

  if (mimeType.startsWith('image/')) {
    void processAsset(
      orgId,
      by.userId || String(asset.uploadedById),
      String(asset._id),
      storageKey,
      mimeType,
      file.width as number | undefined,
      file.height as number | undefined,
    );
  }
  return number;
}

/** Size and thumbnails, so the new version looks right as soon as it is current. */
export async function imageDetails(buffer: Buffer, storageKey: string, orgId: string) {
  const sharp = (await import('sharp')).default;
  const resize = (size: number, quality: number) =>
    sharp(buffer)
      .resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality })
      .toBuffer();
  try {
    const [{ width, height }, stored, inline] = await Promise.all([
      sharp(buffer).metadata(),
      resize(400, 80),
      resize(200, 60),
    ]);
    const thumbnailStorageKey = `thumbnails/${storageKey.replace(/\.[^.]+$/, '')}.webp`;
    const bucket = await getGcsBucket(orgId);
    await bucket.file(thumbnailStorageKey).save(stored, { metadata: { contentType: 'image/webp' } });
    return {
      width,
      height,
      thumbnailStorageKey,
      thumbnailBase64: `data:image/webp;base64,${inline.toString('base64')}`,
    };
  } catch {
    throw new VersionError('The file is not a readable image', 400);
  }
}
