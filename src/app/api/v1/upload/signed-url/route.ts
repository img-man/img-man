// SPDX-License-Identifier: Apache-2.0
/**
 * POST /api/v1/upload/signed-url — Get presigned upload URL
 *
 * Body: { fileName, contentType, sizeBytes }
 * Returns: { uploadUrl, assetId, storageKey, url }
 *
 * Auth: API Key (write)
 */

import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { authenticateApiRequest, isErrorResponse, addCorsHeaders } from '@/lib/api-auth';
import { Asset, Organization } from '@/models';
import { getSignedDownloadUrl, getSignedUploadUrl } from '@/lib/storage';
import { getPublicAssetUrl } from '@/lib/asset-url';
import { getFileCategory } from '@/lib/file-types';
import { apiError, checkFolder, isBlockedFileName, sanitizeFileName } from '@/lib/v1-helpers';

export async function OPTIONS(req: NextRequest) {
 const res = new NextResponse(null, { status: 204 });
 return addCorsHeaders(res, req.headers.get('origin'), []);
}

export async function POST(req: NextRequest) {
 const auth = await authenticateApiRequest(req, 'write');
 if (isErrorResponse(auth)) return auth;

 await connectToDatabase();

 const body = await req.json();
 const { fileName, contentType, sizeBytes, folderId } = body;

 if (!fileName || typeof fileName !== 'string') {
 return NextResponse.json(
 { error: 'fileName is required', code: 'VALIDATION_ERROR' },
 { status: 400 },
 );
 }

 if (!contentType || typeof contentType !== 'string') {
 return NextResponse.json(
 { error: 'contentType is required', code: 'VALIDATION_ERROR' },
 { status: 400 },
 );
 }

 const name = sanitizeFileName(fileName);
 if (!name) return apiError(req, auth, 400, 'fileName is invalid');
 if (isBlockedFileName(name)) {
 return apiError(req, auth, 400, 'This file type is not allowed');
 }
 if (sizeBytes !== undefined && !(Number.isFinite(sizeBytes) && sizeBytes >= 0)) {
 return apiError(req, auth, 400, 'sizeBytes must be a positive number');
 }
 // A scoped key that names no folder uploads into its own.
 const targetFolderId = folderId || auth.folderScope || null;
 if (folderId) {
 const folderError = await checkFolder(req, auth, folderId);
 if (folderError) return folderError;
 }

 const org = await Organization.findById(auth.orgId).lean();
 const uploaderId = auth.userId ?? org?.ownerId?.toString();
 if (!uploaderId) {
 return apiError(req, auth, 400, 'Unable to resolve the uploader', 'MISSING_OWNER');
 }
 const slug = org?.slug ?? auth.orgId;
 const storageKey = `uploads/${slug}/${Date.now()}-${name}`;

 const uploadUrl = await getSignedUploadUrl(storageKey, contentType, undefined, undefined, String(auth.orgId));
 const url = await getSignedDownloadUrl(storageKey, 3600, undefined, String(auth.orgId));

 // Pre-create asset record
 const asset = await Asset.create({
 orgId: auth.orgId,
 folderId: targetFolderId,
 name,
 originalName: name,
 storageKey,
 fileCategory: getFileCategory(contentType),
 mimeType: contentType,
 sizeBytes: sizeBytes ?? 0,
 tags: [],
 uploadedById: uploaderId,
 uploadPending: true,
});

 const publicUrl = getPublicAssetUrl(String(asset._id));

 const res = NextResponse.json(
 {
 uploadUrl,
 assetId: String(asset._id),
 storageKey,
 url,
 publicUrl,
 },
 { status: 201 },
 );
 return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
}
