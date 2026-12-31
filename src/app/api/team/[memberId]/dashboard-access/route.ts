// SPDX-License-Identifier: Apache-2.0
/**
 * POST /api/team/[memberId]/dashboard-access
 * Body: { enabled: boolean }
 *
 * Owner only, signed in to the dashboard. Switching access on (again) returns a
 * temporary password, once; the member must change it at first sign-in.
 */
import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { hash } from 'bcryptjs';
import { isValidObjectId } from 'mongoose';
import { getSession } from '@/lib/session';
import { connectToDatabase } from '@/lib/db';
import { AccessToken, OrgMembership, User } from '@/models';
import { dashboardAccess } from '@/lib/dashboard-access';

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ memberId: string }> },
) {
  // Tokens and API keys must not be able to hand out passwords.
  if (req.headers.get('authorization')) return fail(401, 'Sign in to the dashboard to do this');
  const session = await getSession();
  if (!session?.user?.email) return fail(401, 'Unauthorized');

  await connectToDatabase();
  const owner = await User.findOne({ email: session.user.email }).lean();
  if (!owner?.orgId || (await dashboardAccess(owner)) !== 'owner') {
    return fail(403, 'Only the workspace owner can manage dashboard access');
  }

  const { memberId } = await ctx.params;
  const { enabled } = await req.json().catch(() => ({}));
  if (typeof enabled !== 'boolean') return fail(400, 'enabled must be true or false');
  if (!isValidObjectId(memberId)) return fail(404, 'Member not found');

  const member = await OrgMembership.findOne({
    _id: memberId,
    orgId: owner.orgId,
    status: { $in: ['active', 'pending'] },
  });
  if (!member) return fail(404, 'Member not found');
  if (member.role === 'owner') return fail(400, 'The owner always has access');

  if (!enabled) {
    member.dashboardLogin = false;
    await member.save();
    return NextResponse.json({ enabled: false });
  }

  if (!member.email) return fail(400, 'This member has no email address to sign in with');
  let user = await User.findOne({ email: member.email }).select('+passwordHash');
  // Somebody removed earlier, or who signed in with Google before being set up:
  // no workspace, no password of their own, and nobody else knows them.
  if (user && !user.orgId && !user.passwordHash) {
    const elsewhere = await OrgMembership.findOne({
      orgId: { $ne: owner.orgId },
      email: member.email,
    });
    if (!elsewhere) {
      await User.updateOne({ _id: user._id, orgId: null }, { $set: { orgId: owner.orgId, role: member.role } });
      user.orgId = owner.orgId;
    }
  }
  // An account that is not in this workspace is somebody else's to manage.
  if (user && String(user.orgId) !== String(owner.orgId)) {
    return fail(409, 'This email belongs to an account outside your workspace');
  }

  const temporaryPassword = `Tmp-${randomBytes(12).toString('base64url')}-9a`;
  const fields = {
    passwordHash: await hash(temporaryPassword, 12),
    mustChangeCredentials: true,
    passwordChangedAt: new Date(),
  };
  if (user) {
    await User.updateOne({ _id: user._id, orgId: owner.orgId }, { $set: fields });
    await AccessToken.updateMany({ userId: user._id }, { $set: { isActive: false } });
  } else {
    user = await User.create({
      ...fields,
      name: member.inviteName || member.email.split('@')[0],
      email: member.email,
      orgId: owner.orgId,
      role: member.role,
    });
  }

  member.userId = user._id;
  member.status = 'active';
  member.inviteToken = undefined;
  member.dashboardLogin = true;
  await member.save();

  return NextResponse.json({ enabled: true, temporaryPassword });
}
