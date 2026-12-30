// SPDX-License-Identifier: Apache-2.0
/** POST /api/v1/assets/{id}/replace/confirm — Auth: API Key (write) */
import { NextRequest, NextResponse } from 'next/server';
import { confirmReplace } from '@/lib/asset-replace';
import { withV1Asset } from '@/lib/v1-asset';

export { OPTIONS } from '@/lib/v1-asset';

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withV1Asset(req, id, async (asset, auth) => {
    const body = await req.json().catch(() => ({}));
    return NextResponse.json({
      version: await confirmReplace(asset, { userId: auth.userId, note: body.note }),
    });
  });
}
