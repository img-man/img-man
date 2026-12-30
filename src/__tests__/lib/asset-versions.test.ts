// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  assetUpdate: vi.fn(),
  usage: vi.fn(),
  rows: { updateOne: vi.fn(), findOne: vi.fn(), findOneAndUpdate: vi.fn(), find: vi.fn(), create: vi.fn(), deleteOne: vi.fn(), deleteMany: vi.fn() },
  unreferenced: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('@/models', () => ({
  Asset: { updateOne: m.assetUpdate },
  AssetVersion: m.rows,
  Organization: { updateOne: m.usage },
}));
vi.mock('@/lib/storage', () => ({
  getGcsBucket: async () => ({ file: () => ({ delete: m.remove }) }),
}));
vi.mock('@/lib/storage-refs', () => ({ unreferencedKeys: m.unreferenced }));

import { addVersion, deleteVersion, makeCurrent } from '@/lib/asset-versions';

const asset = { _id: 'a1', orgId: 'o1', storageKey: 'old.png', mimeType: 'image/png', sizeBytes: 10 };
const file = { storageKey: 'new.png', mimeType: 'image/png', sizeBytes: 20 };
const chain = (value: unknown) => {
  const q: Record<string, unknown> = {};
  for (const method of ['sort', 'select', 'skip']) q[method] = () => q;
  q.lean = () => Promise.resolve(value);
  return q;
};

beforeEach(() => {
  vi.clearAllMocks();
  m.assetUpdate.mockResolvedValue({ modifiedCount: 1 });
  m.rows.findOne.mockReturnValue(chain(null));
  m.rows.find.mockReturnValue(chain([]));
  m.rows.findOneAndUpdate.mockReturnValue(chain(null));
  m.rows.deleteOne.mockResolvedValue({ deletedCount: 1 });
  m.rows.create.mockResolvedValue({ _id: 'row2' });
  m.unreferenced.mockResolvedValue([]);
});

describe('addVersion', () => {
  it('keeps the old file as version 1 and promotes only if nothing changed', async () => {
    await expect(addVersion(asset, file)).resolves.toBe(2);

    expect(m.rows.updateOne.mock.calls[0][0]).toEqual({ assetId: 'a1', number: 1 });
    expect(m.rows.updateOne.mock.calls[0][1].$set.storageKey).toBe('old.png');
    expect(m.assetUpdate.mock.calls[0][0]).toEqual({ _id: 'a1', orgId: 'o1', storageKey: 'old.png' });
    expect(m.assetUpdate.mock.calls[0][1].$set.storageKey).toBe('new.png');
    expect(m.remove).not.toHaveBeenCalled();
  });

  it('drops the new row when the asset changed meanwhile', async () => {
    m.assetUpdate.mockResolvedValue({ modifiedCount: 0 });

    await expect(addVersion(asset, file)).rejects.toMatchObject({ status: 409 });
    expect(m.rows.deleteOne).toHaveBeenCalledWith({ _id: 'row2' });
    expect(m.usage).not.toHaveBeenCalled();
  });
});

describe('what carries over', () => {
  const known = { ...asset, exif: { camera: 'x' } };

  it('keeps what is known about an edited picture', async () => {
    await addVersion(known, file, { edit: true });
    expect(m.assetUpdate.mock.calls[0][1].$set.exif).toEqual({ camera: 'x' });
  });

  it('forgets it when the file is replaced', async () => {
    await addVersion(known, file);
    expect(m.assetUpdate.mock.calls[0][1].$unset.exif).toBe(1);
  });
});

describe('switching and deleting', () => {
  it('reports a version that does not exist', async () => {
    await expect(makeCurrent(asset, 7)).rejects.toMatchObject({ status: 404 });
    expect(m.assetUpdate).not.toHaveBeenCalled();
  });

  it('refuses to delete the current version', async () => {
    await expect(deleteVersion(asset, 1)).rejects.toMatchObject({ status: 400 });
    expect(m.rows.deleteOne).not.toHaveBeenCalled();
  });

  it('deletes only the files nothing else uses', async () => {
    m.rows.findOne.mockReturnValue(chain({ _id: 'row2', file }));
    m.unreferenced.mockResolvedValue([]);

    await deleteVersion({ ...asset, currentVersion: 1 }, 2);

    expect(m.rows.deleteOne).toHaveBeenCalledWith({ _id: 'row2', supersededAt: { $ne: null } });
    expect(m.remove).not.toHaveBeenCalled();
  });
});
