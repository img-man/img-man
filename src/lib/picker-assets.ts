// SPDX-License-Identifier: Apache-2.0
/** The shape the picker shows and hands to the host page. */
import { getPublicAssetUrl } from '@/lib/asset-url';

export interface PickerAsset {
  id: string;
  url: string;
  name: string;
  mimeType: string;
  width: number;
  height: number;
  thumbnail?: string;
}

export function pickerAsset(
  asset: {
    _id: unknown;
    name: string;
    mimeType: string;
    width?: number;
    height?: number;
    thumbnailBase64?: string | null;
  },
  origin: string,
): PickerAsset {
  const id = String(asset._id);
  const thumb = asset.thumbnailBase64;
  return {
    id,
    // Absolute, because it is used on the host's site.
    url: new URL(getPublicAssetUrl(id), origin).toString(),
    name: asset.name,
    mimeType: asset.mimeType,
    width: asset.width ?? 0,
    height: asset.height ?? 0,
    thumbnail: thumb && !thumb.startsWith('data:') ? `data:image/webp;base64,${thumb}` : thumb || undefined,
  };
}

/** The address people reach this app at. */
export function appOrigin(req: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL;
  return new URL(configured || req.url).origin;
}
