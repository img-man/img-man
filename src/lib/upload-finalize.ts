// SPDX-License-Identifier: Apache-2.0
/**
 * What happens once a file uploaded through a signed URL is in storage.
 */
import { Asset, Organization, AiJob } from '@/models';
import { getSignedDownloadUrl, getGcsBucket } from '@/lib/storage';
import { trackBandwidth } from '@/lib/bandwidth';

/** GCS reports a `code`, S3 an HTTP status. */
function isNotFound(err: unknown): boolean {
  const e = err as { code?: unknown; name?: string; $metadata?: { httpStatusCode?: number } };
  return e?.code === 404 || e?.name === 'NotFound' || e?.$metadata?.httpStatusCode === 404;
}

/**
 * Check the stored object and mark the asset ready. Safe to call again: usage
 * is counted and processing started only by the call that completes it.
 * Returns 'missing' when nothing has been uploaded.
 */
export async function finalizeUpload(asset: {
  _id: unknown;
  orgId: unknown;
  storageKey: string;
  mimeType: string;
  uploadedById?: unknown;
  uploadPending?: boolean;
  width?: number;
  height?: number;
}): Promise<'completed' | 'already' | 'missing'> {
  if (!asset.uploadPending) return 'already';

  const orgId = String(asset.orgId);
  const file = (await getGcsBucket(orgId)).file(asset.storageKey);
  let sizeBytes: number;
  try {
    const [metadata] = await file.getMetadata();
    sizeBytes = Number(metadata.size) || 0;
  } catch (err) {
    if (isNotFound(err)) return 'missing';
    throw err;
  }

  const claimed = await Asset.updateOne(
    { _id: asset._id, uploadPending: true },
    { $set: { uploadPending: false, sizeBytes } },
  );
  if (claimed.modifiedCount === 0) return 'already';

  await Promise.all([
    trackBandwidth(orgId, 'upload', sizeBytes),
    Organization.updateOne({ _id: orgId }, { $inc: { 'usage.storageBytes': sizeBytes } }),
  ]);

  if (asset.mimeType.startsWith('image/')) {
    void processAsset(
      orgId,
      String(asset.uploadedById),
      String(asset._id),
      asset.storageKey,
      asset.mimeType,
      asset.width,
      asset.height,
    );
  }
  return 'completed';
}

/**
 * Run all processing steps for an asset:
 * 1. Generate thumbnails (non-blocking)
 * 2. Auto-AI based on org config (non-blocking)
 */
export async function processAsset(
 orgId: string,
 userId: string,
 assetId: string,
 storageKey: string,
 mimeType: string,
 width?: number,
 height?: number,
) {
 try {
 // Run thumbnail generation and AI in parallel
 await Promise.allSettled([
 generateThumbnails(assetId, storageKey, mimeType, orgId),
 autoAiOnUpload(orgId, userId, assetId, storageKey, mimeType, width, height),
 ]);
 } catch (err) {
 console.error(`[Process] Failed to process asset ${assetId}:`, err);
 }
}

/**
 * Generate thumbnails for an asset.
 * - 400px WebP uploaded to GCS (thumbnailStorageKey)
 * - 200px WebP base64 saved inline in MongoDB (thumbnailBase64)
 */
async function generateThumbnails(
 assetId: string,
 storageKey: string,
 mimeType: string,
 orgId: string,
) {
 if (!mimeType.startsWith('image/')) return;

 try {
 const sharp = (await import('sharp')).default;
 const bucket = await getGcsBucket(orgId);

 const [originalBuffer] = await bucket.file(storageKey).download();

 const [thumbBuffer, inlineBuffer] = await Promise.all([
 sharp(originalBuffer)
 .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
 .webp({ quality: 80 })
 .toBuffer(),
 sharp(originalBuffer)
 .resize(200, 200, { fit: 'inside', withoutEnlargement: true })
 .webp({ quality: 60 })
 .toBuffer(),
 ]);

 const thumbKey = `thumbnails/${storageKey.replace(/\.[^.]+$/, '')}.webp`;
 await bucket.file(thumbKey).save(thumbBuffer, {
 metadata: { contentType: 'image/webp' },
 });

 const base64 = `data:image/webp;base64,${inlineBuffer.toString('base64')}`;
 await Asset.updateOne(
 { _id: assetId, storageKey },
 { $set: { thumbnailStorageKey: thumbKey, thumbnailBase64: base64 } },
 );

 console.log(`[Process] Thumbnail created for asset ${assetId}`);
 } catch (err) {
 console.error('[Process] Thumbnail generation failed (non-fatal):', err);
 }
}

/**
 * Auto-run AI features based on organization config.
 * Runs auto-tag and face detection if enabled.
 */
async function autoAiOnUpload(
 orgId: string,
 userId: string,
 assetId: string,
 storageKey: string,
 mimeType: string,
 width?: number,
 height?: number,
) {
 try {
 const org = await Organization.findById(orgId)
 .select('aiFeatureConfig')
 .lean();
 if (!org) return;

 const config = (org as unknown as {
 aiFeatureConfig?: Map<string, { mode: string; minRole: number }> | Record<string, { mode: string; minRole: number }>;
 }).aiFeatureConfig;

 if (!config) return;

 const featureMap: Record<string, { mode: string; minRole: number }> =
 config instanceof Map ? Object.fromEntries(config) : config;

 const { analyzeImageTags, detectImageFaces } = await import('@/lib/ai-analysis');

 // ── Auto-tag ──────────────────────────────────────────────
 if (featureMap.auto_tag?.mode === 'auto') {
 try {
 const job = await AiJob.create({
 orgId,
 assetId,
 userId,
 type: 'auto_tag',
 status: 'processing',
 startedAt: new Date(),
 });

 const imageUrl = await getSignedDownloadUrl(storageKey, 60 * 10, undefined, orgId);
 const { parsed, tags } = await analyzeImageTags({
 imageUrl,
 mimeType,
 orgId,
 });

 await Asset.updateOne(
 { _id: assetId },
 {
 $set: {
 tags,
 originalAiTags: tags,
 aiTagsGenerated: true,
 },
 },
 );

 job.status = 'completed';
 job.result = parsed;
 job.completedAt = new Date();
 await job.save();

 console.log(`[Process] Auto-tagged asset ${assetId} with ${tags.length} tags`);
 } catch (err) {
 console.error('[Process] Auto-tag failed (non-fatal):', err);
 }
 }

 // ── Auto face-detect ──────────────────────────────────────
 if (featureMap.face_detect?.mode === 'auto') {
 try {
 const job = await AiJob.create({
 orgId,
 assetId,
 userId,
 type: 'face_detect',
 status: 'processing',
 startedAt: new Date(),
 });

 const imageUrl = await getSignedDownloadUrl(storageKey, 60 * 10, undefined, orgId);
 const { faces } = await detectImageFaces({
 imageUrl,
 imageHeight: height ?? 1000,
 imageWidth: width ?? 1000,
 mimeType,
 orgId,
 });

 await Asset.updateOne({ _id: assetId }, { $set: { faces } });

 job.status = 'completed';
 job.result = { facesDetected: faces.length, faces };
 job.completedAt = new Date();
 await job.save();

 console.log(`[Process] Face-detected asset ${assetId}: ${faces.length} faces`);
 } catch (err) {
 console.error('[Process] Face-detect failed (non-fatal):', err);
 }
 }
 } catch (err) {
 console.error('[Process] autoAiOnUpload failed (non-fatal):', err);
 }
}
