import { vi } from 'vitest';
import type { KeyValueStore } from '../src/core/storage';

export interface Recorded {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

export type Handler = (req: Recorded) => { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;

export function mockFetch(handler: Handler) {
  const calls: Recorded[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = init?.body;
    let body: unknown = raw;
    if (typeof raw === 'string') body = JSON.parse(raw);
    const req: Recorded = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body,
    };
    calls.push(req);
    const res = await handler(req);
    return new Response(res.body === undefined ? '' : JSON.stringify(res.body), { status: res.status });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

export function memoryStore(): KeyValueStore & { data: Map<string, unknown> } {
  const data = new Map<string, unknown>();
  return {
    data,
    get: <T,>(k: string) => (data.has(k) ? (data.get(k) as T) : null),
    set: (k, v) => void data.set(k, JSON.parse(JSON.stringify(v))),
    remove: (k) => void data.delete(k),
  };
}

export const future = () => new Date(Date.now() + 30 * 864e5).toISOString();
