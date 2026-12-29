// SPDX-License-Identifier: Apache-2.0
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  tokenFindOne: vi.fn(),
  userFindById: vi.fn(),
  apiKeyFindById: vi.fn(),
  getServerSession: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: mocks.headers }));
vi.mock('next-auth', () => ({ getServerSession: mocks.getServerSession }));
vi.mock('@/auth', () => ({ authOptions: {} }));
vi.mock('@/lib/db', () => ({ connectToDatabase: vi.fn() }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: vi.fn(async () => ({ allowed: true })) }));
vi.mock('@/lib/api-keys', () => ({ verifyApiKey: vi.fn() }));
vi.mock('@/lib/storage', () => ({ getSignedDownloadUrl: vi.fn() }));
vi.mock('@/models', () => ({
  AccessToken: { findOne: mocks.tokenFindOne, findByIdAndUpdate: vi.fn(() => Promise.resolve()) },
  User: { findById: mocks.userFindById },
  ApiKey: { findById: mocks.apiKeyFindById },
  OrgMembership: {},
  MemberGroup: {},
  Organization: {},
}));

import { getSession } from '@/lib/session';
import { authenticateApiRequest, isErrorResponse } from '@/lib/api-auth';
import { GET as me } from '@/app/api/v1/auth/me/route';

const bearer = 'Bearer imgt_abc';
const request = () =>
  new NextRequest('http://localhost/api/v1/auth/me', { headers: { authorization: bearer } });

const accessToken = {
  _id: 't1',
  userId: 'user1',
  orgId: 'org1',
  email: 'a@example.com',
  role: 'editor',
  isActive: true,
  expiresAt: new Date(Date.now() + 60_000),
};

function givenUser(user: Record<string, unknown> | null) {
  mocks.userFindById.mockReturnValue({ select: () => ({ lean: () => Promise.resolve(user) }) });
}

const rejected: Array<[string, Record<string, unknown> | null]> = [
  ["belongs to another organization", { email: 'a@example.com', orgId: 'org2' }],
  ['has no organization', { email: 'a@example.com' }],
  ['no longer has the token email', { email: 'changed@example.com', orgId: 'org1' }],
  ['no longer exists', null],
];

describe('access tokens are bound to the organization of their user', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.headers.mockResolvedValue(new Headers({ authorization: bearer }));
    // Thenable for the callers that await the query, chainable for the others.
    mocks.tokenFindOne.mockImplementation(() =>
      Object.assign(Promise.resolve(accessToken), {
        lean: () => Promise.resolve(accessToken),
        populate: () => Promise.resolve(accessToken),
      }),
    );
    mocks.apiKeyFindById.mockResolvedValue({
      _id: 'k1',
      name: 'key',
      permissions: ['read'],
      allowedDomains: [],
      rateLimit: 60,
    });
  });

  it.each(rejected)('rejects a token whose user %s', async (_label, user) => {
    givenUser(user);

    expect(await getSession()).toBeNull();

    const api = await authenticateApiRequest(request(), 'read');
    expect(isErrorResponse(api) && api.status).toBe(401);

    expect((await me(request())).status).toBe(401);
  });

  it('accepts a token whose user belongs to the token organization', async () => {
    givenUser({ email: 'a@example.com', orgId: 'org1' });

    expect((await getSession())?.user).toMatchObject({ email: 'a@example.com', orgId: 'org1' });

    const api = await authenticateApiRequest(request(), 'read');
    expect(isErrorResponse(api)).toBe(false);
  });
});
