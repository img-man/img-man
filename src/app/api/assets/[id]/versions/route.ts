// SPDX-License-Identifier: Apache-2.0
/** GET — the asset's versions, newest first. */
import { NextRequest, NextResponse } from 'next/server';
import { withEditableAsset } from '@/lib/version-routes';
import { AssetVersion, User } from '@/models';

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return withEditableAsset(req, id, async (asset) => {
    const rows = await AssetVersion.find({ assetId: asset._id }).sort({ number: -1 }).lean();
    const users = await User.find({ _id: { $in: rows.map((r) => r.createdById).filter(Boolean) } })
      .select('name email')
      .lean();
    const names = new Map(users.map((u) => [String(u._id), u.name || u.email]));
    const current = asset.currentVersion ?? 1;
    return NextResponse.json({
      current,
      versions: rows.map((r) => ({
        number: r.number,
        current: r.number === current,
        thumbnail: r.file?.thumbnailBase64 ?? null,
        sizeBytes: r.file?.sizeBytes,
        width: r.file?.width,
        height: r.file?.height,
        createdAt: r.createdAt,
        author: names.get(String(r.createdById)) ?? null,
        note: r.note ?? null,
      })),
    });
  });
}
