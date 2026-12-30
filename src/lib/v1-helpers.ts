// SPDX-License-Identifier: Apache-2.0
/** Request checks shared by the v1 asset, folder and upload routes. */
import mongoose from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import { addCorsHeaders, applyFolderScope, type ApiAuthContext } from '@/lib/api-auth';
import { BLOCKED_EXTENSIONS } from '@/lib/file-types';
import { Folder } from '@/models';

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

/** The folder and everything under it, following parentId. */
export async function folderSubtreeIds(orgId: string, rootId: string): Promise<string[]> {
  const folders = await Folder.find({ orgId }).select('_id parentId').lean();
  const children = new Map<string, string[]>();
  for (const folder of folders) {
    if (!folder.parentId) continue;
    const parent = String(folder.parentId);
    children.set(parent, [...(children.get(parent) ?? []), String(folder._id)]);
  }
  const found = new Set([rootId]);
  for (const id of found) {
    for (const child of children.get(id) ?? []) found.add(child);
  }
  return [...found];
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
