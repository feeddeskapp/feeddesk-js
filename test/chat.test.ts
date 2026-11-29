import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../src/api/client';
import { ChatController } from '../src/chat/controller';
import { backoffDelay, RealtimeConnection, type SocketLike, type SocketOptions } from '../src/chat/realtime';
import { MessageStore } from '../src/chat/store';
import { OfferTracker } from '../src/retention/offer-tracker';
import type { ChatHost } from '../src/chat/types';
import type { ChatMessage } from '../src/types';
import { mockFetch, type Handler } from './helpers';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

const msg = (id: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  conversationId: 'c1',
  sender: 'team',
  kind: 'text',
  body: id,
  payload: null,
  createdAt: `2026-11-25T10:00:${id.replace(/\D/g, '').padStart(2, '0')}Z`,
  readAt: null,
  senderName: 'Ayşe',
  attachments: [],
  ...extra,
});

class FakeSocket implements SocketLike {
  connected = false;
  active = false;
  connects = 0;
  emitted: unknown[][] = [];
  private handlers: Record<string, Array<(...a: any[]) => void>> = {};
  constructor(readonly url: string, readonly options: SocketOptions) {}
  on(event: string, fn: (...a: any[]) => void) {
    (this.handlers[event] ??= []).push(fn);
  }
  emit(event: string, ...args: unknown[]) {
    this.emitted.push([event, ...args]);
  }
  connect() {
    this.connects++;
    this.active = true;
  }
  disconnect() {
    this.connected = false;
    this.active = false;
  }
  fire(event: string, ...args: unknown[]) {
    this.handlers[event]?.forEach((fn) => fn(...args));
  }
  open() {
    this.connected = true;
    this.active = true;
    this.fire('connect');
  }
}

describe('MessageStore merge and dedupe', () => {
  it('merges REST pages and socket messages by id in chronological order', () => {
    const s = new MessageStore('c1');
    s.applyPage({ items: [msg('m3'), msg('m4')], hasMore: true, nextBefore: 'm3' }, false);
    expect(s.upsert(msg('m5'))).toBe(true);
    expect(s.upsert(msg('m4', { body: 'edited' }))).toBe(false);
    s.applyPage({ items: [msg('m1'), msg('m2'), msg('m3')], hasMore: false, nextBefore: null }, true);
    expect(s.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']);
    expect(s.messages.find((m) => m.id === 'm4')!.body).toBe('edited');
    expect(s.hasMore).toBe(false);
  });

  it('replaces a pending message when the socket echo arrives before the REST response', () => {
    const s = new MessageStore('c1');
    s.applyPage({ items: [msg('m1')], hasMore: false, nextBefore: null }, false);
    const pending = s.addPending('merhaba');
    expect(s.messages.map((m) => m.id)).toEqual(['m1', pending.id]);
    s.upsert(msg('m2', { sender: 'end_user', body: 'merhaba', senderName: null }));
    expect(s.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
    s.confirm(pending.id, msg('m2', { sender: 'end_user', body: 'merhaba', senderName: null }));
    expect(s.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  it('confirms a pending message when the REST response arrives first and ignores the later echo', () => {
    const s = new MessageStore('c1');
    const pending = s.addPending('selam');
    s.confirm(pending.id, msg('m9', { sender: 'end_user', body: 'selam' }));
    s.upsert(msg('m9', { sender: 'end_user', body: 'selam' }));
    expect(s.messages.map((m) => m.id)).toEqual(['m9']);
  });

  it('marks own messages read up to readAt and keeps readAt on re-merge', () => {
    const s = new MessageStore('c1');
    s.applyPage(
      {
        items: [msg('m1', { sender: 'end_user' }), msg('m2'), msg('m3', { sender: 'end_user' })],
        hasMore: false,
        nextBefore: null,
      },
      false,
    );
    expect(s.markReadUpTo('2026-11-25T10:00:02Z')).toBe(true);
    expect(s.messages.map((m) => Boolean(m.readAt))).toEqual([true, false, false]);
    s.upsert(msg('m1', { sender: 'end_user', readAt: null }));
    expect(s.messages[0]!.readAt).toBe('2026-11-25T10:00:02Z');
  });
});

function setup(handler: Handler) {
  const net = mockFetch(handler);
  const api = new ApiClient({ baseUrl: 'https://api.test', key: 'pk_test', fetch: net.fn, language: () => 'tr' });
  const auth = { token: vi.fn(async () => 'tok1'), refresh: vi.fn(async () => 'tok2') };
  api.setAuth(auth);
  const unread: number[] = [];
  const reads: string[] = [];
  const host: ChatHost = {
    api,
    auth,
    key: 'pk_test',
    win: window as Window & typeof globalThis,
    t: (k) => k,
    locale: () => 'tr',
    isOnline: () => true,
    context: () => ({ sdk: { name: 'feeddesk-js', version: '0.1.0' } }),
    onUnread: (n) => unread.push(n),
    onRead: (id) => reads.push(id),
    offers: new OfferTracker({ offerEvent: async () => undefined }, () => undefined),
    canOpenSection: () => true,
    openSection: () => undefined,
  };
  const sockets: FakeSocket[] = [];
  const controller = new ChatController(host, (url, options) => {
    const s = new FakeSocket(url, options);
    sockets.push(s);
    return s;
  });
  return { controller, net, auth, unread, reads, sockets };
}

const restHandler: Handler = (req) => {
  if (req.url.endsWith('/sdk/v1/conversations') && req.method === 'GET')
    return { status: 200, body: { items: [{ id: 'c1', status: 'open', subject: null, unread: 1, lastMessageAt: '2026-11-25T10:00:01Z' }] } };
  if (req.url.includes('/conversations/c1/messages') && req.method === 'GET')
    return { status: 200, body: { items: [msg('m1')], hasMore: false, nextBefore: null } };
  if (req.url.endsWith('/conversations/c1/messages') && req.method === 'POST')
    return { status: 201, body: msg('m7', { sender: 'end_user', body: (req.body as { body: string }).body }) };
  if (req.url.endsWith('/conversations/c1/read')) return { status: 200, body: { ok: true } };
  return { status: 404, body: {} };
};

describe('ChatController', () => {
  it('connects to the /sdk namespace with key + token auth over websocket', async () => {
    const { controller, sockets } = setup(restHandler);
    controller.start();
    expect(sockets).toHaveLength(1);
    const s = sockets[0]!;
    expect(s.url).toBe('https://api.test/sdk');
    expect(s.options.transports).toEqual(['websocket']);
    expect(s.options.reconnection).toBe(true);
    const auth = await new Promise((r) => s.options.auth(r));
    expect(auth).toEqual({ key: 'pk_test', token: 'tok1' });
    controller.destroy();
  });

  it('dedupes a REST send and its socket echo, and counts unread for team messages', async () => {
    const { controller, sockets, unread } = setup(restHandler);
    controller.start();
    await tick();
    expect(unread[unread.length - 1]).toBe(1);
    await controller.loadLatest('c1');
    const sending = controller.send('c1', 'yardım', []);
    sockets[0]!.fire('message', { conversationId: 'c1', message: msg('m7', { sender: 'end_user', body: 'yardım' }) });
    await sending;
    expect(controller.thread('c1').messages.map((m) => m.id)).toEqual(['m1', 'm7']);
    sockets[0]!.fire('message', { conversationId: 'c1', message: msg('m8') });
    sockets[0]!.fire('message', { conversationId: 'c1', message: msg('m8') });
    expect(controller.thread('c1').messages.map((m) => m.id)).toEqual(['m1', 'm7', 'm8']);
    expect(controller.unread()).toBe(2);
    sockets[0]!.fire('conversation', { id: 'c1', status: 'closed', unread: 3 });
    expect(controller.conversations.get('c1')).toMatchObject({ status: 'closed', unread: 3 });
    expect(unread[unread.length - 1]).toBe(3);
    controller.destroy();
  });

  it('marks the active thread read, applies read receipts and forwards typing', async () => {
    const { controller, sockets, net, reads } = setup(restHandler);
    const events: string[] = [];
    controller.on((e) => events.push(e.type === 'typing' ? `typing:${e.name}` : e.type));
    controller.start();
    await tick();
    await controller.loadLatest('c1');
    controller.setActive('c1');
    await tick(350);
    expect(net.calls.filter((c) => c.url.endsWith('/read'))).toHaveLength(1);
    expect(reads).toContain('c1');
    expect(controller.unread()).toBe(0);
    controller.thread('c1').upsert(msg('m2', { sender: 'end_user' }));
    sockets[0]!.fire('read', { conversationId: 'c1', readAt: '2026-11-25T10:00:05Z' });
    expect(controller.thread('c1').messages.find((m) => m.id === 'm2')!.readAt).toBe('2026-11-25T10:00:05Z');
    sockets[0]!.fire('typing', { conversationId: 'c1', name: 'Ayşe' });
    expect(events).toContain('typing:Ayşe');
    sockets[0]!.open();
    controller.typing('c1');
    controller.typing('c1');
    expect(sockets[0]!.emitted).toEqual([['typing', { conversationId: 'c1' }]]);
    controller.destroy();
  });

  it('resyncs conversations and open threads after a reconnect', async () => {
    const { controller, sockets, net } = setup(restHandler);
    controller.start();
    await controller.loadLatest('c1');
    const s = sockets[0]!;
    s.open();
    const before = net.calls.length;
    s.fire('disconnect');
    s.open();
    await tick();
    const after = net.calls.slice(before).map((c) => `${c.method} ${c.url.replace('https://api.test', '')}`);
    expect(after).toContain('GET /sdk/v1/conversations');
    expect(after.some((u) => u.startsWith('GET /sdk/v1/conversations/c1/messages'))).toBe(true);
    controller.destroy();
  });
});

describe('RealtimeConnection', () => {
  const scheduler = () => {
    const queue: Array<{ fn: () => void; ms: number }> = [];
    return {
      queue,
      setTimeout: (fn: () => void, ms: number) => queue.push({ fn, ms }),
      clearTimeout: () => undefined,
      random: () => 0.5,
    };
  };

  it('re-identifies and reconnects on SDK_SESSION_EXPIRED with backoff', async () => {
    const sockets: FakeSocket[] = [];
    const auth = { token: vi.fn(async () => 't'), refresh: vi.fn(async () => 't2') };
    const sched = scheduler();
    const rc = new RealtimeConnection(
      (url, o) => {
        const s = new FakeSocket(url, o);
        sockets.push(s);
        return s;
      },
      'https://api.test/sdk',
      'pk',
      auth,
      { onEvent: () => undefined, onConnect: () => undefined, onDisconnect: () => undefined },
      sched,
    );
    rc.start();
    const s = sockets[0]!;
    expect(s.connects).toBe(1);
    s.fire('connect_error', new Error('SDK_SESSION_EXPIRED'));
    await tick();
    expect(auth.refresh).toHaveBeenCalledTimes(1);
    expect(sched.queue).toHaveLength(1);
    expect(sched.queue[0]!.ms).toBe(1000);
    sched.queue.shift()!.fn();
    expect(s.connects).toBe(2);
    s.fire('connect_error', new Error('SDK_SESSION_EXPIRED'));
    await tick();
    expect(sched.queue[0]!.ms).toBe(2000);
    sched.queue.shift()!.fn();
    s.open();
    s.fire('connect_error', new Error('INVALID_KEY'));
    expect(sched.queue).toHaveLength(0);
    rc.stop();
  });

  it('computes capped, jittered backoff', () => {
    expect(backoffDelay(0, 0.5)).toBe(1000);
    expect(backoffDelay(3, 0.5)).toBe(8000);
    expect(backoffDelay(20, 0.5)).toBe(30000);
    expect(backoffDelay(1, 0)).toBe(1000);
    expect(backoffDelay(1, 1)).toBe(3000);
  });
});
