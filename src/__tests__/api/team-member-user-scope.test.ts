// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  membershipFindOne: vi.fn(),
  membershipUpdate: vi.fn(),
  userUpdateOne: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ connectToDatabase: vi.fn() }));
vi.mock('@/lib/auth-context', () => ({
  requireAuthContext: vi.fn(async () => ({
    userId: 'owner1',
    email: 'owner@example.com',
    orgId: 'org1',
    role: 'owner',
  })),
}));
vi.mock('@/models', () => ({
  OrgMembership: { findOne: mocks.membershipFindOne, findByIdAndUpdate: mocks.membershipUpdate },
  User: { updateOne: mocks.userUpdateOne },
}));

import { DELETE, PATCH } from '@/app/api/team/[memberId]/route';

const context = { params: Promise.resolve({ memberId: 'm1' }) };
const url = 'http://localhost/api/team/m1';

describe('team member routes never write to another organization\'s user', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.membershipFindOne.mockReturnValue({
      lean: () =>
        Promise.resolve({
          _id: 'm1',
          userId: 'user1',
          email: 'member@example.com',
          role: 'editor',
          status: 'active',
        }),
    });
  });

  it('scopes a role change to this organization', async () => {
    const res = await PATCH(
      new NextRequest(url, { method: 'PATCH', body: JSON.stringify({ role: 'viewer' }) }),
      context,
    );

    expect(res.status).toBe(200);
    expect(mocks.userUpdateOne).toHaveBeenCalledWith(
      { _id: 'user1', orgId: 'org1' },
      { role: 'viewer' },
    );
  });

  it('scopes a removal to this organization', async () => {
    const res = await DELETE(new NextRequest(url, { method: 'DELETE' }), context);

    expect(res.status).toBe(200);
    expect(mocks.userUpdateOne).toHaveBeenCalledWith(
      { _id: 'user1', orgId: 'org1' },
      { $unset: { orgId: 1 }, role: 'viewer' },
    );
  });
});
