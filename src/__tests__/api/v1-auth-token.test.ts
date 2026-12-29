// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockApiKeyFindOne,
  mockApiKeyFindByIdAndUpdate,
  mockUserFindOne,
  mockUserCreate,
  mockUserFindOneAndUpdate,
  mockUserFindById,
  mockOrgMembershipFindOne,
  mockOrgMembershipCreate,
  mockOrgMembershipDeleteMany,
  mockOrgMembershipFindByIdAndUpdate,
  mockAccessTokenCreate,
  mockOrganizationFindById,
  mockBcryptCompare,
  mockBcryptHash,
} = vi.hoisted(() => ({
  mockApiKeyFindOne: vi.fn(),
  mockApiKeyFindByIdAndUpdate: vi.fn(),
  mockUserFindOne: vi.fn(),
  mockUserCreate: vi.fn(),
  mockUserFindOneAndUpdate: vi.fn(),
  mockUserFindById: vi.fn(),
  mockOrgMembershipFindOne: vi.fn(),
  mockOrgMembershipCreate: vi.fn(),
  mockOrgMembershipDeleteMany: vi.fn(),
  mockOrgMembershipFindByIdAndUpdate: vi.fn(),
  mockAccessTokenCreate: vi.fn(),
  mockOrganizationFindById: vi.fn(),
  mockBcryptCompare: vi.fn(),
  mockBcryptHash: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  connectToDatabase: vi.fn(),
}));

vi.mock('bcryptjs', () => ({
  default: {
    compare: mockBcryptCompare,
    hash: mockBcryptHash,
  },
}));

vi.mock('@/models', () => ({
  User: {
    findOne: mockUserFindOne,
    create: mockUserCreate,
    findOneAndUpdate: mockUserFindOneAndUpdate,
    findById: mockUserFindById,
  },
  OrgMembership: {
    findOne: mockOrgMembershipFindOne,
    create: mockOrgMembershipCreate,
    deleteMany: mockOrgMembershipDeleteMany,
    findByIdAndUpdate: mockOrgMembershipFindByIdAndUpdate,
  },
  ApiKey: {
    findOne: mockApiKeyFindOne,
    findByIdAndUpdate: mockApiKeyFindByIdAndUpdate,
  },
  AccessToken: {
    create: mockAccessTokenCreate,
  },
  Organization: {
    findById: mockOrganizationFindById,
  },
}));

import { POST } from '@/app/api/v1/auth/token/route';

function makeRequest(body: Record<string, unknown>) {
  return new NextRequest('http://localhost/api/v1/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'user-agent': 'vitest' },
    body: JSON.stringify(body),
  });
}

describe('/api/v1/auth/token', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockApiKeyFindOne.mockReturnValue({
      select: () =>
        Promise.resolve({
          _id: 'key1',
          orgId: 'org1',
          keyHash: 'hashed-api-key',
          isRevoked: false,
          expiresAt: null,
          createdById: 'owner1',
          permissions: ['read', 'write'],
        }),
    });
    mockOrganizationFindById.mockReturnValue({
      select: () => ({
        lean: () =>
          Promise.resolve({
            embedConfig: {
              showLogo: true,
              showName: true,
              defaultNewUserRole: 'viewer',
              allowedEmailDomains: [],
            },
          }),
      }),
    });
    mockBcryptCompare.mockResolvedValue(true);
    mockBcryptHash.mockResolvedValue('hashed-token');
    mockOrgMembershipDeleteMany.mockResolvedValue({ deletedCount: 0 });
    mockApiKeyFindByIdAndUpdate.mockResolvedValue(null);
    mockAccessTokenCreate.mockResolvedValue({ _id: 'token1' });
  });

  it('auto-provisions a new white-label user using the configured default role', async () => {
    mockUserFindOne.mockResolvedValue(null);
    mockOrgMembershipFindOne.mockResolvedValue(null);
    mockUserCreate.mockResolvedValue({
      _id: 'user1',
      email: 'new@example.com',
      phone: '+1234567890',
      name: 'New User',
    });
    mockOrgMembershipCreate.mockResolvedValue({
      _id: 'membership1',
      role: 'viewer',
      userId: 'user1',
    });

    const res = await POST(
      makeRequest({
        apiKey: 'img_12345678abcdefgh',
        email: 'new@example.com',
        phone: '+1234567890',
        name: 'New User',
        expiresIn: '24h',
      }),
    );
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(mockUserCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'new@example.com',
        role: 'viewer',
        orgId: 'org1',
      }),
    );
    expect(mockOrgMembershipCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: 'org1',
        userId: 'user1',
        role: 'viewer',
        invitedBy: 'owner1',
        status: 'active',
      }),
    );
    expect(mockAccessTokenCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user1',
        role: 'viewer',
        email: 'new@example.com',
      }),
    );
    expect(data.user.role).toBe('viewer');
  });

  it('rejects phone-only first-time provisioning because email is required for a new user record', async () => {
    mockUserFindOne.mockResolvedValue(null);
    mockOrgMembershipFindOne.mockResolvedValue(null);

    const res = await POST(
      makeRequest({
        apiKey: 'img_12345678abcdefgh',
        phone: '+1234567890',
        expiresIn: '24h',
      }),
    );
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toContain('Email is required');
    expect(mockUserCreate).not.toHaveBeenCalled();
    expect(mockOrgMembershipCreate).not.toHaveBeenCalled();
  });

  it('rejects new white-label provisioning when email is outside the allowed domain list', async () => {
    mockOrganizationFindById.mockReturnValue({
      select: () => ({
        lean: () =>
          Promise.resolve({
            embedConfig: {
              showLogo: true,
              showName: true,
              defaultNewUserRole: 'viewer',
              allowedEmailDomains: ['img-man.com'],
            },
          }),
      }),
    });
    mockUserFindOne.mockResolvedValue(null);
    mockOrgMembershipFindOne.mockResolvedValue(null);

    const res = await POST(
      makeRequest({
        apiKey: 'img_12345678abcdefgh',
        email: 'new@other.com',
        name: 'New User',
        expiresIn: '24h',
      }),
    );
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toContain('@img-man.com');
    expect(mockUserCreate).not.toHaveBeenCalled();
    expect(mockOrgMembershipCreate).not.toHaveBeenCalled();
  });

  const request = () =>
    makeRequest({ apiKey: 'img_12345678abcdefgh', email: 'someone@example.com' });

  function expectNothingWritten() {
    expect(mockUserCreate).not.toHaveBeenCalled();
    expect(mockUserFindOneAndUpdate).not.toHaveBeenCalled();
    expect(mockOrgMembershipCreate).not.toHaveBeenCalled();
    expect(mockOrgMembershipDeleteMany).not.toHaveBeenCalled();
    expect(mockAccessTokenCreate).not.toHaveBeenCalled();
  }

  it("refuses to mint a token for another organization's user", async () => {
    mockUserFindOne.mockResolvedValue({ _id: 'victim', orgId: 'org2', email: 'someone@example.com' });
    mockOrgMembershipFindOne.mockResolvedValue(null);

    const res = await POST(request());

    expect(res.status).toBe(403);
    expectNothingWritten();
  });

  it('refuses a foreign user even when this org already holds a membership for them', async () => {
    mockUserFindOne.mockResolvedValue({ _id: 'victim', orgId: 'org2', email: 'someone@example.com' });
    mockOrgMembershipFindOne.mockResolvedValue({ _id: 'm1', role: 'viewer', userId: 'victim' });

    const res = await POST(request());

    expect(res.status).toBe(403);
    expectNothingWritten();
  });

  it('requires an API key with write permission', async () => {
    mockApiKeyFindOne.mockReturnValue({
      select: () =>
        Promise.resolve({
          _id: 'key1',
          orgId: 'org1',
          keyHash: 'hashed-api-key',
          isRevoked: false,
          permissions: ['read'],
        }),
    });

    const res = await POST(request());

    expect(res.status).toBe(403);
    expectNothingWritten();
  });

  describe('a user with no organization', () => {
    function givenOrgless({
      known = true,
      elsewhere = false,
      passwordHash = undefined as string | undefined,
      claimed = true,
    } = {}) {
      mockUserFindOne.mockResolvedValue({ _id: 'user9', email: 'someone@example.com' });
      mockUserFindById.mockReturnValue({
        select: () => ({ lean: () => Promise.resolve({ _id: 'user9', passwordHash }) }),
      });
      mockUserFindOneAndUpdate.mockResolvedValue(claimed ? { _id: 'user9' } : null);
      mockOrgMembershipFindOne.mockImplementation((query: Record<string, unknown>) => {
        if (query.status === 'active') return Promise.resolve(null);
        const otherOrgs = typeof query.orgId === 'object';
        const found = otherOrgs ? elsewhere : known;
        return Promise.resolve(found ? { _id: 'm0', status: 'revoked' } : null);
      });
      mockOrgMembershipCreate.mockResolvedValue({ _id: 'm9', role: 'viewer', userId: 'user9' });
    }

    it('takes back a former passwordless member', async () => {
      givenOrgless();

      const res = await POST(request());

      expect(res.status).toBe(200);
      expect(mockUserFindOneAndUpdate).toHaveBeenCalledWith(
        { _id: 'user9', orgId: null },
        { orgId: 'org1', role: 'viewer' },
      );
    });

    it.each([
      ['was never a member here', { known: false }],
      ['is known to another organization', { elsewhere: true }],
      ['has their own password', { passwordHash: 'hash' }],
    ])('refuses one who %s', async (_label, given) => {
      givenOrgless(given);

      const res = await POST(request());

      expect(res.status).toBe(403);
      expectNothingWritten();
    });

    it('mints nothing when another organization claims the user first', async () => {
      givenOrgless({ claimed: false });

      const res = await POST(request());

      expect(res.status).toBe(403);
      expect(mockAccessTokenCreate).not.toHaveBeenCalled();
    });
  });
});
