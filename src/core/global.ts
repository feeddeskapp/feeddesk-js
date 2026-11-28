import type { FeedDeskApi } from './client';
import { SDK_VERSION } from '../version';

const METHODS = ['init', 'identify', 'reset', 'show', 'hide', 'openChat', 'handleDeepLink', 'log', 'track', 'setScreen', 'setMarketingOptIn', 'on', 'mountSupportSection'] as const;
type Method = (typeof METHODS)[number];

export type GlobalFeedDesk = ((method: Method, ...args: unknown[]) => unknown) &
  FeedDeskApi & { readonly version: string; readonly loaded: true; q?: unknown[] };

export function createGlobalApi(client: FeedDeskApi): GlobalFeedDesk {
  const call = (method: string, args: ArrayLike<unknown>): unknown => {
    if (!(METHODS as readonly string[]).includes(method)) {
      console.warn(`[FeedDesk] unknown method "${method}"`);
      return undefined;
    }
    const fn = (client as unknown as Record<string, (...a: unknown[]) => unknown>)[method]!;
    return fn.apply(client, Array.from(args));
  };
  const api = function (method: Method, ...args: unknown[]) {
    return call(method, args);
  } as GlobalFeedDesk;
  for (const m of METHODS) {
    (api as unknown as Record<string, unknown>)[m] = (...args: unknown[]) => call(m, args);
  }
  Object.defineProperty(api, 'version', { value: SDK_VERSION });
  Object.defineProperty(api, 'loaded', { value: true });
  return api;
}

export function drainQueue(api: GlobalFeedDesk, queue: unknown): { hasInit: boolean } {
  const items = Array.isArray(queue) ? queue.slice() : [];
  const calls = items
    .map((entry) => Array.from(entry as ArrayLike<unknown>))
    .filter((args): args is [Method, ...unknown[]] => typeof args[0] === 'string');
  const hasInit = calls.some(([m]) => m === 'init');
  const ordered = [...calls.filter(([m]) => m === 'init' || m === 'on'), ...calls.filter(([m]) => m !== 'init' && m !== 'on')];
  for (const [method, ...args] of ordered) {
    try {
      api(method, ...args);
    } catch (e) {
      console.warn('[FeedDesk]', e);
    }
  }
  return { hasInit };
}
