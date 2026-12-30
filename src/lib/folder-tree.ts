// SPDX-License-Identifier: Apache-2.0
import { Folder } from '@/models';

/**
 * The folder and everything under it, following parentId. Folder.path is not
 * used: it is stored in two formats and goes stale when folders move.
 */
export async function folderSubtreeIds(orgId: string, rootId: string): Promise<string[]> {
  const folders = await Folder.find({ orgId }).select('_id parentId').lean();
  const children = new Map<string, string[]>();
  for (const folder of folders) {
    if (!folder.parentId) continue;
    const parent = String(folder.parentId);
    children.set(parent, [...(children.get(parent) ?? []), String(folder._id)]);
  }
  const found = new Set([rootId]);
  for (const id of found) {
    for (const child of children.get(id) ?? []) found.add(child);
  }
  return [...found];
}
