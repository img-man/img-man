// SPDX-License-Identifier: Apache-2.0
/** POST { note? } — make the uploaded replacement the current version. */
import { NextRequest, NextResponse } from 'next/server';
import { withEditableAsset } from '@/lib/version-routes';
import { confirmReplace } from '@/lib/asset-replace';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withEditableAsset(req, id, async (asset, actor) => {
    const { note } = await req.json().catch(() => ({}));
    const version = await confirmReplace(asset, { userId: actor.userId, note });
    return NextResponse.json({ version });
  });
}
