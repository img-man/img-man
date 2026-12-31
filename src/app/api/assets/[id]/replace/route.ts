// SPDX-License-Identifier: Apache-2.0
/** POST { fileName, contentType } — get a URL to upload a replacement file. */
import { NextRequest, NextResponse } from 'next/server';
import { withEditableAsset } from '@/lib/version-routes';
import { startReplace } from '@/lib/asset-replace';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withEditableAsset(req, id, async (asset) =>
    NextResponse.json(await startReplace(asset, await req.json().catch(() => ({})))),
  );
}
