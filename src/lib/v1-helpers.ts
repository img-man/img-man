// SPDX-License-Identifier: Apache-2.0
/** Request checks shared by the v1 asset, folder and upload routes. */
import mongoose from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import { addCorsHeaders, applyFolderScope, type ApiAuthContext } from '@/lib/api-auth';
import { BLOCKED_EXTENSIONS } from '@/lib/file-types';
import { folderSubtreeIds } from '@/lib/folder-tree';
import { Asset, Folder } from '@/models';

export { folderSubtreeIds };

export function apiError(
  req: NextRequest,
  auth: ApiAuthContext,
  status: number,
  error: string,
  code = 'VALIDATION_ERROR',
): NextResponse {
  const res = NextResponse.json({ error, code }, { status });
  return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
}

/** A parameter the route would ignore is refused, so a typo cannot widen a query. */
export function rejectUnknownParams(
  req: NextRequest,
  auth: ApiAuthContext,
  allowed: readonly string[],
): NextResponse | null {
  const unknown = [...req.nextUrl.searchParams.keys()].find((k) => !allowed.includes(k));
  return unknown === undefined
    ? null
    : apiError(req, auth, 400, `Unknown query parameter '${unknown}'`);
}

/** Checks that a folder id is well formed and belongs to the caller. */
export async function checkFolder(
  req: NextRequest,
  auth: ApiAuthContext,
  folderId: unknown,
): Promise<NextResponse | null> {
  if (typeof folderId !== 'string' || !mongoose.isValidObjectId(folderId)) {
    return apiError(req, auth, 400, 'Invalid folder id');
  }
  const folder = await Folder.findOne({ _id: folderId, orgId: auth.orgId }).lean();
  if (!folder) return apiError(req, auth, 404, 'Folder not found', 'NOT_FOUND');
  return applyFolderScope(auth, { folderId }, 'asset');
}

/** For operations that reach across the organization. */
export function refuseScopedKey(req: NextRequest, auth: ApiAuthContext): NextResponse | null {
  return auth.folderScope
    ? apiError(req, auth, 403, 'This is not available to a folder-scoped API key', 'SCOPE_ERROR')
    : null;
}

/** Whether every target of a share link sits inside the key's folder. */
export async function shareInScope(
  auth: ApiAuthContext,
  link: { targetType: string; targetId?: unknown; targetIds?: unknown[] | null },
): Promise<boolean> {
  if (!auth.folderScope) return true;
  const ids = [
    ...new Set(
      [...(link.targetIds ?? []), link.targetId].filter(Boolean).map(String),
    ),
  ];
  if (link.targetType === 'root' || ids.length === 0) return false;

  const scope = await folderSubtreeIds(auth.orgId, auth.folderScope);
  if (link.targetType === 'folder') return ids.every((id) => scope.includes(id));

  const inside = await Asset.countDocuments({
    _id: { $in: ids },
    orgId: auth.orgId,
    folderId: { $in: scope },
  });
  return inside === ids.length;
}

/** The same rule as shareInScope, as a filter for listing links. */
export async function shareScopeFilter(orgId: string, folderScope: string) {
  const scope = await folderSubtreeIds(orgId, folderScope);
  const assets = await Asset.find({ orgId, folderId: { $in: scope } }).distinct('_id');
  const within = (targetType: string, allowed: unknown[]) => ({
    targetType,
    targetId: { $in: [...allowed, null] },
    targetIds: { $not: { $elemMatch: { $nin: allowed } } },
    $or: [{ targetId: { $ne: null } }, { 'targetIds.0': { $exists: true } }],
  });
  return [within('folder', scope), within('asset', assets)];
}

/** Makes a client file name safe to use inside a storage key. */
export function sanitizeFileName(name: string): string {
  return name
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[\\/]+/g, '_')
    .replace(/^[.\s]+/, '')
    .slice(-200)
    .replace(/[.\s]+$/, '');
}

export function isBlockedFileName(name: string): boolean {
  return BLOCKED_EXTENSIONS.has(name.split('.').pop()?.toLowerCase() ?? '');
}
