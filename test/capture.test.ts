import { afterEach, describe, expect, it, vi } from 'vitest';
import { Collector } from '../src/capture/collector';
import { patchConsole } from '../src/capture/console';
import { patchFetch, patchXhr } from '../src/capture/network';
import { RingBuffer } from '../src/capture/ring-buffer';
import { parseUserAgent } from '../src/capture/user-agent';
import { REDACTED } from '../src/capture/mask';
import type { ConsoleEntry, NetworkEntry } from '../src/types';

describe('RingBuffer', () => {
  it('keeps only the last N items in order', () => {
    const b = new RingBuffer<number>(50);
    for (let i = 0; i < 120; i++) b.push(i);
    const arr = b.toArray();
    expect(arr).toHaveLength(50);
    expect(arr[0]).toBe(70);
    expect(arr[49]).toBe(119);
  });

  it('returns copies and clears', () => {
    const b = new RingBuffer<number>(3);
    b.push(1);
    b.toArray().push(9);
    expect(b.size).toBe(1);
    b.clear();
    expect(b.toArray()).toEqual([]);
  });
});

describe('patchConsole', () => {
  it('records entries, calls originals and restores', () => {
    const calls: unknown[][] = [];
    const fake = { log: (...a: unknown[]) => calls.push(a), info() {}, warn() {}, error() {}, debug() {} } as unknown as Console;
    const original = fake.log;
    const buf = new RingBuffer<ConsoleEntry>(50);
    const restore = patchConsole(buf, fake);
    for (let i = 0; i < 60; i++) fake.log('line', i, { a: 1 });
    fake.error(new Error('boom'));
    expect(calls).toHaveLength(60);
    const entries = buf.toArray();
    expect(entries).toHaveLength(50);
    expect(entries[0]!.message).toBe('line 11 {"a":1}');
    expect(entries[49]!.level).toBe('error');
    expect(entries[49]!.message).toContain('boom');
    restore();
    expect(fake.log).toBe(original);
  });

  it('truncates long messages to 2000 chars and survives circular objects', () => {
    const fake = { log() {}, info() {}, warn() {}, error() {}, debug() {} } as unknown as Console;
    const buf = new RingBuffer<ConsoleEntry>(50);
    patchConsole(buf, fake);
    const circ: Record<string, unknown> = {};
    circ.self = circ;
    fake.log('x'.repeat(5000));
    fake.warn(circ);
    expect(buf.toArray()[0]!.message.length).toBe(2000);
    expect(buf.toArray()[1]!.message).toContain('[Circular]');
  });
});

describe('patchFetch', () => {
  afterEach(() => vi.restoreAllMocks());

  it('records metadata, skips own urls, records failures', async () => {
    const win = { fetch: vi.fn() } as unknown as Window & typeof globalThis;
    (win.fetch as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce(new Response('{}', { status: 201 }))
      .mockResolvedValueOnce(new Response('{}', { status: 200 }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const buf = new RingBuffer<NetworkEntry>(50);
    const restore = patchFetch(buf, (u) => u.startsWith('https://api.feeddesk/sdk/'), win);
    await win.fetch('https://shop.io/cart?id=5', { method: 'post', body: 'secret body' });
    await win.fetch('https://api.feeddesk/sdk/v1/feedback');
    await expect(win.fetch(new URL('https://shop.io/down'))).rejects.toThrow('Failed to fetch');
    const entries = buf.toArray();
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({ method: 'POST', url: 'https://shop.io/cart?id=5', status: 201 });
    expect(JSON.stringify(entries)).not.toContain('secret body');
    expect(entries[1]).toMatchObject({ method: 'GET', status: 0, error: 'TypeError: Failed to fetch' });
    restore();
  });
});

describe('patchXhr', () => {
  it('records status and duration from loadend', () => {
    class FakeXhr extends EventTarget {
      status = 0;
      open(_m: string, _u: string) {}
      send() {
        this.status = 404;
        this.dispatchEvent(new Event('loadend'));
      }
    }
    const win = { XMLHttpRequest: FakeXhr } as unknown as Window & typeof globalThis;
    const buf = new RingBuffer<NetworkEntry>(50);
    const restore = patchXhr(buf, () => false, win);
    const x = new win.XMLHttpRequest();
    x.open('get', '/api/items?page=2');
    x.send();
    expect(buf.toArray()[0]).toMatchObject({ method: 'GET', url: '/api/items?page=2', status: 404 });
    restore();
  });
});

describe('Collector.snapshot', () => {
  it('masks console, network and breadcrumbs', () => {
    const c = new Collector();
    c.console.push({ level: 'log', message: 'user ali@x.io logged in', timestamp: 't' });
    c.network.push({ method: 'GET', url: 'https://x.io/search?q=ali@x.io', status: 200, durationMs: 3, timestamp: 't' });
    c.add('event', 'checkout', { card: '4111111111111111', password: 'p' });
    c.add('navigation', 'https://x.io/p?token=1', { from: 'https://x.io/?a=b' });
    c.add('navigation', 'Payment', { screen: 'Payment' });
    c.network.push({ method: 'GET', url: '/rel?session=xyz', status: 200, durationMs: 1, timestamp: 't' });
    const s = c.snapshot(true);
    expect(s.network[1]!.url).toBe(`${location.origin}/rel?session=${REDACTED}`);
    expect(s.console[0]!.message).toBe(`user ${REDACTED} logged in`);
    expect(s.network[0]!.url).toBe(`https://x.io/search?q=${REDACTED}`);
    expect(s.breadcrumbs[0]!.data).toEqual({ card: REDACTED, password: REDACTED });
    expect(s.breadcrumbs[1]!.message).toBe(`https://x.io/p?token=${REDACTED}`);
    expect(s.breadcrumbs[1]!.data!.from).toBe(`https://x.io/?a=${REDACTED}`);
    expect(s.breadcrumbs[2]!.message).toBe('Payment');
  });
});

describe('parseUserAgent', () => {
  it('detects iOS Safari', () => {
    const r = parseUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1');
    expect(r).toMatchObject({ os: 'iOS', osVersion: '18.1', browser: 'Safari', device: 'mobile', deviceModel: 'iPhone' });
  });

  it('detects Android Chrome with model', () => {
    const r = parseUserAgent('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36');
    expect(r).toMatchObject({ os: 'Android', osVersion: '14', browser: 'Chrome', browserVersion: '131.0.0.0', deviceModel: 'Pixel 8', device: 'mobile' });
  });

  it('detects Windows Edge and iPadOS desktop mode', () => {
    expect(parseUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0.1')).toMatchObject({ os: 'Windows', browser: 'Edge' });
    expect(parseUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15', 5)).toMatchObject({ os: 'iPadOS', device: 'tablet' });
  });
});
