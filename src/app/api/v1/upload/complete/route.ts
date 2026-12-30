// SPDX-License-Identifier: Apache-2.0
/**
 * POST /api/v1/upload/complete — Finish a signed URL upload
 *
 * Body: { assetId }
 * Call once the file has been PUT to the signed URL. Safe to repeat.
 *
 * Auth: API Key (write)
 */

import { NextRequest, NextResponse } from 'next/server';
import { isValidObjectId } from 'mongoose';
import { connectToDatabase } from '@/lib/db';
import { authenticateApiRequest, isErrorResponse, addCorsHeaders, applyFolderScope } from '@/lib/api-auth';
import { Asset } from '@/models';
import { getPublicAssetUrl } from '@/lib/asset-url';
import { apiError } from '@/lib/v1-helpers';
import { finalizeUpload } from '@/lib/upload-finalize';

export async function OPTIONS(req: NextRequest) {
  const res = new NextResponse(null, { status: 204 });
  return addCorsHeaders(res, req.headers.get('origin'), []);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateApiRequest(req, 'write');
  if (isErrorResponse(auth)) return auth;

  const { assetId } = await req.json().catch(() => ({}));
  if (!isValidObjectId(assetId)) {
    return apiError(req, auth, 400, 'assetId is required');
  }

  await connectToDatabase();
  const filter: Record<string, unknown> = { _id: assetId, orgId: auth.orgId, isDeleted: { $ne: true } };
  const scopeError = await applyFolderScope(auth, filter, 'asset');
  if (scopeError) return scopeError;

  const asset = await Asset.findOne(filter);
  if (!asset) return apiError(req, auth, 404, 'Asset not found', 'NOT_FOUND');

  if ((await finalizeUpload(asset)) === 'missing') {
    return apiError(req, auth, 409, 'The file has not been uploaded yet', 'UPLOAD_MISSING');
  }

  const res = NextResponse.json({
    assetId: String(asset._id),
    publicUrl: getPublicAssetUrl(String(asset._id)),
  });
  return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
}
