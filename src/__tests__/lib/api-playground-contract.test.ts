// SPDX-License-Identifier: Apache-2.0
// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ENDPOINT_GROUPS, type EndpointDef } from '@/lib/api-playground-data';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf-8');

function routeFile(path: string): string {
  const route = path
    .replace(/^\/api\/v1\/ai\/(?!jobs)[a-z-]+$/, '/api/v1/ai/[operation]')
    .replace(/:(\w+)/g, '[$1]');
  return `src/app${route}/route.ts`;
}

/** The source of one exported method. */
function handler(source: string, method: string): string {
  const start = source.indexOf(`export async function ${method}(`);
  if (start < 0) return '';
  const next = source.indexOf('export async function ', start + 1);
  return source.slice(start, next < 0 ? undefined : next);
}

/** The AI proxy forwards its body, so the fields live in the internal route. */
function bodySource(endpoint: EndpointDef, own: string): string {
  const op = /^\/api\/v1\/ai\/(?!jobs)([a-z-]+)$/.exec(endpoint.path)?.[1];
  if (endpoint.path.endsWith('/replace')) return read('src/lib/asset-replace.ts');
  return op ? read(`src/app/api/ai/${op}/route.ts`) : own;
}

const endpoints = ENDPOINT_GROUPS.flatMap((g) => g.endpoints);

describe('every playground endpoint matches a real v1 handler', () => {
  it.each(endpoints.map((e) => [e.id, e] as const))('%s', (_id, endpoint) => {
    const file = routeFile(endpoint.path);
    expect(existsSync(join(process.cwd(), file)), file).toBe(true);

    const source = read(file);
    const code = handler(source, endpoint.method);
    expect(code, `${endpoint.method} ${file}`).not.toBe('');
    if (code.includes('withV1Asset(')) {
      // The shared wrapper asks for 'write' unless the route passes 'read'.
      expect(/}, 'read'\);/.test(code)).toBe(endpoint.permission === 'read');
    } else {
      expect(code).toContain(`authenticateApiRequest(req, '${endpoint.permission}')`);
    }

    // Query names are read in the handler or listed as allowed parameters.
    for (const param of endpoint.params.filter((p) => p.in === 'query')) {
      expect(source, `query ${param.name}`).toMatch(new RegExp(`'${param.name}'`));
    }
    const body = bodySource(endpoint, code);
    for (const field of Object.keys(endpoint.sampleBody ?? {})) {
      expect(body, `body ${field}`).toMatch(new RegExp(`\\b${field}\\b`));
    }
  });
});
