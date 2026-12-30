// SPDX-License-Identifier: Apache-2.0
/**
 * GET /api/picker/assets?folderId=&q=&page=
 * Auth: Bearer imgp_... Never reaches above the token's folder.
 */
import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { bearer, pickerAccess, pickerLimit } from '@/lib/picker-token';
import { appOrigin, pickerAsset } from '@/lib/picker-assets';
import { Asset, Folder } from '@/models';

const PAGE = 30;

export async function GET(req: NextRequest) {
  const access = await pickerAccess(bearer(req));
  if (!access) return NextResponse.json({ error: 'This picker link has expired' }, { status: 401 });

  const limited = await pickerLimit(access, 'list');
  if (limited) return limited;

  const params = req.nextUrl.searchParams;
  const folderId = params.get('folderId') || access.folderId;
  if (!access.folderIds.includes(folderId)) {
    return NextResponse.json({ error: 'Folder not found' }, { status: 404 });
  }
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);
  const q = params.get('q')?.trim().slice(0, 100);

  await connectToDatabase();
  const filter: Record<string, unknown> = {
    orgId: access.orgId,
    folderId,
    mimeType: /^image\//,
    isDeleted: { $ne: true },
    uploadPending: { $ne: true },
    // A private asset's URL would not open on the host's site.
    isPublic: { $ne: false },
  };
  if (q) filter.name = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };

  const [assets, total, folders] = await Promise.all([
    Asset.find(filter)
      .select('name mimeType width height thumbnailBase64')
      .sort({ createdAt: -1 })
      .skip((page - 1) * PAGE)
      .limit(PAGE)
      .lean(),
    Asset.countDocuments(filter),
    Folder.find({ orgId: access.orgId, _id: { $in: access.folderIds } })
      .select('name parentId')
      .sort({ name: 1 })
      .lean(),
  ]);

  const byId = new Map(folders.map((f) => [String(f._id), f]));
  const breadcrumbs: { id: string; name: string }[] = [];
  // Stops at the token's folder; the length check guards against a parent loop.
  for (let id = folderId; byId.has(id) && breadcrumbs.length < byId.size; ) {
    const folder = byId.get(id)!;
    breadcrumbs.unshift({ id, name: folder.name });
    if (id === access.folderId) break;
    id = String(folder.parentId);
  }

  const origin = appOrigin(req);
  return NextResponse.json({
    origin: access.origin,
    canUpload: access.canUpload,
    breadcrumbs,
    folders: folders
      .filter((f) => String(f.parentId) === folderId)
      .map((f) => ({ id: String(f._id), name: f.name })),
    assets: assets.map((a) => pickerAsset(a, origin)),
    pages: Math.max(1, Math.ceil(total / PAGE)),
  });
}
