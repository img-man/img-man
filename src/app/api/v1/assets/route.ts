// SPDX-License-Identifier: Apache-2.0
/**
 * GET /api/v1/assets — List assets (paginate, search, filter)
 * POST /api/v1/assets — Upload asset (multipart or URL)
 *
 * Auth: API Key (read for GET, write for POST)
 */

import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import {
  authenticateApiRequest,
  isErrorResponse,
  addCorsHeaders,
  applyFolderScope,
} from '@/lib/api-auth';
import { Asset, Organization } from '@/models';
import { getSignedDownloadUrl, getSignedUploadUrl } from '@/lib/storage';
import mongoose from 'mongoose';
import { getPublicAssetUrl } from '@/lib/asset-url';
import { getFileCategory } from '@/lib/file-types';
import { safeFetch } from '@/lib/safe-fetch';
import {
  apiError,
  checkFolder,
  folderSubtreeIds,
  isBlockedFileName,
  rejectUnknownParams,
  sanitizeFileName,
} from '@/lib/v1-helpers';

const MAX_IMPORT_BYTES = 50 * 1024 * 1024;

const LIST_PARAMS = [
  'folderId', 'folder', 'includeSubfolders', 'q', 'sort', 'sortDir',
  'mimeType', 'page', 'limit', 'includeStats',
];

export async function OPTIONS(req: NextRequest) {
  const res = new NextResponse(null, { status: 204 });
  return addCorsHeaders(res, req.headers.get('origin'), []);
}

export async function GET(req: NextRequest) {
  const auth = await authenticateApiRequest(req, 'read');
  if (isErrorResponse(auth)) return auth;

  await connectToDatabase();

  const paramError = rejectUnknownParams(req, auth, LIST_PARAMS);
  if (paramError) return paramError;

  const { searchParams } = req.nextUrl;
  const folderId =
    searchParams.get('folderId') || searchParams.get('folder') || undefined;
  if (folderId) {
    const folderError = await checkFolder(req, auth, folderId);
    if (folderError) return folderError;
  }
const q = searchParams.get('q')?.trim() || undefined;
  const sortField = searchParams.get('sort') || 'createdAt';
  const sortDir = searchParams.get('sortDir') === 'asc' ? 1 : -1;
  const mimeType = searchParams.get('mimeType') || undefined;
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const limitParam = searchParams.get('limit');
  const rawLimit = limitParam !== null ? Number(limitParam) : NaN;
  const limit = rawLimit === 0 ? 0 : Math.min(100, Math.max(1, rawLimit || 30));
  const skip = (page - 1) * (limit || 1);

  const filter: Record<string, unknown> = {
    orgId: auth.orgId,
    isDeleted: { $ne: true },
    uploadPending: { $ne: true },
  };
  if (folderId) filter.folderId = folderId;
  if (mimeType) {
    const prefix = mimeType.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.mimeType = { $regex: `^${prefix}` };
  }
  if (q) filter.$text = { $search: q };

  // Enforce API key folder scope
  const scopeError = await applyFolderScope(auth, filter, 'asset');
  if (scopeError) return scopeError;

  // After the scope check: everything under an allowed folder is allowed too.
  if (folderId && searchParams.get('includeSubfolders') === 'true') {
    filter.folderId = { $in: await folderSubtreeIds(auth.orgId, folderId) };
  }

  const allowedSortFields = ['createdAt', 'name', 'sizeBytes', 'updatedAt'];
  const safeSortField = allowedSortFields.includes(sortField)
    ? sortField
    : 'createdAt';
  const sort: Record<string, unknown> = q
    ? { score: { $meta: 'textScore' }, [safeSortField]: sortDir }
    : { [safeSortField]: sortDir };
  const projection = q ? { score: { $meta: 'textScore' } } : {};

  const includeStats = searchParams.get('includeStats') === 'true';

  const [assets, total, sizePipeline] = await Promise.all([
    limit > 0
      ? Asset.find(filter, projection)
          .sort(sort as Record<string, 1 | -1 | { $meta: string }>)
          .skip(skip)
          .limit(limit)
          .lean()
      : Promise.resolve([]),
    Asset.countDocuments(filter),
    includeStats
      ? (() => {
          // Build an aggregate-safe filter with ObjectId for orgId
          const aggFilter: Record<string, unknown> = { ...filter };
          if (typeof aggFilter.orgId === 'string') {
            aggFilter.orgId = new mongoose.Types.ObjectId(aggFilter.orgId);
          }
          const toId = (id: string) => new mongoose.Types.ObjectId(id);
          if (typeof aggFilter.folderId === 'string') {
            aggFilter.folderId = toId(aggFilter.folderId);
          } else if (aggFilter.folderId) {
            const { $in } = aggFilter.folderId as { $in: string[] };
            aggFilter.folderId = { $in: $in.map(toId) };
          }
return Asset.aggregate([
            { $match: aggFilter },
            { $group: { _id: null, totalSizeBytes: { $sum: '$sizeBytes' } } },
          ]);
        })()
      : Promise.resolve([]),
  ]);

  const totalSizeBytes =
    sizePipeline.length > 0 ? sizePipeline[0].totalSizeBytes : 0;

  // Generate signed URLs for assets without inline thumbnails
  const enriched = await Promise.all(
    assets.map(async (a) => {
      const url = await getSignedDownloadUrl(a.storageKey, 3600, undefined, auth.orgId);
      return {
        _id: String(a._id),
        name: a.name,
        mimeType: a.mimeType,
        width: a.width,
        height: a.height,
        sizeBytes: a.sizeBytes,
        url,
        publicUrl: getPublicAssetUrl(String(a._id)),
        thumbnailBase64: a.thumbnailBase64 || null,
        tags: a.tags,
        folderId: a.folderId ? String(a.folderId) : null,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      };
    }),
  );

  const res = NextResponse.json({
    assets: enriched,
    total,
    page,
    limit,
    totalPages: Math.ceil(total / (limit || 1)),
    ...(includeStats && { totalSizeBytes }),
  });

  return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
}

export async function POST(req: NextRequest) {
  const auth = await authenticateApiRequest(req, 'write');
  if (isErrorResponse(auth)) return auth;

  await connectToDatabase();

  const body = await req.json();
  const { folderId, tags, url: importUrl } = body;

  if (!body.name || typeof body.name !== 'string') {
    return apiError(req, auth, 400, 'name is required');
  }
  const name = sanitizeFileName(body.name);
  if (!name) return apiError(req, auth, 400, 'name is invalid');
  if (isBlockedFileName(name)) {
    return apiError(req, auth, 400, 'This file type is not allowed');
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
  const record = {
    orgId: auth.orgId,
    folderId: targetFolderId,
    name,
    originalName: name,
    storageKey,
    tags: tags ?? [],
    uploadedById: uploaderId,
  };

  // If importing from URL
  if (importUrl) {
    let file: Awaited<ReturnType<typeof safeFetch>>;
    try {
      file = await safeFetch(String(importUrl), { maxBytes: MAX_IMPORT_BYTES });
    } catch {
      return apiError(req, auth, 400, 'Failed to fetch image from URL', 'IMPORT_FAILED');
    }
    const { contentType, buffer } = file;
    if (!contentType.startsWith('image/')) {
      return apiError(req, auth, 400, 'The URL is not an image', 'IMPORT_FAILED');
    }

    const { uploadBuffer } = await import('@/lib/storage');
    await uploadBuffer(storageKey, buffer, contentType, undefined, undefined, auth.orgId);

    const asset = await Asset.create({
      ...record,
      mimeType: contentType,
      fileCategory: getFileCategory(contentType),
      sizeBytes: buffer.length,
    });

    const url = await getSignedDownloadUrl(storageKey, 3600, undefined, auth.orgId);
    const publicUrl = getPublicAssetUrl(String(asset._id));

    const res = NextResponse.json(
      { asset: { ...asset.toObject(), url, publicUrl } },
      { status: 201 },
    );
    return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
  }

  // Otherwise, return a signed upload URL for direct upload
  const contentType = body.contentType ?? 'application/octet-stream';
  const uploadUrl = await getSignedUploadUrl(storageKey, contentType, undefined, undefined, auth.orgId);

  const asset = await Asset.create({
    ...record,
    mimeType: contentType,
    fileCategory: getFileCategory(contentType),
    sizeBytes: body.sizeBytes ?? 0,
    uploadPending: true,
  });

  const res = NextResponse.json(
    {
      assetId: String(asset._id),
      uploadUrl,
      storageKey,
      publicUrl: getPublicAssetUrl(String(asset._id)),
    },
    { status: 201 },
  );
  return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
}
