// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isBlockedAddress, safeFetch } from '@/lib/safe-fetch';

let base = '';
const server = http.createServer((req, res) => {
  if (req.url === '/redirect') {
    res.writeHead(302, { location: 'http://169.254.169.254/latest' }).end();
    return;
  }
  if (req.url === '/bad-redirect') {
    res.writeHead(302, { location: 'http://[' }).end();
    return;
  }
  res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.alloc(100));
});

beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
});

/** Lets the test server through while keeping every other rule. */
const allowLoopback = (a: string) => a !== '127.0.0.1' && isBlockedAddress(a);

describe('isBlockedAddress', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1',
    '::127.0.0.1', 'fec0::1', '::ffff:127.0.0.1', '::ffff:a9fe:a9fe', 'not-an-address',
  ])('blocks %s', (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])('allows %s', (address) => {
    expect(isBlockedAddress(address)).toBe(false);
  });
});

describe('safeFetch', () => {
  it('downloads an allowed file', async () => {
    const file = await safeFetch(`${base}/a.png`, { maxBytes: 1000, isBlocked: allowLoopback });

    expect(file.contentType).toBe('image/png');
    expect(file.buffer).toHaveLength(100);
  });

  it.each([
    'http://127.0.0.1/', 'http://[::1]/', 'http://localhost/', 'http://2130706433/',
    'file:///etc/passwd', 'not a url',
  ])('refuses %s', async (url) => {
    await expect(safeFetch(url, { maxBytes: 1000 })).rejects.toThrow();
  });

  it('checks the target of a redirect', async () => {
    await expect(
      safeFetch(`${base}/redirect`, { maxBytes: 1000, isBlocked: allowLoopback }),
    ).rejects.toThrow('private address');
  });

  it('rejects a malformed redirect', async () => {
    await expect(
      safeFetch(`${base}/bad-redirect`, { maxBytes: 1000, isBlocked: allowLoopback }),
    ).rejects.toThrow('Invalid redirect');
  });

  it('checks the address again after an earlier connection', async () => {
    const url = `${base.replace('127.0.0.1', 'localhost')}/a.png`;
    let checks = 0;
    const isBlocked = () => {
      checks += 1;
      return false;
    };
    await safeFetch(url, { maxBytes: 1000, isBlocked });
    const first = checks;
    await safeFetch(url, { maxBytes: 1000, isBlocked });

    expect(checks).toBe(first * 2);
  });

  it('stops at the size limit', async () => {
    await expect(
      safeFetch(`${base}/a.png`, { maxBytes: 10, isBlocked: allowLoopback }),
    ).rejects.toThrow('too large');
  });
});
