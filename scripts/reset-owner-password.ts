// SPDX-License-Identifier: Apache-2.0
/**
 * For an owner who is locked out. Run on the server:
 *
 *   MONGODB_URI=... OWNER_EMAIL=you@example.com \
 *     node --experimental-strip-types scripts/reset-owner-password.ts
 *
 * Prints a temporary password that must be changed at the next sign-in.
 */
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';

const uri = process.env.MONGODB_URI;
const email = process.env.OWNER_EMAIL?.toLowerCase().trim();
if (!uri || !email) {
  console.error('Set MONGODB_URI and OWNER_EMAIL.');
  process.exit(1);
}

await mongoose.connect(uri);
const db = mongoose.connection.db!;
const user = await db.collection('users').findOne({ email });
const owned = user && (await db.collection('organizations').findOne({ ownerId: user._id }));

if (!user || !owned) {
  console.error('No workspace owner has that email.');
  process.exitCode = 1;
} else {
  const password = `Tmp-${randomBytes(12).toString('base64url')}-9a`;
  await db.collection('users').updateOne(
    { _id: user._id },
    {
      $set: {
        passwordHash: await bcrypt.hash(password, 12),
        mustChangeCredentials: true,
        passwordChangedAt: new Date(),
      },
    },
  );
  console.log(`Temporary password for ${email}: ${password}`);
}
await mongoose.disconnect();
