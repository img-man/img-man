// SPDX-License-Identifier: Apache-2.0
/** Shared plumbing for v1 routes that work on one asset. */
import { NextRequest, NextResponse } from 'next/server';
import { isValidObjectId } from 'mongoose';
import {
  authenticateApiRequest,
  isErrorResponse,
  addCorsHeaders,
  applyFolderScope,
  type ApiAuthContext,
} from '@/lib/api-auth';
import { connectToDatabase } from '@/lib/db';
import { Asset } from '@/models';
import { apiError } from '@/lib/v1-helpers';
import { canPerform, type Role } from '@/lib/permissions';
import { VersionError } from '@/lib/asset-versions';

export async function OPTIONS(req: NextRequest) {
  const res = new NextResponse(null, { status: 204 });
  return addCorsHeaders(res, req.headers.get('origin'), []);
}

export async function withV1Asset(
  req: NextRequest,
  id: string,
  handler: (asset: any, auth: ApiAuthContext) => Promise<NextResponse>, // eslint-disable-line @typescript-eslint/no-explicit-any
  permission: 'read' | 'write' = 'write',
): Promise<NextResponse> {
  const auth = await authenticateApiRequest(req, permission);
  if (isErrorResponse(auth)) return auth;
  // A viewer's token stays a viewer, whatever its key permits.
  if (permission === 'write' && !canPerform((auth.userRole as Role | undefined) ?? 'editor', 'edit')) {
    return apiError(req, auth, 403, 'Insufficient permissions', 'FORBIDDEN');
  }
  if (!isValidObjectId(id)) return apiError(req, auth, 404, 'Asset not found', 'NOT_FOUND');

  await connectToDatabase();
  const filter: Record<string, unknown> = { _id: id, orgId: auth.orgId, isDeleted: { $ne: true } };
  const scopeError = await applyFolderScope(auth, filter, 'asset');
  if (scopeError) return scopeError;
  const asset = await Asset.findOne(filter);
  if (!asset) return apiError(req, auth, 404, 'Asset not found', 'NOT_FOUND');

  try {
    return addCorsHeaders(await handler(asset, auth), req.headers.get('origin'), auth.allowedDomains);
  } catch (err) {
    if (err instanceof VersionError) return apiError(req, auth, err.status, err.message);
    throw err;
  }
}
