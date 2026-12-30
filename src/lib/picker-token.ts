// SPDX-License-Identifier: Apache-2.0
/**
 * Picker tokens (imgp_...). They are a separate kind from access tokens and are
 * accepted only by /api/picker/*.
 */
import { createHash, randomBytes } from 'node:crypto';
import { connectToDatabase } from '@/lib/db';
import { folderSubtreeIds } from '@/lib/folder-tree';
import { checkRateLimit } from '@/lib/rate-limit';
import { ApiKey, Folder, PickerToken } from '@/models';

export const PICKER_PREFIX = 'imgp_';

export const hashPickerToken = (token: string) => createHash('sha256').update(token).digest('hex');

export function newPickerToken(): string {
  return PICKER_PREFIX + randomBytes(32).toString('base64url');
}

/** The origin to allow, or null. HTTPS only, except for local development. */
export function pickerOrigin(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null;
    // It goes into a header, so nothing but a plain host is accepted.
    return /^https?:\/\/(\[::1\]|[a-z0-9.-]+)(:\d+)?$/.test(url.origin) ? url.origin : null;
  } catch {
    return null;
  }
}

export interface PickerAccess {
  orgId: string;
  apiKeyId: string;
  /** The key's requests per minute. */
  rateLimit: number;
  folderId: string;
  origin: string;
  canUpload: boolean;
  /** The token's folder and everything under it. */
  folderIds: string[];
}

/** Null when the token, its key or its folder is no longer good. */
export async function pickerAccess(token: string | null | undefined): Promise<PickerAccess | null> {
  if (!token?.startsWith(PICKER_PREFIX)) return null;
  await connectToDatabase();
  const found = await PickerToken.findOne({ tokenHash: hashPickerToken(token) }).lean();
  if (!found || found.expiresAt < new Date()) return null;

  const orgId = String(found.orgId);
  const folderId = String(found.folderId);
  const key = await ApiKey.findOne({ _id: found.apiKeyId, orgId }).lean();
  if (!key || key.isRevoked || (key.expiresAt && key.expiresAt < new Date())) return null;
  if (!(await Folder.exists({ _id: folderId, orgId }))) return null;
  // The folder may have been moved out of the key's own folder since.
  if (key.folderScope && !(await folderSubtreeIds(orgId, String(key.folderScope))).includes(folderId)) {
    return null;
  }

  return {
    orgId,
    apiKeyId: String(found.apiKeyId),
    rateLimit: key.rateLimit ?? 60,
    folderId,
    origin: found.origin,
    canUpload: found.canUpload,
    folderIds: await folderSubtreeIds(orgId, folderId),
  };
}

/** A token sits in an end user's browser, so its use is limited per API key. */
export async function pickerLimit(access: PickerAccess, action: 'list' | 'upload') {
  const limit = action === 'upload' ? Math.min(access.rateLimit, 30) : access.rateLimit;
  const result = await checkRateLimit(`picker:${action}:${access.apiKeyId}`, limit);
  if (result.allowed) return null;
  return Response.json(
    { error: 'Too many requests. Wait a minute and try again.' },
    { status: 429, headers: { 'Retry-After': String(result.retryAfterSeconds) } },
  );
}

export const bearer = (req: Request) =>
  req.headers.get('authorization')?.replace(/^Bearer /, '') ?? null;
