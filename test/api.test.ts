import { describe, expect, it } from 'vitest';
import { ApiClient } from '../src/api/client';
import { FeedDeskApiError } from '../src/api/errors';
import { ANON_KEY, Identity, sessionKey } from '../src/identity/identity';
import { future, memoryStore, mockFetch } from './helpers';

const env = { locale: () => 'tr-TR', timezone: () => 'Europe/Istanbul', appVersion: '1.2.0' };

function setup(handler: Parameters<typeof mockFetch>[0]) {
  const { fn, calls } = mockFetch(handler);
  const store = memoryStore();
  const api = new ApiClient({ baseUrl: 'https://api.test/', key: 'pk_test', fetch: fn, language: () => 'de' });
  const identity = new Identity(api, store, 'pk_test', env);
  api.setAuth(identity);
  return { api, identity, store, calls };
}

describe('ApiClient + Identity', () => {
  it('identifies lazily, sends key/language headers and bearer token', async () => {
    let n = 0;
    const { api, calls, store } = setup((req) => {
      if (req.url.endsWith('/identify')) return { status: 200, body: { endUserId: 'eu1', token: `tok${++n}`, expiresAt: future(), config: { privacy: { piiMasking: true } } } };
      return { status: 201, body: { id: 'f1', number: 7 } };
    });
    expect(calls).toHaveLength(0);
    await expect(api.request('POST', '/sdk/v1/feedback', { a: 1 })).resolves.toEqual({ id: 'f1', number: 7 });
    expect(calls.map((c) => c.url)).toEqual(['https://api.test/sdk/v1/identify', 'https://api.test/sdk/v1/feedback']);
    expect(calls[0]!.headers['X-FeedDesk-Key']).toBe('pk_test');
    expect(calls[0]!.headers['Accept-Language']).toBe('de');
    expect(calls[0]!.headers.Authorization).toBeUndefined();
    expect(calls[0]!.body).toMatchObject({ anonymousId: store.get(ANON_KEY), platform: 'web', locale: 'tr-TR', timezone: 'Europe/Istanbul', appVersion: '1.2.0' });
    expect(calls[1]!.headers.Authorization).toBe('Bearer tok1');
    expect(store.get(sessionKey('pk_test'))).toMatchObject({ token: 'tok1', config: { privacy: { piiMasking: true } } });
  });

  it('re-identifies once on 401 SDK_SESSION_EXPIRED and retries', async () => {
    let tokens = 0;
    let feedbackCalls = 0;
    const { api, calls } = setup((req) => {
      if (req.url.endsWith('/identify')) return { status: 200, body: { endUserId: 'eu1', token: `tok${++tokens}`, expiresAt: future() } };
      feedbackCalls++;
      if (req.headers.Authorization === 'Bearer tok1') return { status: 401, body: { statusCode: 401, code: 'SDK_SESSION_EXPIRED', message: 'expired' } };
      return { status: 201, body: { id: 'f2', number: 8 } };
    });
    await expect(api.request('POST', '/sdk/v1/feedback', {})).resolves.toEqual({ id: 'f2', number: 8 });
    expect(tokens).toBe(2);
    expect(feedbackCalls).toBe(2);
    expect(calls[calls.length - 1]!.headers.Authorization).toBe('Bearer tok2');
  });

  it('does not loop when the retry also fails', async () => {
    const { api } = setup((req) =>
      req.url.endsWith('/identify')
        ? { status: 200, body: { endUserId: 'e', token: 't', expiresAt: future() } }
        : { status: 401, body: { code: 'SDK_SESSION_EXPIRED', message: 'x' } },
    );
    await expect(api.request('POST', '/sdk/v1/feedback', {})).rejects.toMatchObject({ status: 401 });
  });

  it('does not retry INVALID_KEY and maps 402', async () => {
    const { api } = setup((req) =>
      req.url.endsWith('/identify') ? { status: 401, body: { code: 'INVALID_KEY', message: 'bad key' } } : { status: 500 },
    );
    const err = await api.request('POST', '/sdk/v1/feedback', {}).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(FeedDeskApiError);
    expect((err as FeedDeskApiError).code).toBe('INVALID_KEY');

    const { api: api2 } = setup((req) =>
      req.url.endsWith('/identify')
        ? { status: 200, body: { endUserId: 'e', token: 't', expiresAt: future() } }
        : { status: 402, body: { statusCode: 402, code: 'PLAN_LIMIT_REACHED', message: 'limit' } },
    );
    const err2 = (await api2.request('POST', '/sdk/v1/feedback', {}).catch((e: unknown) => e)) as FeedDeskApiError;
    expect(err2.isUnavailable).toBe(true);
  });

  it('reports network failures as status 0', async () => {
    const api = new ApiClient({ baseUrl: 'https://api.test', key: 'k', fetch: (async () => { throw new TypeError('offline'); }) as unknown as typeof fetch, language: () => 'tr' });
    await expect(api.request('GET', '/x', undefined, false)).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('reuses a cached session and re-identifies when the user changes', async () => {
    const { identity, calls } = setup(() => ({ status: 200, body: { endUserId: 'e', token: 't', expiresAt: future() } }));
    identity.setUser('u1', { email: 'a@b.co', name: 'Ali', plan: 'pro', password: 'x', revenueCatAppUserId: 'rc1', adaptyProfileId: 'ad1' });
    await identity.ensure();
    await identity.ensure();
    expect(calls).toHaveLength(1);
    expect(calls[0]!.body).toMatchObject({ userId: 'u1', email: 'a@b.co', name: 'Ali', revenueCatAppUserId: 'rc1', adaptyProfileId: 'ad1', traits: { plan: 'pro', password: '[redacted]' } });
    expect((calls[0]!.body as { traits: Record<string, unknown> }).traits.adaptyProfileId).toBeUndefined();
    identity.setUser('u2');
    await identity.ensure();
    expect(calls).toHaveLength(2);
    identity.setMarketingOptIn(true);
    await identity.ensure();
    expect(calls[2]!.body).toMatchObject({ marketingOptIn: true });
  });

  it('dedupes concurrent identify calls and reset rotates anonymousId', async () => {
    const { identity, calls, store } = setup(() => ({ status: 200, body: { endUserId: 'e', token: 't', expiresAt: future() } }));
    await Promise.all([identity.token(), identity.token(), identity.token()]);
    expect(calls).toHaveLength(1);
    const before = store.get(ANON_KEY);
    identity.reset();
    expect(store.get(ANON_KEY)).not.toBe(before);
    expect(store.get(sessionKey('pk_test'))).toBeNull();
  });
});
