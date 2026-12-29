// SPDX-License-Identifier: Apache-2.0
/**
 * Downloads a caller-supplied URL without letting it reach this server's own
 * network. The address is checked at connect time, so a hostname cannot resolve
 * to a public address for the check and a private one for the request.
 */
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';

const blocked = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [
  ['::', 96], ['::ffff:0:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48],
  ['2002::', 16], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
] as const) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (!family) return true;
  return blocked.check(address, family === 4 ? 'ipv4' : 'ipv6');
}

export class UnsafeUrlError extends Error {}

export interface SafeFetchOptions {
  maxBytes: number;
  timeoutMs?: number;
  maxRedirects?: number;
  /** Overridable so tests can reach a local server. */
  isBlocked?: (address: string) => boolean;
}

export interface SafeFetchResult {
  contentType: string;
  buffer: Buffer;
}

export async function safeFetch(
  url: string,
  { maxBytes, timeoutMs = 30_000, maxRedirects = 3, isBlocked = isBlockedAddress }: SafeFetchOptions,
): Promise<SafeFetchResult> {
  const signal = AbortSignal.timeout(timeoutMs);

  const lookup: LookupFunction = (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
      if (!err && addresses.some((a) => isBlocked(a.address))) {
        err = new UnsafeUrlError('URL resolves to a private address');
      }
      if (err) return callback(err, '', 4);
      if (options.all) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    });
  };

  function get(target: string, redirectsLeft: number): Promise<SafeFetchResult> {
    return new Promise((resolve, reject) => {
      let parsed: URL;
      try {
        parsed = new URL(target);
      } catch {
        return reject(new UnsafeUrlError('Invalid URL'));
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return reject(new UnsafeUrlError('Only http and https URLs are allowed'));
      }
      // A literal address is never looked up, so check it here.
      const host = parsed.hostname.replace(/^\[|\]$/g, '');
      if (isIP(host) && isBlocked(host)) {
        return reject(new UnsafeUrlError('URL points to a private address'));
      }

      const client = parsed.protocol === 'https:' ? https : http;
      // No agent: a pooled socket would be reused without the address check.
      const request = client.get(parsed, { agent: false, lookup, signal }, (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) return reject(new UnsafeUrlError('Too many redirects'));
          let next: string;
          try {
            next = new URL(res.headers.location, parsed).href;
          } catch {
            return reject(new UnsafeUrlError('Invalid redirect'));
          }
          return resolve(get(next, redirectsLeft - 1));
        }
        if (status < 200 || status >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${status}`));
        }

        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            request.destroy();
            return reject(new UnsafeUrlError('File is too large'));
          }
          chunks.push(chunk);
        });
        res.on('error', reject);
        res.on('end', () =>
          resolve({
            contentType: res.headers['content-type'] ?? 'application/octet-stream',
            buffer: Buffer.concat(chunks),
          }),
        );
      });
      request.on('error', reject);
    });
  }

  return get(url, maxRedirects);
}
