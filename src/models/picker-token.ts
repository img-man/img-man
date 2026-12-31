// SPDX-License-Identifier: Apache-2.0
import mongoose, { Schema, type Document, type Types } from 'mongoose';

/** A short-lived login for the embedded asset picker: one folder, one website. */
export interface IPickerToken extends Document {
  tokenHash: string;
  orgId: Types.ObjectId;
  apiKeyId: Types.ObjectId;
  folderId: Types.ObjectId;
  origin: string;
  canUpload: boolean;
  expiresAt: Date;
}

const PickerTokenSchema = new Schema<IPickerToken>(
  {
    tokenHash: { type: String, required: true, unique: true },
    orgId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    apiKeyId: { type: Schema.Types.ObjectId, ref: 'ApiKey', required: true },
    folderId: { type: Schema.Types.ObjectId, ref: 'Folder', required: true },
    origin: { type: String, required: true },
    canUpload: { type: Boolean, default: false },
    // MongoDB removes a token once it has expired.
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

export const PickerToken =
  mongoose.models.PickerToken ?? mongoose.model<IPickerToken>('PickerToken', PickerTokenSchema);
