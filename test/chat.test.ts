import { describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../src/api/client';
import { ChatController } from '../src/chat/controller';
import { backoffDelay, RealtimeConnection, type SocketLike, type SocketOptions } from '../src/chat/realtime';
import { MessageStore } from '../src/chat/store';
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
    const s = new MessageStore();
    s.applyPage({ items: [msg('m3'), msg('m4')], hasMore: true, nextBefore: 'm3' }, false);
    expect(s.upsert(msg('m5'))).toBe(true);
    expect(s.upsert(msg('m4', { body: 'edited' }))).toBe(false);
    s.applyPage({ items: [msg('m1'), msg('m2'), msg('m3')], hasMore: false, nextBefore: null }, true);
    expect(s.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3', 'm4', 'm5']);
    expect(s.messages.find((m) => m.id === 'm4')!.body).toBe('edited');
    expect(s.hasMore).toBe(false);
  });

  it('replaces a pending message when the socket echo arrives before the REST response', () => {
    const s = new MessageStore();
    s.applyPage({ items: [msg('m1')], hasMore: false, nextBefore: null }, false);
    const pending = s.addPending('merhaba');
    expect(s.messages.map((m) => m.id)).toEqual(['m1', pending.id]);
    s.upsert(msg('m2', { sender: 'end_user', body: 'merhaba', senderName: null }));
    expect(s.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
    s.confirm(pending.id, msg('m2', { sender: 'end_user', body: 'merhaba', senderName: null }));
    expect(s.messages.map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  it('confirms a pending message when the REST response arrives first and ignores the later echo', () => {
    const s = new MessageStore();
    const pending = s.addPending('selam');
    s.confirm(pending.id, msg('m9', { sender: 'end_user', body: 'selam' }));
    s.upsert(msg('m9', { sender: 'end_user', body: 'selam' }));
    expect(s.messages.map((m) => m.id)).toEqual(['m9']);
  });

  it('marks own messages read up to readAt and keeps readAt on re-merge', () => {
    const s = new MessageStore();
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
  let reads = 0;
  const host: ChatHost = {
    api,
    auth,
    key: 'pk_test',
    win: window as Window & typeof globalThis,
    t: (k) => k,
    locale: () => 'tr',
    isOnline: () => true,
    context: () => ({ sdk: { name: 'feeddesk-js', version: '0.1.0' } }),
    logs: () => ({ console: [{ timestamp: '2026-12-24T10:00:00.000Z', level: 'error', message: 'boom' }], network: [], breadcrumbs: [] }),
    onUnread: (n) => unread.push(n),
    onRead: () => void reads++,
    canOpenSection: () => true,
    openSection: () => undefined,
  };
  const sockets: FakeSocket[] = [];
  const controller = new ChatController(host, (url, options) => {
    const s = new FakeSocket(url, options);
    sockets.push(s);
    return s;
  });
  return { controller, net, auth, unread, reads: () => reads, sockets };
}

const restHandler: Handler = (req) => {
  if (req.url.includes('/sdk/v1/chat/messages') && req.method === 'GET')
    return { status: 200, body: { items: [msg('m1')], hasMore: false, nextBefore: null, unread: 1 } };
  if (req.url.endsWith('/sdk/v1/chat/messages') && req.method === 'POST')
    return { status: 201, body: msg('m7', { sender: 'end_user', body: (req.body as { body: string }).body }) };
  if (req.url.endsWith('/sdk/v1/chat/read')) return { status: 200, body: { ok: true } };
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
    expect(auth).toEqual({ key: 'pk_test', token: 'tok1', features: ['ai-sender'] });
    controller.destroy();
  });

  it('loads the single thread, sends with context, dedupes the echo and counts unread team messages', async () => {
    const { controller, sockets, unread, net } = setup(restHandler);
    controller.start();
    await tick();
    expect(net.calls[0]!.url).toBe('https://api.test/sdk/v1/chat/messages?limit=30');
    expect(unread[unread.length - 1]).toBe(1);
    const sending = controller.send('yardım', []);
    sockets[0]!.fire('message', { conversationId: 'c1', message: msg('m7', { sender: 'end_user', body: 'yardım' }) });
    await sending;
    const post = net.calls.find((c) => c.method === 'POST')!;
    expect(post.url).toBe('https://api.test/sdk/v1/chat/messages');
    expect(post.body).toEqual({
      body: 'yardım',
      context: { sdk: { name: 'feeddesk-js', version: '0.1.0' } },
      logs: { console: [{ timestamp: '2026-12-24T10:00:00.000Z', level: 'error', message: 'boom' }], network: [], breadcrumbs: [] },
    });
    expect(controller.thread.messages.map((m) => m.id)).toEqual(['m1', 'm7']);
    sockets[0]!.fire('message', { conversationId: 'c2', message: msg('m8', { conversationId: 'c2' }) });
    sockets[0]!.fire('message', { conversationId: 'c2', message: msg('m8', { conversationId: 'c2' }) });
    expect(controller.thread.messages.map((m) => m.id)).toEqual(['m1', 'm7', 'm8']);
    expect(controller.unread()).toBe(2);
    expect(controller.isClosed()).toBe(false);
    sockets[0]!.fire('conversation', { id: 'c2', status: 'closed', unread: 3 });
    expect(controller.isClosed()).toBe(true);
    expect(unread[unread.length - 1]).toBe(3);
    controller.destroy();
  });

  it('loads older messages with before', async () => {
    const { controller, net } = setup((req) => {
      if (req.url.includes('before=m3')) return { status: 200, body: { items: [msg('m1'), msg('m2')], hasMore: false, nextBefore: null, unread: 0 } };
      if (req.url.includes('/chat/messages')) return { status: 200, body: { items: [msg('m3', { conversationId: 'c2' })], hasMore: true, nextBefore: 'm3', unread: 0 } };
      return { status: 404, body: {} };
    });
    await controller.loadLatest();
    expect(await controller.loadOlder()).toBe(true);
    expect(net.calls[1]!.url).toBe('https://api.test/sdk/v1/chat/messages?before=m3&limit=30');
    expect(controller.thread.messages.map((m) => m.id)).toEqual(['m1', 'm2', 'm3']);
    expect(await controller.loadOlder()).toBe(false);
  });

  it('marks the thread read, applies read receipts and forwards typing', async () => {
    const { controller, sockets, net, reads } = setup(restHandler);
    const events: string[] = [];
    controller.on((e) => events.push(e.type === 'typing' ? `typing:${e.name}` : e.type));
    controller.start();
    await tick();
    controller.setActive(true);
    await tick(350);
    expect(net.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/sdk/v1/chat/read'))).toHaveLength(1);
    expect(reads()).toBeGreaterThan(0);
    expect(controller.unread()).toBe(0);
    controller.thread.upsert(msg('m2', { sender: 'end_user' }));
    controller.thread.upsert(msg('m3', { sender: 'end_user', conversationId: 'c0' }));
    sockets[0]!.fire('read', { conversationId: 'c1', readAt: '2026-11-25T10:00:05Z' });
    expect(controller.thread.messages.find((m) => m.id === 'm2')!.readAt).toBe('2026-11-25T10:00:05Z');
    expect(controller.thread.messages.find((m) => m.id === 'm3')!.readAt).toBeNull();
    sockets[0]!.fire('typing', { conversationId: 'c1', name: 'Ayşe' });
    expect(events).toContain('typing:Ayşe');
    sockets[0]!.open();
    controller.typing();
    controller.typing();
    expect(sockets[0]!.emitted).toEqual([['typing', {}]]);
    controller.destroy();
  });

  it('reloads the thread after a reconnect', async () => {
    const { controller, sockets, net } = setup(restHandler);
    controller.start();
    await tick();
    const s = sockets[0]!;
    s.open();
    const before = net.calls.length;
    s.fire('disconnect');
    s.open();
    await tick();
    const after = net.calls.slice(before).map((c) => `${c.method} ${c.url.replace('https://api.test', '')}`);
    expect(after).toContain('GET /sdk/v1/chat/messages?limit=30');
    controller.destroy();
  });
});

describe('AI assistant', () => {
  const aiHandler =
    (status: unknown, handoff = 200): Handler =>
    (req) => {
      if (req.url.endsWith('/sdk/v1/chat/status')) return { status: 200, body: status };
      if (req.url.endsWith('/sdk/v1/chat/handoff')) return handoff === 200 ? { status: 200, body: { ok: true, handedOff: true } } : { status: handoff, body: { code: 'UNKNOWN' } };
      return restHandler(req);
    };

  it('declares the ai-sender feature on every REST request', async () => {
    const { controller, net } = setup(aiHandler({ enabled: true, online: false, businessHours: null }));
    await controller.loadLatest();
    await controller.loadStatus(true);
    expect(net.calls.length).toBeGreaterThan(1);
    for (const call of net.calls) expect(call.headers['X-FeedDesk-Features']).toBe('ai-sender');
  });

  it('parses status.ai and tolerates older servers', async () => {
    const withAi = setup(aiHandler({ enabled: true, online: true, businessHours: null, ai: { enabled: true, personaName: 'Asistan' } }));
    expect((await withAi.controller.loadStatus(true))!.ai).toEqual({ enabled: true, personaName: 'Asistan' });
    const blankName = setup(aiHandler({ enabled: true, online: true, businessHours: null, ai: { enabled: false, personaName: '' } }));
    expect((await blankName.controller.loadStatus(true))!.ai).toEqual({ enabled: false, personaName: null });
    const legacy = setup(aiHandler({ enabled: true, online: true, businessHours: null }));
    expect((await legacy.controller.loadStatus(true))!.ai).toBeNull();
  });

  it('keeps status.ai when the socket ready event updates presence', async () => {
    const { controller, sockets } = setup(aiHandler({ enabled: true, online: false, businessHours: null, ai: { enabled: true, personaName: null } }));
    await controller.loadStatus(true);
    controller.start();
    sockets[0]!.fire('ready', { teamOnline: true });
    expect(controller.status).toMatchObject({ online: true, ai: { enabled: true, personaName: null } });
    controller.destroy();
  });

  it('treats ai messages like team messages for unread counts and forwards ai typing', async () => {
    const { controller, sockets } = setup(restHandler);
    const events: unknown[] = [];
    controller.on((e) => e.type === 'typing' && events.push(e));
    controller.start();
    await tick();
    const before = controller.unread();
    sockets[0]!.fire('message', { conversationId: 'c1', message: msg('m5', { sender: 'ai', senderName: 'Asistan' }) });
    expect(controller.thread.messages.find((m) => m.id === 'm5')!.sender).toBe('ai');
    expect(controller.unread()).toBe(before + 1);
    expect(controller.thread.lastTeamMessage()!.id).toBe('m5');
    sockets[0]!.fire('typing', { conversationId: 'c1', name: 'Asistan', from: 'ai' });
    sockets[0]!.fire('typing', { conversationId: 'c1', name: 'Ayşe' });
    expect(events).toContainEqual({ type: 'typing', name: 'Asistan', from: 'ai' });
    expect(events).toContainEqual({ type: 'typing', name: 'Ayşe' });
    controller.destroy();
  });

  it('offers a handoff only after an ai message and posts it once', async () => {
    const { controller, net } = setup(aiHandler({ enabled: true, online: true, businessHours: null, ai: { enabled: true, personaName: 'Asistan' } }));
    await controller.loadLatest();
    await controller.loadStatus(true);
    expect(controller.canHandoff()).toBe(false);
    controller.thread.upsert(msg('m5', { sender: 'ai' }));
    expect(controller.canHandoff()).toBe(true);
    expect(await controller.handoff()).toBe(true);
    expect(net.calls.filter((c) => c.method === 'POST' && c.url.endsWith('/sdk/v1/chat/handoff'))).toHaveLength(1);
    expect(controller.canHandoff()).toBe(false);
  });

  it('hides the handoff after an ai_handoff system message and keeps it on failure', async () => {
    const { controller, sockets } = setup(aiHandler({ enabled: true, online: true, businessHours: null, ai: { enabled: true, personaName: null } }, 500));
    await controller.loadStatus(true);
    controller.start();
    await tick();
    sockets[0]!.fire('message', { conversationId: 'c1', message: msg('m5', { sender: 'ai' }) });
    expect(controller.canHandoff()).toBe(true);
    await expect(controller.handoff()).rejects.toBeTruthy();
    expect(controller.canHandoff()).toBe(true);
    sockets[0]!.fire('message', { conversationId: 'c1', message: msg('m6', { sender: 'system', kind: 'system', body: null, payload: { event: 'ai_handoff' } }) });
    expect(controller.canHandoff()).toBe(false);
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
