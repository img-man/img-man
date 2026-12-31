// SPDX-License-Identifier: Apache-2.0
import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IAssetVersion extends Document {
  orgId: Types.ObjectId;
  assetId: Types.ObjectId;
  number: number;
  /** The asset's file fields as they were for this version. */
  file: Record<string, unknown>;
  /** Copied out of `file` so that storage cleanup can query them. */
  storageKey: string;
  thumbnailStorageKey?: string | null;
  createdById?: Types.ObjectId;
  note?: string;
  /** When this version stopped being current. */
  supersededAt?: Date | null;
  createdAt: Date;
}

const AssetVersionSchema = new Schema<IAssetVersion>(
  {
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    assetId: { type: Schema.Types.ObjectId, ref: 'Asset', required: true },
    number: { type: Number, required: true },
    file: { type: Schema.Types.Mixed, required: true },
    storageKey: { type: String, required: true },
    thumbnailStorageKey: String,
    createdById: { type: Schema.Types.ObjectId, ref: 'User' },
    note: String,
    supersededAt: { type: Date, default: null },
  },
  { timestamps: true },
);

AssetVersionSchema.index({ assetId: 1, number: 1 }, { unique: true });
AssetVersionSchema.index({ orgId: 1, storageKey: 1 });
AssetVersionSchema.index({ storageKey: 1 });
AssetVersionSchema.index({ thumbnailStorageKey: 1 });

export const AssetVersion =
  mongoose.models.AssetVersion ??
  mongoose.model<IAssetVersion>('AssetVersion', AssetVersionSchema);
