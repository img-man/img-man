// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const m = vi.hoisted(() => ({
  auth: vi.fn(),
  findOne: vi.fn(),
  listVersions: vi.fn(),
  makeCurrent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  authenticateApiRequest: m.auth,
  isErrorResponse: (v: unknown) => v instanceof NextResponse,
  addCorsHeaders: (res: NextResponse) => res,
  applyFolderScope: vi.fn().mockResolvedValue(null),
}));
vi.mock('@/lib/db', () => ({ connectToDatabase: vi.fn() }));
vi.mock('@/models', () => ({ Asset: { findOne: m.findOne } }));
vi.mock('@/lib/asset-versions', () => ({
  listVersions: m.listVersions,
  makeCurrent: m.makeCurrent,
  VersionError: class extends Error {},
}));

import { GET } from '@/app/api/v1/assets/[id]/versions/route';
import { POST } from '@/app/api/v1/assets/[id]/versions/[number]/route';

const id = '6650f1a2b3c4d5e6f7890123';
const req = () => new NextRequest('https://example.test/x');

beforeEach(() => {
  vi.clearAllMocks();
  m.auth.mockResolvedValue({ orgId: 'o', userRole: 'viewer', allowedDomains: [] });
  m.findOne.mockResolvedValue({ _id: id });
  m.listVersions.mockResolvedValue({
    current: 2,
    versions: [{ number: 2, current: true, thumbnail: 'data:x', author: 'a@example.test' }],
  });
});

describe('v1 asset versions', () => {
  it('lists with read permission and leaves out thumbnails and author names', async () => {
    const res = await GET(req(), { params: Promise.resolve({ id }) });
    expect(res.status).toBe(200);
    expect(m.auth).toHaveBeenCalledWith(expect.anything(), 'read');
    expect(await res.json()).toEqual({ current: 2, versions: [{ number: 2, current: true }] });
  });

  it('does not let a viewer switch the current version', async () => {
    const res = await POST(req(), { params: Promise.resolve({ id, number: '1' }) });
    expect(res.status).toBe(403);
    expect(m.makeCurrent).not.toHaveBeenCalled();
  });

  it('makes a version current for an editor', async () => {
    m.auth.mockResolvedValue({ orgId: 'o', allowedDomains: [] });
    const res = await POST(req(), { params: Promise.resolve({ id, number: '1' }) });
    expect(await res.json()).toEqual({ current: 1 });
    expect(m.makeCurrent).toHaveBeenCalledWith({ _id: id }, 1);
    expect(m.auth).toHaveBeenCalledWith(expect.anything(), 'write');
  });
});
