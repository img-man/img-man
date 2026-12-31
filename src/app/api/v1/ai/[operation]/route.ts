// SPDX-License-Identifier: Apache-2.0
/**
 * Public API AI routes — proxy to internal AI endpoints.
 *
 * POST /api/v1/ai/auto-tag — Trigger auto-tagging
 * POST /api/v1/ai/bg-remove — Remove background
 * POST /api/v1/ai/expand — AI outpainting
 * POST /api/v1/ai/upscale — AI upscale
 * POST /api/v1/ai/generate — Text-to-image generation
 * POST /api/v1/ai/beautify — AI photo enhancement
 * POST /api/v1/ai/remove-object — AI object removal / inpainting
 * POST /api/v1/ai/retouch — AI portrait retouching
 *
 * Auth: API Key (ai)
 */

import { apiError, refuseScopedKey } from '@/lib/v1-helpers';
import { connectToDatabase } from '@/lib/db';
import { Organization } from '@/models';
import { runAsActor } from '@/lib/request-actor';
import type { Role } from '@/lib/permissions';
import { POST as autoTag } from '@/app/api/ai/auto-tag/route';
import { POST as bgRemove } from '@/app/api/ai/bg-remove/route';
import { POST as expand } from '@/app/api/ai/expand/route';
import { POST as upscale } from '@/app/api/ai/upscale/route';
import { POST as generate } from '@/app/api/ai/generate/route';
import { POST as beautify } from '@/app/api/ai/beautify/route';
import { POST as removeObject } from '@/app/api/ai/remove-object/route';
import { POST as retouch } from '@/app/api/ai/retouch/route';
import { NextRequest, NextResponse } from 'next/server';
import { authenticateApiRequest, isErrorResponse, addCorsHeaders } from '@/lib/api-auth';

const HANDLERS: Record<string, (req: NextRequest) => Promise<Response>> = {
 'auto-tag': autoTag,
 'bg-remove': bgRemove,
 expand,
 upscale,
 generate,
 beautify,
 'remove-object': removeObject,
 retouch,
};

export async function OPTIONS(req: NextRequest) {
 const res = new NextResponse(null, { status: 204 });
 return addCorsHeaders(res, req.headers.get('origin'), []);
}

/**
 * POST /api/v1/ai/[operation]
 * Supported: auto-tag, bg-remove, expand, upscale, generate, beautify, remove-object, retouch
 */
export async function POST(
 req: NextRequest,
 ctx: { params: Promise<{ operation: string }> },
) {
 const { operation } = await ctx.params;

 const auth = await authenticateApiRequest(req, 'ai');
 if (isErrorResponse(auth)) return auth;
 const scoped = refuseScopedKey(req, auth);
 if (scoped) return scoped;

 const handler = HANDLERS[operation];
 if (!handler) {
   return NextResponse.json(
     { error: `Unknown AI operation: ${operation}`, code: 'VALIDATION_ERROR' },
     { status: 400 },
   );
 }

 await connectToDatabase();
 const userId =
   auth.userId ??
   (await Organization.findById(auth.orgId).select('ownerId').lean())?.ownerId?.toString();
 if (!userId) {
   return apiError(req, auth, 400, 'Unable to resolve the user', 'MISSING_OWNER');
 }

 // Run the dashboard handler as this key, never as a browser cookie's user.
 const inner = new NextRequest(new URL(`/api/ai/${operation}`, req.nextUrl.origin), {
   method: 'POST',
   headers: { 'Content-Type': 'application/json' },
   body: await req.text(),
 });
 let internalRes: Response;
 try {
   internalRes = await runAsActor(
     { orgId: auth.orgId, userId, role: (auth.userRole as Role | undefined) ?? 'editor' },
     () => handler(inner),
   );
 } catch (err) {
   const { status, message, error } = err as { status?: number; message?: string; error?: string };
   if (!status) throw err;
   return apiError(req, auth, status, error ?? message ?? 'AI operation failed');
 }

 const data = await internalRes.json();
 const res = NextResponse.json(data, { status: internalRes.status });
 return addCorsHeaders(res, req.headers.get('origin'), auth.allowedDomains);
}
