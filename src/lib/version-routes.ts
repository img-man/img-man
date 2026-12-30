// SPDX-License-Identifier: Apache-2.0
/** Shared plumbing for the dashboard's replace and version routes. */
import { NextRequest, NextResponse } from 'next/server';
import { isValidObjectId } from 'mongoose';
import { getActorFromRequest, isActorErrorResponse, type ActorContext } from '@/lib/actor-auth';
import { connectToDatabase } from '@/lib/db';
import { Asset } from '@/models';
import { canPerform } from '@/lib/permissions';
import { VersionError } from '@/lib/asset-versions';

export async function withEditableAsset(
  req: NextRequest,
  id: string,
  handler: (asset: any, actor: ActorContext) => Promise<NextResponse>, // eslint-disable-line @typescript-eslint/no-explicit-any
): Promise<NextResponse> {
  const actor = await getActorFromRequest(req, 'write');
  if (isActorErrorResponse(actor)) return actor;
  if (!canPerform(actor.role, 'edit')) {
    return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
  }
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
  }

  await connectToDatabase();
  const asset = await Asset.findOne({ _id: id, orgId: actor.orgId, isDeleted: { $ne: true } });
  if (!asset) return NextResponse.json({ error: 'Asset not found' }, { status: 404 });

  try {
    return await handler(asset, actor);
  } catch (err) {
    if (err instanceof VersionError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
