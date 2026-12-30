// SPDX-License-Identifier: Apache-2.0
/**
 * POST /api/v1/assets/[id]/process — Trigger AI processing for an asset
 *
 * After uploading a file directly to GCS via a signed URL, call this endpoint
 * to trigger:
 * 1. Thumbnail generation (400px + 200px base64)
 * 2. Auto AI tagging (if org has auto_tag enabled)
 * 3. Face detection (if org has face_detect enabled)
 *
 * This is fire-and-forget — the endpoint returns immediately with a 202 Accepted.
 * Poll the asset later to see results, or configure a webhook URL on the org.
 *
 * Auth: API Key (write)
 */

import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/v1-helpers';
import { connectToDatabase } from '@/lib/db';
import { authenticateApiRequest, isErrorResponse, addCorsHeaders, applyFolderScope } from '@/lib/api-auth';
import { Asset, Organization } from '@/models';
import { finalizeUpload, processAsset } from '@/lib/upload-finalize';

interface RouteContext {
 params: Promise<{ id: string }>;
}

export async function OPTIONS(req: NextRequest) {
 const res = new NextResponse(null, { status: 204 });
 return addCorsHeaders(res, req.headers.get('origin'), []);
}

export async function POST(req: NextRequest, ctx: RouteContext) {
 const { id } = await ctx.params;
 const auth = await authenticateApiRequest(req, 'write');
 if (isErrorResponse(auth)) return auth;

 await connectToDatabase();

  const filter: Record<string, unknown> = { _id: id, orgId: auth.orgId, isDeleted: { $ne: true } };
  const scopeError = await applyFolderScope(auth, filter, 'asset');
  if (scopeError) return scopeError;

 const asset = await Asset.findOne(filter);

 if (!asset) {
 const res = NextResponse.json(
 { error: 'Asset not found', code: 'NOT_FOUND' },
 { status: 404 },
 );
 return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
 }

 // Only process images
 if (!asset.mimeType.startsWith('image/')) {
 const res = NextResponse.json(
 { error: 'Only image assets can be processed', code: 'INVALID_TYPE' },
 { status: 400 },
 );
 return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
 }

 // A pending upload is completed first, which starts the processing itself.
 const state = await finalizeUpload(asset);
 if (state === 'missing') {
   return apiError(req, auth, 409, 'The file has not been uploaded yet', 'UPLOAD_MISSING');
 }

 if (state === 'already') {
   const userId =
     asset.uploadedById?.toString() ??
     (await Organization.findById(auth.orgId).select('ownerId').lean())?.ownerId?.toString();
   // Fire-and-forget: thumbnail generation + AI processing
   void processAsset(
     auth.orgId,
     String(userId),
 String(asset._id),
 asset.storageKey,
 asset.mimeType,
 asset.width,
 asset.height,
 );
 }

 const res = NextResponse.json(
 {
 message: 'Processing started',
 assetId: String(asset._id),
 processing: {
 thumbnails: true,
 autoTag: true,
 faceDetect: true,
 },
 },
 { status: 202 },
 );
 return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
}
