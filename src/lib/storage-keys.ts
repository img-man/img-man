// SPDX-License-Identifier: Apache-2.0
/**
 * Storage keys name the organization that owns them. Several organizations can
 * share one bucket, so a key sent by a client must be checked before use.
 */
export function isOrgStorageKey(key: unknown, orgId: string): key is string {
  if (typeof key !== 'string' || !orgId || key.split('/').includes('..')) {
    return false;
  }
  return new RegExp(`^(thumbnails/)?((orgs|assets|variants)/)?${orgId}/`).test(key);
}
