// SPDX-License-Identifier: Apache-2.0
/**
 * POST /api/v1/picker/token
 * Body: { folderId, origin, upload?: boolean, expiresInMinutes?: number }
 *
 * Call this from your server with an API key, then give the returned token to
 * the browser for /embed/picker. The API key never reaches the page.
 */
import { NextRequest, NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import { authenticateApiRequest, isErrorResponse, isOriginAllowed } from '@/lib/api-auth';
import { apiError, checkFolder } from '@/lib/v1-helpers';
import { hashPickerToken, newPickerToken, pickerOrigin } from '@/lib/picker-token';
import { ApiKey, PickerToken } from '@/models';

export async function POST(req: NextRequest) {
  const auth = await authenticateApiRequest(req, 'read');
  if (isErrorResponse(auth)) return auth;
  // A user's access token must not be turned into a picker login.
  if (!req.headers.get('authorization')?.startsWith('Bearer img_')) {
    return apiError(req, auth, 403, 'Use an API key', 'FORBIDDEN');
  }

  const body = await req.json().catch(() => ({}));
  const origin = pickerOrigin(body.origin);
  if (!origin) {
    return apiError(req, auth, 400, 'origin must be an https:// origin (http is allowed for localhost)');
  }
  const minutes = body.expiresInMinutes ?? 60;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 480) {
    return apiError(req, auth, 400, 'expiresInMinutes must be from 1 to 480');
  }

  await connectToDatabase();
  const folderId = body.folderId ?? auth.folderScope;
  const folderError = await checkFolder(req, auth, folderId);
  if (folderError) return folderError;

  const key = await ApiKey.findById(auth.keyId).lean();
  if (!key) return apiError(req, auth, 401, 'Invalid API key', 'INVALID_TOKEN');
  if (key.allowedDomains?.length && !isOriginAllowed(origin, key.allowedDomains)) {
    return apiError(req, auth, 403, 'This origin is not allowed for the API key', 'FORBIDDEN');
  }
  const canUpload = body.upload === true;
  if (canUpload && !key.permissions?.includes('write')) {
    return apiError(req, auth, 403, 'The API key needs write permission to allow uploads', 'FORBIDDEN');
  }

  const token = newPickerToken();
  const expiresAt = new Date(Date.now() + minutes * 60_000);
  await PickerToken.create({
    tokenHash: hashPickerToken(token),
    orgId: auth.orgId,
    apiKeyId: key._id,
    folderId,
    origin,
    canUpload,
    expiresAt,
  });

  return NextResponse.json({ token, expiresAt }, { status: 201 });
}
