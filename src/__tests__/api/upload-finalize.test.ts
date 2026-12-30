// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  metadata: vi.fn(),
  claim: vi.fn(),
  usage: vi.fn(),
  bandwidth: vi.fn(),
}));

vi.mock('@/models', () => ({
  Asset: { updateOne: m.claim },
  Organization: { updateOne: m.usage },
  AiJob: {},
}));
vi.mock('@/lib/storage', () => ({
  getSignedDownloadUrl: vi.fn(),
  getGcsBucket: async () => ({
    file: () => ({ getMetadata: m.metadata }),
  }),
}));
vi.mock('@/lib/bandwidth', () => ({ trackBandwidth: m.bandwidth }));

import { finalizeUpload } from '@/lib/upload-finalize';

const asset = {
  _id: 'a1',
  orgId: 'org1',
  storageKey: 'uploads/x/a.pdf',
  mimeType: 'application/pdf',
  uploadPending: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  m.metadata.mockResolvedValue([{ size: '2048' }]);
  m.claim.mockResolvedValue({ modifiedCount: 1 });
});

describe('finalizeUpload', () => {
  it('counts the stored size', async () => {
    await expect(finalizeUpload(asset)).resolves.toBe('completed');
    expect(m.usage).toHaveBeenCalledWith(
      { _id: 'org1' },
      { $inc: { 'usage.storageBytes': 2048 } },
    );
  });

  it('does nothing when the file is not there', async () => {
    m.metadata.mockRejectedValue(Object.assign(new Error('No such object'), { code: 404 }));
    await expect(finalizeUpload(asset)).resolves.toBe('missing');
    expect(m.claim).not.toHaveBeenCalled();
  });

  it('does not call a storage failure a missing file', async () => {
    m.metadata.mockRejectedValue(new Error('timeout'));
    await expect(finalizeUpload(asset)).rejects.toThrow('timeout');
  });

  it('counts an upload only once', async () => {
    m.claim.mockResolvedValue({ modifiedCount: 0 });
    await expect(finalizeUpload(asset)).resolves.toBe('already');
    expect(m.usage).not.toHaveBeenCalled();
  });
});
