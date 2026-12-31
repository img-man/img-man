// SPDX-License-Identifier: Apache-2.0
/**
 * Who may use the dashboard with their own sign-in. Embed access tokens are a
 * separate login and are not affected by any of this.
 */
import { isValidObjectId } from 'mongoose';
import { Organization, OrgMembership, User } from '@/models';
import { connectToDatabase } from '@/lib/db';

interface AccountUser {
  _id: unknown;
  email: string;
  orgId?: unknown;
  role?: string;
  mustChangeCredentials?: boolean;
  passwordChangedAt?: Date;
}

export async function ownsOrganization(user: AccountUser): Promise<boolean> {
  const org = await Organization.findById(user.orgId).select('ownerId').lean();
  return !!org?.ownerId && String(org.ownerId) === String(user._id);
}

/** 'owner', 'member' (switched on by the owner) or null for no access. */
export async function dashboardAccess(user: AccountUser): Promise<'owner' | 'member' | null> {
  // Somebody without a workspace yet is on their way to creating or joining one.
  if (!user.orgId) return 'owner';
  if (await ownsOrganization(user)) return 'owner';
  const membership = await OrgMembership.findOne({
    orgId: user.orgId,
    email: user.email,
    status: 'active',
  })
    .select('role dashboardLogin')
    .lean();
  if (membership?.role === 'owner') return 'owner';
  return membership?.dashboardLogin ? 'member' : null;
}

/** Whether a cookie session is still good. Checked on every request. */
export async function cookieSessionAllowed(
  userId: string | undefined,
  email: string,
  signedInAt: number | undefined,
  allowPasswordChange: boolean,
): Promise<boolean> {
  await connectToDatabase();
  // By id, so that a session opened under an old address is still checked.
  const byId = !!userId && isValidObjectId(userId);
  const user = await User.findOne(byId ? { _id: userId } : { email })
    .select('email orgId role mustChangeCredentials passwordChangedAt')
    .lean();
  // Without an id, routes look the user up themselves and refuse an unknown one.
  if (!user) return !byId;
  // Routes find the user by the session's address, so it must still be theirs.
  if (byId && user.email !== email.toLowerCase()) return false;
  if (user.passwordChangedAt && (signedInAt ?? 0) < new Date(user.passwordChangedAt).getTime()) {
    return false;
  }
  if (user.mustChangeCredentials && !allowPasswordChange) return false;
  return (await dashboardAccess(user as AccountUser)) !== null;
}

/**
 * Google and GitHub sign-in are for owners and for people who have no workspace
 * yet. A member signs in with the password the owner manages.
 */
export async function oauthAllowed(email: string): Promise<boolean> {
  await connectToDatabase();
  const user = await User.findOne({ email: email.toLowerCase().trim() })
    .select('email orgId')
    .lean();
  return !user || (await dashboardAccess(user as AccountUser)) === 'owner';
}
