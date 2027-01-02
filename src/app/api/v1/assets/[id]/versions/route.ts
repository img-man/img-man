// SPDX-License-Identifier: Apache-2.0
/** GET /api/v1/assets/{id}/versions — Auth: API Key (read) */
import { NextRequest, NextResponse } from 'next/server';
import { listVersions } from '@/lib/asset-versions';
import { withV1Asset } from '@/lib/v1-asset';

export { OPTIONS } from '@/lib/v1-asset';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withV1Asset(req, id, async (asset) => {
    const { current, versions } = await listVersions(asset);
    // Thumbnails are inline image data for the dashboard; API callers do not need them.
    return NextResponse.json({
      current,
      versions: versions.map((v) => ({ ...v, thumbnail: undefined, author: undefined })),
    });
  }, 'read');
}
