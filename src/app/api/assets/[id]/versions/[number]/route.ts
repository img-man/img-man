// SPDX-License-Identifier: Apache-2.0
/**
 * POST — make this version current.
 * DELETE — delete a version that is not current (owner or admin).
 */
import { NextRequest, NextResponse } from 'next/server';
import { withEditableAsset } from '@/lib/version-routes';
import { deleteVersion, makeCurrent } from '@/lib/asset-versions';

type Context = { params: Promise<{ id: string; number: string }> };

export async function POST(req: NextRequest, ctx: Context) {
  const { id, number } = await ctx.params;
  return withEditableAsset(req, id, async (asset) => {
    await makeCurrent(asset, Number(number));
    return NextResponse.json({ current: Number(number) });
  });
}

export async function DELETE(req: NextRequest, ctx: Context) {
  const { id, number } = await ctx.params;
  return withEditableAsset(req, id, async (asset, actor) => {
    if (actor.role !== 'owner' && actor.role !== 'admin') {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }
    await deleteVersion(asset, Number(number));
    return NextResponse.json({ success: true });
  });
}
