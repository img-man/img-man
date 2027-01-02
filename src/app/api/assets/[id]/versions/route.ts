// SPDX-License-Identifier: Apache-2.0
/** GET — the asset's versions, newest first. */
import { NextRequest, NextResponse } from 'next/server';
import { withEditableAsset } from '@/lib/version-routes';
import { listVersions } from '@/lib/asset-versions';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withEditableAsset(req, id, async (asset) => NextResponse.json(await listVersions(asset)));
}
