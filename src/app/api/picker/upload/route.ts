// SPDX-License-Identifier: Apache-2.0
/**
 * POST /api/picker/upload  (multipart: file, folderId)
 * Auth: Bearer imgp_... with uploads allowed. Images only.
 */
import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { connectToDatabase } from '@/lib/db';
import { bearer, pickerAccess, pickerLimit } from '@/lib/picker-token';
import { appOrigin, pickerAsset } from '@/lib/picker-assets';
import { isBlockedFileName, sanitizeFileName } from '@/lib/v1-helpers';
import { uploadBuffer } from '@/lib/storage';
import { processAsset } from '@/lib/upload-finalize';
import { trackBandwidth } from '@/lib/bandwidth';
import { Asset, Organization } from '@/models';

const MAX_BYTES = 25 * 1024 * 1024;
// Read from the bytes, not from what the browser says. SVG can carry script.
const TYPES: Record<string, string> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const access = await pickerAccess(bearer(req));
  if (!access) return fail(401, 'This picker link has expired');
  if (!access.canUpload) return fail(403, 'Uploading is not allowed here');
  const limited = await pickerLimit(access, 'upload');
  if (limited) return limited;
  // Checked before the body is read into memory, so a length must be declared.
  const length = Number(req.headers.get('content-length'));
  if (!length) return fail(411, 'Content-Length is required');
  if (length > MAX_BYTES + 64 * 1024) return fail(413, 'Images can be up to 25 MB');

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const folderId = String(form?.get('folderId') || access.folderId);
  if (!(file instanceof File)) return fail(400, 'Choose an image');
  if (file.size > MAX_BYTES) return fail(413, 'Images can be up to 25 MB');
  if (!access.folderIds.includes(folderId)) return fail(404, 'Folder not found');
  const name = sanitizeFileName(file.name);
  if (!name || isBlockedFileName(name)) return fail(400, 'That file name is not allowed');

  const buffer = Buffer.from(await file.arrayBuffer());
  const meta = await sharp(buffer).metadata().catch(() => null);
  // sharp reports AVIF as heif.
  const format = meta?.format === 'heif' && meta.compression === 'av1' ? 'avif' : meta?.format;
  const mimeType = format ? TYPES[format] : undefined;
  if (!meta || !mimeType) return fail(415, 'Use a JPEG, PNG, WebP, GIF or AVIF image');

  await connectToDatabase();
  const org = await Organization.findById(access.orgId).select('slug ownerId').lean();
  if (!org) return fail(404, 'Workspace not found');
  const storageKey = `uploads/${org.slug}/${Date.now()}-${name}`;
  try {
    await uploadBuffer(storageKey, buffer, mimeType, undefined, undefined, access.orgId);
  } catch (err) {
    console.error('[picker] storage upload failed', err);
    return fail(502, 'The image could not be stored. Try again.');
  }

  const asset = await Asset.create({
    orgId: access.orgId,
    folderId,
    name,
    originalName: name,
    storageKey,
    mimeType,
    fileCategory: 'image',
    sizeBytes: buffer.length,
    width: meta.width,
    height: meta.height,
    uploadedById: org.ownerId,
  });
  await Promise.all([
    trackBandwidth(access.orgId, 'upload', buffer.length),
    Organization.updateOne({ _id: access.orgId }, { $inc: { 'usage.storageBytes': buffer.length } }),
  ]);
  void processAsset(
    access.orgId,
    String(org.ownerId),
    String(asset._id),
    storageKey,
    mimeType,
    meta.width,
    meta.height,
  );

  return NextResponse.json({ asset: pickerAsset(asset, appOrigin(req)) }, { status: 201 });
}
