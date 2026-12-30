// SPDX-License-Identifier: Apache-2.0
import bcrypt from 'bcryptjs';
import { checkRateLimit } from '@/lib/rate-limit';

/**
 * Attempts per minute. The tighter limit is per visitor, so that one person
 * cannot lock everyone else out of a link. The visitor address comes from a
 * header a client can forge, which is what the per-link limit is for.
 */
const PER_VISITOR = 60;
const PER_LINK = 600;

export type SharePasswordResult = 'ok' | 'wrong' | 'limited';

/** `hash` is ShareLink.password, which queries leave out unless asked for. */
export async function checkSharePassword(
  token: string,
  hash: string,
  password: string | null | undefined,
  headers: Headers,
): Promise<SharePasswordResult> {
  if (!password) return 'wrong';
  const visitor = headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const own = await checkRateLimit(`sharepw:${token}:${visitor}`, PER_VISITOR);
  if (!own.allowed) return 'limited';
  if (!(await checkRateLimit(`sharepw:${token}`, PER_LINK)).allowed) return 'limited';
  // Stored hashes are of the trimmed password or of it as typed.
  const match =
    (await bcrypt.compare(password, hash)) ||
    (password !== password.trim() && (await bcrypt.compare(password.trim(), hash)));
  return match ? 'ok' : 'wrong';
}
