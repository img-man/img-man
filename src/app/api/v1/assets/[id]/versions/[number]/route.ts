// SPDX-License-Identifier: Apache-2.0
/** POST /api/v1/assets/{id}/versions/{number} — make it current. Auth: API Key (write) */
import { NextRequest, NextResponse } from 'next/server';
import { makeCurrent } from '@/lib/asset-versions';
import { withV1Asset } from '@/lib/v1-asset';

export { OPTIONS } from '@/lib/v1-asset';

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string; number: string }> },
) {
  const { id, number } = await ctx.params;
  return withV1Asset(req, id, async (asset) => {
    await makeCurrent(asset, Number(number));
    return NextResponse.json({ current: Number(number) });
  });
}
