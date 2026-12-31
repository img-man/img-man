// SPDX-License-Identifier: Apache-2.0
import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/session';
import { connectToDatabase } from '@/lib/db';
import { Asset, User } from '@/models';
import { getGcsBucket, getSignedDownloadUrl } from '@/lib/storage';
import { randomUUID } from 'node:crypto';
import { addVersion } from '@/lib/asset-versions';
import { imageDetails } from '@/lib/asset-replace';
import sharp from 'sharp';
import { canPerform, type Role } from '@/lib/permissions';

/**
 * POST /api/assets/edit/revert
 * Reverts an asset to its original version (before any overwrites).
 *
 * Body: { assetId: string }
 */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.user?.email) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await connectToDatabase();
  const user = await User.findOne({ email: session.user.email }).lean();
  if (!user?.orgId) {
    return NextResponse.json({ error: 'No organization' }, { status: 400 });
  }

  if (!canPerform((user.role as Role) ?? 'viewer', 'edit')) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
  }

  const { assetId } = await req.json();
  if (!assetId) {
    return NextResponse.json({ error: 'Missing assetId' }, { status: 400 });
  }

  const asset = await Asset.findOne({
    _id: assetId,
    orgId: user.orgId,
    isDeleted: { $ne: true },
  });

  if (!asset) {
    return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  }

  if (!asset.originalStorageKey) {
    return NextResponse.json(
      { error: 'No original version to revert to' },
      { status: 400 },
    );
  }

  try {
    const bucket = await getGcsBucket(String(user.orgId));

    // Download the original backup
    const [originalBuffer] = await bucket.file(asset.originalStorageKey).download();

    // The original becomes a new version, so nothing is written over. Its
    // format is read from the file, since a resize may have changed it since.
    const metadata = await sharp(originalBuffer).metadata();
    const mimeType = metadata.format ? `image/${metadata.format}` : asset.mimeType;
    const storageKey = `${user.orgId}/${randomUUID()}.${metadata.format ?? 'img'}`;
    await bucket.file(storageKey).save(originalBuffer, {
      contentType: mimeType,
      metadata: { cacheControl: 'public, max-age=31536000' },
    });
    const details = await imageDetails(originalBuffer, storageKey, String(user.orgId));
    await addVersion(
      asset,
      {
        storageKey,
        mimeType,
        sizeBytes: originalBuffer.length,
        ...details,
        fileCategory: asset.fileCategory,
      },
      { userId: String(user._id), note: 'Reverted to original', edit: true },
    );
    await Asset.updateOne(
      { _id: assetId },
      { $unset: { originalStorageKey: 1 }, $set: { edits: [] } },
    );

    const url = await getSignedDownloadUrl(storageKey, 60 * 60, undefined, String(user.orgId));

    console.log(`[Edit] Reverted asset ${assetId} to original`);

    return NextResponse.json({
      success: true,
      asset: { _id: assetId, url, width: metadata.width, height: metadata.height },
    });
  } catch (err) {
    console.error('[Edit] Revert error:', err);
    return NextResponse.json(
      { error: 'Failed to revert to original' },
      { status: 500 },
    );
  }
}
