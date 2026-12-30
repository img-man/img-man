// SPDX-License-Identifier: Apache-2.0
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Role } from '@/lib/permissions';

export interface RequestActor {
  orgId: string;
  userId: string;
  role: Role;
}

/**
 * Lets an API key route reuse a dashboard handler. Only server code can set
 * this, so nothing in a request can claim to be somebody.
 */
const actors = new AsyncLocalStorage<RequestActor>();

export function runAsActor<T>(actor: RequestActor, fn: () => Promise<T>): Promise<T> {
  return actors.run(actor, fn);
}

export function currentActor(): RequestActor | undefined {
  return actors.getStore();
}
