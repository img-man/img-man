// SPDX-License-Identifier: Apache-2.0
import { User } from '@/models';

/**
 * A User belongs to one organization, and most session routes read it from the
 * User record rather than from the token. So an access token is only good while
 * its user still belongs to the organization the token was minted for.
 */
export async function tokenUserBelongsToOrg(token: {
  userId?: unknown;
  orgId?: unknown;
  email?: string | null;
}): Promise<boolean> {
  if (!token.userId || !token.orgId) return false;

  const user = await User.findById(token.userId).select('email orgId').lean();
  if (!user?.orgId || String(user.orgId) !== String(token.orgId)) return false;

  // Routes look the user up again by this address, so it must still be theirs.
  return !token.email || user.email === token.email;
}
