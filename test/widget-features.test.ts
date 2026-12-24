import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createChatSession } from '../src/chat/session';
import { retentionModule } from '../src/retention/module';
import { supportModule } from '../src/support/module';
import { BUNDLED_MESSAGES as BUNDLED_TR } from '../src/i18n/bundled';
import type { SocketLike } from '../src/chat/realtime';
import type { ChatModule } from '../src/chat/types';
import { createScriptChunkLoader } from '../src/core/chunk-loader';
import { FeedDeskClient, type Platform } from '../src/core/client';
import { sessionKey } from '../src/identity/identity';
import { future, memoryStore, mockFetch, type Handler, type Recorded } from './helpers';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const flush = async (n = 10) => {
  for (let i = 0; i < n; i++) await tick();
};

const FEATURES = { feedback: true, board: true, changelog: true, chat: true };

const boardItems = [
  { id: 'f1', number: 1, title: 'Karanlık mod', description: 'Gece', status: 'planned', voteCount: 3, createdAt: '2026-11-01T00:00:00Z', commentCount: 1, roadmapItem: null, voted: false, mine: false },
  { id: 'f2', number: 2, title: 'CSV', description: '', status: 'new', voteCount: 1, createdAt: '2026-11-02T00:00:00Z', commentCount: 0, roadmapItem: null, voted: true, mine: true },
];

interface Ctl {
  features?: Record<string, boolean>;
  pending?: unknown;
  answer?: unknown;
  marketing?: boolean;
  voteGate?: Promise<void>;
  identifyGate?: Promise<void>;
  inbox?: unknown[];
  changelog?: unknown[];
  ai?: boolean;
  handoff?: number;
}

function handler(ctl: Ctl): Handler {
  return async (req: Recorded) => {
    const path = req.url.replace('https://api.test', '').split('?')[0]!;
    if (path === '/sdk/v1/identify') await ctl.identifyGate;
    if (path === '/sdk/v1/identify') return { status: 200, body: { endUserId: 'eu', token: 'tok', expiresAt: future(), config: { features: ctl.features ?? FEATURES } } };
    if (path === '/sdk/v1/config') return { status: 200, body: { features: ctl.features ?? FEATURES } };
    if (path === '/sdk/v1/feedback' && req.method === 'POST') return { status: 201, body: { id: 'n1', number: 9 } };
    if (path === '/sdk/v1/feedback') return { status: 200, body: { items: [{ id: 'fb1', number: 7, type: 'bug', status: 'in_review', title: 'Kaydet çalışmıyor', preview: 'Kaydet', createdAt: '2026-11-20T00:00:00Z', replyCount: 1 }] } };
    if (path === '/sdk/v1/feedback/fb1')
      return { status: 200, body: { id: 'fb1', number: 7, type: 'bug', status: 'in_review', title: 'Kaydet çalışmıyor', message: 'Kaydet düğmesi tepki vermiyor', createdAt: '2026-11-20T00:00:00Z', roadmapItem: null, comments: [{ id: 'k2', body: 'Düzelttik, güncelleyin.', createdAt: '2026-11-21T00:00:00Z', fromTeam: true, authorName: 'Ayşe' }] } };
    if (path === '/sdk/v1/board') return { status: 200, body: { items: boardItems, nextCursor: null, total: 2 } };
    if (path === '/sdk/v1/board/f1')
      return { status: 200, body: { ...boardItems[0], message: 'Gece kullanımı için', comments: [{ id: 'k1', body: 'Planladık!', createdAt: '2026-11-03T00:00:00Z', fromTeam: true, authorName: 'Ayşe' }] } };
    if (path === '/sdk/v1/board/f1/vote') {
      await ctl.voteGate;
      return { status: 201, body: { id: 'f1', voteCount: 4, voted: req.method === 'POST' } };
    }
    if (path === '/sdk/v1/roadmap')
      return { status: 200, body: { columns: [{ status: 'planned', items: [] }, { status: 'in_progress', items: [] }, { status: 'released', items: [{ id: 'r1', title: 'Karanlık mod', description: null, status: 'released', releasedAt: '2026-11-20T00:00:00Z', voteCount: 9, feedbackCount: 1 }] }] } };
    if (path === '/sdk/v1/changelog') return { status: 200, body: { items: ctl.changelog ?? [] } };
    if (path === '/sdk/v1/inbox') return { status: 200, body: { items: ctl.inbox ?? [] } };
    if (path === '/sdk/v1/inbox/seen') return { status: 200, body: { updated: 1 } };
    if (path === '/sdk/v1/preferences' && req.method === 'GET') return { status: 200, body: { marketingOptIn: ctl.marketing ?? false, marketingOptInAt: null } };
    if (path === '/sdk/v1/preferences') return { status: 200, body: { marketingOptIn: (req.body as { marketingOptIn: boolean }).marketingOptIn, marketingOptInAt: '2026-11-25T00:00:00Z' } };
    if (path === '/sdk/v1/surveys/pending') return { status: 200, body: { survey: ctl.pending ?? null } };
    if (/^\/sdk\/v1\/surveys\/[^/]+\/open$/.test(path)) return { status: 200, body: { id: 'x', reasons: ['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other'] } };
    if (/^\/sdk\/v1\/surveys\/[^/]+\/answer$/.test(path)) return { status: 200, body: ctl.answer ?? { next: 'thanks', feedbackId: 'f9' } };
    if (path === '/sdk/v1/chat/status')
      return { status: 200, body: { enabled: true, online: true, businessHours: null, ...(ctl.ai ? { ai: { enabled: true, personaName: 'Asistan' } } : {}) } };
    if (path === '/sdk/v1/chat/handoff') return ctl.handoff && ctl.handoff !== 200 ? { status: ctl.handoff, body: { code: 'UNKNOWN' } } : { status: 200, body: { ok: true, handedOff: true } };
    if (path === '/sdk/v1/chat/messages' && req.method === 'POST')
      return { status: 201, body: { id: 'm5', conversationId: 'c1', sender: 'end_user', kind: 'text', body: (req.body as { body: string }).body, payload: null, createdAt: '2026-11-25T10:00:00Z', readAt: null, senderName: null, attachments: [] } };
    if (path.startsWith('/sdk/v1/chat/messages'))
      return {
        status: 200,
        body: {
          items: [
            { id: 'm0', conversationId: 'c0', sender: 'end_user', kind: 'text', body: 'Eski soru', payload: null, createdAt: '2026-10-02T09:00:00Z', readAt: '2026-10-02T09:05:00Z', senderName: null, attachments: [] },
            { id: 'm1', conversationId: 'c1', sender: 'team', kind: 'text', body: 'Merhaba', payload: null, createdAt: '2026-11-24T10:00:00Z', readAt: null, senderName: 'Ayşe', attachments: [] },
            ...(ctl.ai
              ? [
                  { id: 'm2', conversationId: 'c1', sender: 'ai', kind: 'text', body: 'Size nasıl yardımcı olabilirim?', payload: null, createdAt: '2026-11-24T10:01:00Z', readAt: null, senderName: 'Asistan', attachments: [] },
                  { id: 'm3', conversationId: 'c1', sender: 'ai', kind: 'text', body: 'Ayarlar ekranına bakın.', payload: { persona: 'Destek Botu' }, createdAt: '2026-11-24T10:02:00Z', readAt: null, senderName: null, attachments: [] },
                ]
              : []),
          ],
          hasMore: false,
          nextBefore: null,
          unread: 2,
        },
      };
    if (path === '/sdk/v1/chat/read') return { status: 200, body: { ok: true } };
    return { status: 404, body: { code: 'NOT_FOUND' } };
  };
}

let client: FeedDeskClient;
let net: ReturnType<typeof mockFetch>;

const chatModule: ChatModule = { createSession: (host) => createChatSession(host, null) };

function start(ctl: Ctl = {}, opts: { session?: boolean; platform?: Partial<Platform>; init?: Record<string, unknown> } = {}) {
  net = mockFetch(handler(ctl));
  vi.stubGlobal('fetch', net.fn);
  const store = memoryStore();
  if (opts.session !== false) store.set(sessionKey('pk_test'), { token: 'old', expiresAt: future(), endUserId: 'eu', fingerprint: 'stale', config: { features: ctl.features ?? FEATURES } });
  const platform: Platform = {
    availableLocales: ['tr', 'ar'],
    loadLocale: vi.fn(async (code: string) => (code === 'ar' ? { 'tab.board': 'AR-BOARD' } : null)),
    loadScreenshot: vi.fn(async () => Promise.reject(new Error('no'))),
    loadChat: vi.fn(async () => chatModule),
    loadRetention: vi.fn(async () => retentionModule),
    loadSupport: vi.fn(async () => supportModule),
    ...opts.platform,
  };
  client = new FeedDeskClient(platform, store);
  client.init({ key: 'pk_test', apiUrl: 'https://api.test', ...opts.init });
  return { platform, store };
}

const shadow = () => document.querySelector('feeddesk-widget')!.shadowRoot!;
const q = <T extends Element = HTMLElement>(sel: string) => shadow().querySelector<T & HTMLElement>(sel);
const paths = () => net.calls.map((c) => `${c.method} ${c.url.replace('https://api.test', '')}`);
const key = (el: Element, k: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, composed: true }));

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  client?.destroy();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('tabs', () => {
  it('renders feature tabs as an accessible tablist with keyboard navigation', async () => {
    start({}, { init: { inbox: false } });
    client.show();
    await flush();
    const tabs = Array.from(shadow().querySelectorAll<HTMLElement>('[role=tab]'));
    expect(tabs.map((t) => t.textContent)).toEqual(['Geri bildirim', 'İstekler', 'Yol haritası', 'Yenilikler', 'Bize yaz']);
    expect(q('[role=tablist]')!.getAttribute('aria-label')).toBe('Geri bildirim');
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
    expect(tabs.map((t) => t.tabIndex)).toEqual([0, -1, -1, -1, -1]);
    const body = q('.bd')!;
    expect(body.getAttribute('role')).toBe('tabpanel');
    expect(body.getAttribute('aria-labelledby')).toBe(tabs[0]!.id);
    expect(shadow().activeElement).toBe(tabs[0]);
    key(tabs[0]!, 'ArrowRight');
    await flush();
    const selected = () => q('[role=tab][aria-selected=true]')!;
    expect(selected().getAttribute('data-tab')).toBe('board');
    expect(shadow().activeElement).toBe(selected());
    expect(q('h2')!.textContent).toBe('Özellik istekleri');
    key(selected(), 'End');
    expect(selected().getAttribute('data-tab')).toBe('chat');
    key(selected(), 'ArrowRight');
    expect(selected().getAttribute('data-tab')).toBe('feedback');
    key(selected(), 'ArrowLeft');
    expect(selected().getAttribute('data-tab')).toBe('chat');
    key(selected(), 'Home');
    expect(selected().getAttribute('data-tab')).toBe('feedback');
  });

  it('reverses arrow keys in RTL locales', async () => {
    start({}, { init: { inbox: false, language: 'ar' } });
    client.show();
    await flush();
    expect(q('.fd')!.getAttribute('dir')).toBe('rtl');
    const first = q('[role=tab]')!;
    key(first, 'ArrowLeft');
    expect(q('[role=tab][aria-selected=true]')!.getAttribute('data-tab')).toBe('board');
    expect(q('[role=tab][aria-selected=true]')!.textContent).toBe('AR-BOARD');
    key(q('[role=tab][aria-selected=true]')!, 'ArrowRight');
    expect(q('[role=tab][aria-selected=true]')!.getAttribute('data-tab')).toBe('feedback');
  });

  it('hides the tab bar when only feedback is enabled and hides disabled features', async () => {
    start({ features: { feedback: true, board: false, chat: false, changelog: false } }, { session: false, init: { inbox: false } });
    client.show();
    await flush();
    expect(q('[role=tablist]')!.hidden).toBe(true);
    expect(q('.bd')!.getAttribute('role')).toBeNull();
    expect(shadow().querySelectorAll('.card')).toHaveLength(3);
  });

  it('show(tab) opens a tab and shows the back button on child screens only', async () => {
    start({}, { init: { inbox: false } });
    client.show('roadmap');
    await flush();
    expect(q('[role=tab][aria-selected=true]')!.getAttribute('data-tab')).toBe('roadmap');
    expect(q('.rcol.s-released .rcard strong')!.textContent).toBe('Karanlık mod');
    expect(q('.back')!.hidden).toBe(true);
    client.show('bug');
    await flush();
    expect(q('[role=tablist]')!.hidden).toBe(true);
    expect(q('.back')!.hidden).toBe(false);
    q('.back')!.click();
    await flush();
    expect(q('[role=tablist]')!.hidden).toBe(false);
  });
});

describe('tab restriction', () => {
  const tabIds = () => Array.from(shadow().querySelectorAll<HTMLElement>('[role=tab]')).map((t) => t.getAttribute('data-tab'));
  const tabBarHidden = () => q('[role=tablist]')!.hidden;

  it('exclusive show hides the tab bar and titles the single tab', async () => {
    start({}, { init: { inbox: false } });
    client.show('board');
    await flush();
    expect(tabBarHidden()).toBe(false);
    expect(q('h2')!.textContent).toBe('Özellik istekleri');
    client.show('board', { exclusive: true });
    await flush();
    expect(tabBarHidden()).toBe(true);
    expect(q('h2')!.textContent).toBe('İstekler');
    q<HTMLButtonElement>('.itm')!.click();
    await flush();
    expect(q('h2')!.textContent).toBe('Özellik istekleri');
  });

  it('show({ tabs }) keeps the requested order, removes duplicates and selects the first tab', async () => {
    start({}, { init: { inbox: false } });
    client.show({ tabs: ['changelog', 'board', 'changelog'] });
    await flush();
    expect(tabIds()).toEqual(['changelog', 'board']);
    expect(q('[role=tab][aria-selected=true]')!.getAttribute('data-tab')).toBe('changelog');
  });

  it('a new show while open replaces the restriction and closing resets it', async () => {
    start({}, { init: { inbox: false } });
    client.show({ tabs: ['board', 'roadmap'] });
    await flush();
    expect(tabIds()).toEqual(['board', 'roadmap']);
    client.show('changelog', { exclusive: true });
    await flush();
    expect(tabBarHidden()).toBe(true);
    expect(q('h2')!.textContent).toBe('Yenilikler');
    client.show('roadmap');
    await flush();
    expect(tabIds()).toEqual(['feedback', 'board', 'roadmap', 'changelog', 'chat']);
    client.show('board', { exclusive: true });
    await flush();
    client.hide();
    client.show();
    await flush();
    expect(tabIds()).toEqual(['feedback', 'board', 'roadmap', 'changelog', 'chat']);
  });

  it('deep links and openChat are unrestricted presents', async () => {
    start({}, { init: { inbox: false } });
    client.show('roadmap', { exclusive: true });
    await flush();
    expect(tabBarHidden()).toBe(true);
    client.openChat();
    await flush(20);
    expect(tabIds()).toEqual(['feedback', 'board', 'roadmap', 'changelog', 'chat']);
    expect(q('[role=tab][aria-selected=true]')!.getAttribute('data-tab')).toBe('chat');
    client.show({ tabs: ['roadmap', 'board'] });
    await flush();
    expect(client.handleDeepLink('feeddesk://chat/c1')).toBe(true);
    await flush(30);
    expect(q('[data-view="chat-thread"]')).not.toBeNull();
    q('.back')!.click();
    await flush();
    expect(tabIds()).toEqual(['feedback', 'board', 'roadmap', 'changelog', 'chat']);
  });

  it('falls back to all visible tabs with a warning when nothing requested is enabled', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    start({ features: { feedback: true, board: true, roadmap: false } }, { init: { inbox: false } });
    client.show('chat', { exclusive: true });
    await flush();
    expect(tabIds()).toEqual(['feedback', 'board']);
    expect(q('[role=tab][aria-selected=true]')!.getAttribute('data-tab')).toBe('feedback');
    expect(q('h2')!.textContent).toBe('Size nasıl yardımcı olabiliriz?');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('none of the requested tabs (chat)'));
    warn.mockRestore();
  });
});

describe('support section', () => {
  const mount = (options?: Parameters<FeedDeskClient['mountSupportSection']>[1]) => {
    const el = document.createElement('div');
    document.body.append(el);
    const unmount = client.mountSupportSection(el, options);
    return { el, unmount };
  };
  const section = () => document.querySelector('feeddesk-support')!.shadowRoot!;
  const rows = () => Array.from(section().querySelectorAll<HTMLButtonElement>('button')).map((b) => b.getAttribute('data-tab'));

  it('lists visible tabs with header, descriptions and accessible names, and opens an exclusive tab', async () => {
    start({}, { init: { inbox: false } });
    const { el, unmount } = mount();
    await flush();
    expect(section().querySelector('h2')!.textContent).toBe('Destek');
    expect(rows()).toEqual(['feedback', 'board', 'roadmap', 'changelog', 'chat']);
    const board = section().querySelector<HTMLButtonElement>('[data-tab=board]')!;
    expect(section().getElementById(board.getAttribute('aria-labelledby')!)!.textContent).toBe('İstekler');
    expect(section().getElementById(board.getAttribute('aria-describedby')!)!.textContent).toBe('Fikirlere oy verin, yenilerini önerin');
    expect(section().querySelector('ul')!.getAttribute('aria-labelledby')).toBe(section().querySelector('h2')!.id);
    board.click();
    await flush();
    expect(q('[role=tablist]')!.hidden).toBe(true);
    expect(q('h2')!.textContent).toBe('İstekler');
    unmount();
    expect(el.querySelector('feeddesk-support')).toBeNull();
  });

  it('applies tabs, title, showTitle and showDescriptions options', async () => {
    start({}, { init: { inbox: false } });
    mount({ tabs: ['chat', 'feedback', 'chat'], title: 'Yardım', showTitle: false, showDescriptions: false });
    await flush();
    expect(rows()).toEqual(['chat', 'feedback']);
    expect(section().querySelector('h2')).toBeNull();
    expect(section().querySelector('ul')!.getAttribute('aria-label')).toBe('Yardım');
    expect(section().querySelector('.t span')).toBeNull();
    expect(section().querySelector('button')!.hasAttribute('aria-describedby')).toBe(false);
  });

  it('renders nothing when no requested tab is visible and re-renders when the config changes', async () => {
    start({ features: { feedback: true } }, { init: { inbox: false } });
    const { el } = mount({ tabs: ['chat'] });
    await flush();
    const host = el.querySelector<HTMLElement>('feeddesk-support')!;
    expect(host.hidden).toBe(true);
    expect(section().querySelector('h2')).toBeNull();
    (client as unknown as { applyRemote(c: unknown): void }).applyRemote({ features: { feedback: true, chat: true } });
    expect(host.hidden).toBe(false);
    expect(rows()).toEqual(['chat']);
  });

  it('shows only feedback while the config is unknown', async () => {
    let release!: () => void;
    start({ identifyGate: new Promise<void>((r) => (release = r)) }, { session: false, init: { inbox: false } });
    mount();
    await flush();
    expect(rows()).toEqual(['feedback']);
    release();
    await flush(20);
    expect(rows()).toEqual(['feedback', 'board', 'roadmap', 'changelog', 'chat']);
  });

  it('shows the chat unread badge and follows RTL', async () => {
    vi.useFakeTimers();
    const chatReply = { id: 'n2', kind: 'chat_reply', title: 'Yeni yanıt', body: 'Merhaba', deepLink: 'feeddesk://chat/c1', payload: { type: 'chat', id: 'c1' }, createdAt: '2026-11-24T08:00:00Z' };
    start({ inbox: [chatReply] });
    mount();
    await vi.advanceTimersByTimeAsync(2100);
    const chat = section().querySelector<HTMLButtonElement>('[data-tab=chat]')!;
    expect(chat.querySelector('.n [aria-hidden]')!.textContent).toBe('2');
    expect(chat.getAttribute('aria-describedby')!.split(' ')).toHaveLength(2);
    expect(section().getElementById(chat.getAttribute('aria-describedby')!.split(' ')[1]!)!.textContent).toBe('2 okunmamış');
    client.destroy();
    vi.useRealTimers();
    start({}, { init: { inbox: false, language: 'ar' } });
    mount();
    await flush();
    expect(section().querySelector('.fs')!.getAttribute('dir')).toBe('rtl');
  });
});

describe('board', () => {
  it('votes optimistically and locks the author vote', async () => {
    let release!: () => void;
    const ctl: Ctl = { voteGate: new Promise<void>((r) => (release = r)) };
    start(ctl, { init: { inbox: false } });
    client.show('board');
    await flush();
    const vote = () => q('[data-vote="f1"]')!;
    expect(vote().getAttribute('aria-pressed')).toBe('false');
    vote().click();
    expect(vote().getAttribute('aria-pressed')).toBe('true');
    expect(vote().textContent).toBe('4');
    await flush();
    expect(paths()).toContain('POST /sdk/v1/board/f1/vote');
    expect(vote().getAttribute('aria-pressed')).toBe('true');
    release();
    await flush();
    expect(vote().getAttribute('aria-pressed')).toBe('true');
    const mine = q('[data-vote="f2"]')!;
    expect(mine.getAttribute('aria-disabled')).toBe('true');
    expect(mine.getAttribute('aria-label')).toContain('Sizin isteğiniz');
    mine.click();
    await flush();
    expect(paths().filter((p) => p.includes('/f2/vote'))).toHaveLength(0);
  });

  it('opens item detail with public team replies', async () => {
    start({}, { init: { inbox: false } });
    client.show('board');
    await flush();
    q('[data-item="f1"]')!.click();
    await flush();
    expect(q('.dtitle')!.textContent).toBe('Karanlık mod');
    expect(q('.dbody')!.textContent).toBe('Gece kullanımı için');
    expect(q('.cmt.team')!.textContent).toContain('Ekip yanıtı');
    expect(q('.cmt.team')!.textContent).toContain('Planladık!');
  });

  it('"Yeni istek" posts a feature request and returns to the refreshed board', async () => {
    start({}, { init: { inbox: false } });
    client.show('board');
    await flush();
    q('[data-k="new"]')!.click();
    await flush();
    expect(q('h2')!.textContent).toBe('Özellik iste');
    const ta = q<HTMLTextAreaElement>('textarea')!;
    ta.value = 'Takvim';
    ta.dispatchEvent(new Event('input'));
    q('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush(20);
    const fb = net.calls.find((c) => c.url.endsWith('/sdk/v1/feedback'))!;
    expect((fb.body as { type: string }).type).toBe('feature');
    expect(q('h2')!.textContent).toBe('Özellik istekleri');
    expect(paths().filter((p) => p.startsWith('GET /sdk/v1/board?')).length).toBeGreaterThanOrEqual(2);
  });
});

describe('photo in the feedback form', () => {
  const choose = async (file: File) => {
    const input = q<HTMLInputElement>('form input[type="file"]')!;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await flush();
  };

  it('attaches nothing until the user picks a photo and can remove it', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => Object.assign(document.createElement('canvas'), { width: 400, height: 200 })));
    const { platform } = start({}, { init: { inbox: false } });
    client.show('bug');
    await flush();
    expect(platform.loadScreenshot).not.toHaveBeenCalled();
    expect(q('[data-k="remove"]')).toBeNull();
    await choose(new File(['x'], 'a.gif', { type: 'image/gif' }));
    expect(q('.alert')).not.toBeNull();
    await choose(new File(['x'], 'galeri.png', { type: 'image/png' }));
    expect(q('.alert')).toBeNull();
    expect(q('canvas')!.getAttribute('aria-label')).toBe('galeri.png');
    expect(q('[data-k="edit"]')).toBeNull();
    q('[data-k="remove"]')!.click();
    expect(q('[data-k="photo"]')).not.toBeNull();
    vi.unstubAllGlobals();
  });
});

describe('lazy chat chunk', () => {
  it('loads the chat module only when chat is opened', async () => {
    const { platform } = start({}, { init: { inbox: false } });
    client.show();
    await flush();
    expect(platform.loadChat).not.toHaveBeenCalled();
    client.openChat();
    await flush(20);
    expect(platform.loadChat).toHaveBeenCalledTimes(1);
    expect(q('[data-view="chat-thread"]')).not.toBeNull();
    expect(q('[data-k="new"]')).toBeNull();
    expect(q('.cstat')!.textContent).toContain('Ekip çevrim içi');
    expect(q('textarea[data-k="composer"]')).not.toBeNull();
    expect(q('[role=log]')!.textContent).toContain('Eski soru');
    expect(q('[role=log]')!.textContent).toContain('Merhaba');
    const dividers = shadow().querySelectorAll('[data-k="conversation-divider"]');
    expect(dividers).toHaveLength(1);
    expect(dividers[0]!.textContent).toBe(new Intl.DateTimeFormat('tr', { year: 'numeric', month: 'short', day: 'numeric' }).format(new Date('2026-11-24T10:00:00Z')));
    expect(dividers[0]!.nextElementSibling!.getAttribute('data-msg')).toBe('m1');
    expect(q('.bd')!.classList.contains('fill')).toBe(true);
    await tick(350);
    expect(paths()).toContain('POST /sdk/v1/chat/read');
    expect(paths().some((p) => p.includes('/conversations'))).toBe(false);
  });

  it('labels AI messages, shows the AI notice and hands off to a human', async () => {
    start({ ai: true }, { init: { inbox: false } });
    client.openChat();
    await flush(20);
    const ai = shadow().querySelectorAll('[data-msg="m2"], [data-msg="m3"]');
    expect(ai).toHaveLength(2);
    expect(ai[0]!.querySelector('.who')!.textContent).toBe('AsistanAI');
    expect(ai[1]!.querySelector('.who')!.textContent).toBe('Destek BotuAI');
    expect(ai[1]!.querySelector('[data-k="ai-badge"]')!.textContent).toBe('AI');
    expect(q('[data-msg="m1"] [data-k="ai-badge"]')).toBeNull();
    expect(q<HTMLElement>('[data-k="ai-notice"]')!.hidden).toBe(false);
    expect(q('[data-k="ai-notice"]')!.textContent).toBe('Yanıtlar bir AI asistanı tarafından verilebilir.');
    const button = q<HTMLButtonElement>('[data-k="handoff"]')!;
    expect(button.textContent).toBe('Bir insanla görüş');
    button.click();
    await flush();
    expect(paths()).toContain('POST /sdk/v1/chat/handoff');
    expect(q('[data-k="handoff"]')).toBeNull();
  });

  it('shows the generic error when the handoff fails and hides the AI UI when AI is off', async () => {
    start({ ai: true, handoff: 500 }, { init: { inbox: false } });
    client.openChat();
    await flush(20);
    q<HTMLButtonElement>('[data-k="handoff"]')!.click();
    await flush();
    expect(q('.composer .err')!.textContent).toContain('Bir şeyler ters gitti');
    expect(q('[data-k="handoff"]')).not.toBeNull();
    client.destroy();
    document.body.innerHTML = '';
    start({}, { init: { inbox: false } });
    client.openChat();
    await flush(20);
    expect(q<HTMLElement>('[data-k="ai-notice"]')!.hidden).toBe(true);
    expect(q('[data-k="handoff"]')).toBeNull();
  });

  it('shows a retry state when the chunk fails to load', async () => {
    const loadChat = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(chatModule);
    start({}, { init: { inbox: false }, platform: { loadChat } });
    client.openChat();
    await flush(20);
    expect(q('[role=alert]')!.textContent).toContain('Bir şeyler ters gitti');
    q('[data-k="retry"]')!.click();
    await flush(20);
    expect(q('[data-view="chat-thread"]')).not.toBeNull();
  });

  it('injects the chunk script once and resolves its global', async () => {
    const load = createScriptChunkLoader<{ ok: boolean }>('https://cdn.test/feeddesk-chat.js', '__fdTestChunk');
    const a = load();
    const b = load();
    const scripts = document.head.querySelectorAll('script[src="https://cdn.test/feeddesk-chat.js"]');
    expect(scripts).toHaveLength(1);
    (window as unknown as Record<string, unknown>).__fdTestChunk = { ok: true };
    (scripts[0] as HTMLScriptElement).onload!(new Event('load'));
    await expect(a).resolves.toEqual({ ok: true });
    await expect(b).resolves.toEqual({ ok: true });
    await expect(load()).resolves.toEqual({ ok: true });
    delete (window as unknown as Record<string, unknown>).__fdTestChunk;
  });
});

describe('chat thread UI', () => {
  it('shows realtime typing, system messages, closed state, and sends from the composer', async () => {
    const handlers: Record<string, Array<(p: unknown) => void>> = {};
    const emitted: unknown[][] = [];
    const socket: SocketLike = {
      connected: true,
      active: true,
      on: (e: string, fn: (p: unknown) => void) => void (handlers[e] ??= []).push(fn),
      emit: (...a: unknown[]) => void emitted.push(a),
      connect: () => undefined,
      disconnect: () => undefined,
    };
    const fire = (e: string, p: unknown) => handlers[e]?.forEach((fn) => fn(p));
    const module: ChatModule = { createSession: (host) => createChatSession(host, () => socket) };
    start({}, { init: { inbox: false }, platform: { loadChat: vi.fn(async () => module) } });
    client.handleDeepLink('feeddesk://chat/c1');
    await flush(30);
    fire('typing', { conversationId: 'c1', name: 'Ayşe' });
    expect(q('.typing')!.textContent).toBe('Ayşe yazıyor…');
    fire('message', { conversationId: 'c1', message: { id: 's1', conversationId: 'c1', sender: 'system', kind: 'system', body: null, payload: { event: 'converted', type: 'bug', number: 4 }, createdAt: '2026-11-24T11:00:00Z', readAt: null, senderName: null, attachments: [] } });
    expect(q('.typing')!.textContent).toBe('');
    expect(q('.sys')!.textContent).toBe('Bu konuşma ekibe hata kaydı olarak iletildi.');
    fire('conversation', { id: 'c1', status: 'closed', unread: 0 });
    expect(q('.closed')!.hidden).toBe(false);
    const ta = q<HTMLTextAreaElement>('textarea[data-k="composer"]')!;
    expect(ta.getAttribute('aria-label')).toBe('Mesajınızı yazın…');
    expect(q('[data-k="attach"]')!.getAttribute('aria-label')).toBe('Dosya ekle');
    ta.value = 'Teşekkürler';
    ta.dispatchEvent(new Event('input'));
    expect(emitted).toContainEqual(['typing', {}]);
    ta.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await flush(20);
    const post = net.calls.find((c) => c.method === 'POST' && c.url.endsWith('/sdk/v1/chat/messages'))!;
    expect(post.body).toMatchObject({ body: 'Teşekkürler' });
    expect((post.body as { context?: unknown }).context).toBeTruthy();
    fire('message', { conversationId: 'c1', message: { id: 'm5', conversationId: 'c1', sender: 'end_user', kind: 'text', body: 'Teşekkürler', payload: null, createdAt: '2026-11-25T10:00:00Z', readAt: null, senderName: null, attachments: [] } });
    expect(shadow().querySelectorAll('[data-msg="m5"]')).toHaveLength(1);
    expect(q('.closed')!.hidden).toBe(true);
    fire('read', { conversationId: 'c1', readAt: '2026-11-25T10:01:00Z' });
    expect(q('[data-msg="m5"] [data-k="read"]')!.textContent).toBe('Okundu');
  });
});

describe('inbox, unread and deep links', () => {
  const released = { id: 'n1', kind: 'roadmap_released', title: 'Karanlık mod yayında', body: 'İstediğiniz özellik yayında.', deepLink: 'feeddesk://roadmap/r1', payload: { type: 'roadmap', id: 'r1' }, createdAt: '2026-11-25T08:00:00Z' };
  const chatReply = { id: 'n2', kind: 'chat_reply', title: 'Yeni yanıt', body: 'Merhaba', deepLink: 'feeddesk://chat/c1', payload: { type: 'chat', id: 'c1' }, createdAt: '2026-11-24T08:00:00Z' };

  it('defers the inbox fetch, shows a notice and an unread badge, and opens the related screen', async () => {
    vi.useFakeTimers();
    const unread: number[] = [];
    start({ inbox: [released] });
    client.on('unread', (n) => unread.push(n));
    await vi.advanceTimersByTimeAsync(100);
    expect(paths()).toEqual([]);
    await vi.advanceTimersByTimeAsync(2000);
    expect(paths()).toContain('GET /sdk/v1/inbox');
    expect(unread).toEqual([1]);
    expect(q('.lbadge')!.hidden).toBe(false);
    expect(q('.launcher')!.getAttribute('aria-label')).toBe('Geri bildirim, 1 okunmamış');
    const toast = q('.toast')!;
    expect(toast.getAttribute('role')).toBe('status');
    expect(toast.textContent).toContain('Karanlık mod yayında');
    expect(q('[data-k="notice-open"]')!.textContent).toBe('Aç');
    expect(q('[data-k="notice-dismiss"]')!.textContent).toBe('Kapat');
    q('[data-k="notice-open"]')!.click();
    await vi.advanceTimersByTimeAsync(50);
    const seen = net.calls.filter((c) => c.url.endsWith('/inbox/seen'));
    expect(seen[0]!.body).toEqual({ ids: ['n1'] });
    expect(q('.toast')).toBeNull();
    expect(q('[role=tab][aria-selected=true]')!.getAttribute('data-tab')).toBe('roadmap');
    expect(q('.rcard.hl')!.getAttribute('data-roadmap')).toBe('r1');
    expect(unread[unread.length - 1]).toBe(0);
    expect(q('.lbadge')!.hidden).toBe(true);
  });

  it('does not fetch the inbox for first-time anonymous visitors', async () => {
    vi.useFakeTimers();
    start({ inbox: [released] }, { session: false });
    await vi.advanceTimersByTimeAsync(5000);
    expect(paths()).toEqual([]);
  });

  it('loads the chat chunk when an unread chat reply exists and dismisses with "Kapat"', async () => {
    vi.useFakeTimers();
    const { platform } = start({ inbox: [chatReply] });
    await vi.advanceTimersByTimeAsync(2000);
    expect(platform.loadChat).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(50);
    expect(client.unread.total).toBe(2);
    q('[data-k="notice-dismiss"]')!.click();
    await vi.advanceTimersByTimeAsync(50);
    expect(net.calls.find((c) => c.url.endsWith('/inbox/seen'))!.body).toEqual({ ids: ['n2'] });
    expect(q('.toast')).toBeNull();
    client.show();
    await vi.advanceTimersByTimeAsync(50);
    expect(q('[data-tab="chat"] .tcnt [aria-hidden]')!.textContent).toBe('2');
    expect(q('[data-tab="chat"] .tcnt .sr')!.textContent).toBe('2 okunmamış');
  });

  it('handleDeepLink opens board detail and chat threads, and rejects unknown links', async () => {
    start({}, { init: { inbox: false } });
    expect(client.handleDeepLink('https://example.com')).toBe(false);
    expect(client.handleDeepLink('feeddesk://unknown/s1')).toBe(false);
    expect(client.handleDeepLink('feeddesk://survey')).toBe(false);
    expect(client.handleDeepLink('feeddesk://board/f1')).toBe(true);
    await flush(20);
    expect(q('.dtitle')!.textContent).toBe('Karanlık mod');
    expect(client.handleDeepLink('feeddesk://feedback/fb1')).toBe(true);
    await flush(20);
    expect(q('[data-view="feedback-detail"] .dtitle')!.textContent).toBe('Kaydet çalışmıyor');
    expect(q('[data-view="feedback-detail"] .cmt.team')!.textContent).toContain('Düzelttik');
    expect(q('[role=tab][aria-selected=true]')).toBeNull();
    expect(client.handleDeepLink('feeddesk://chat/c1')).toBe(true);
    await flush(30);
    expect(q('[data-view="chat-thread"]')).not.toBeNull();
    expect(q('[role=log]')!.textContent).toContain('Merhaba');
  });

  it('shows a "new" dot on Yenilikler until the changelog is viewed and renders Markdown', async () => {
    const { store } = start({ changelog: [{ id: 'cl1', title: 'Sürüm 2', body: '## Yeni\n- **Karanlık** mod\n<script>x</script>', version: '2.0', publishedAt: '2026-11-20T00:00:00Z', roadmapItems: [] }] }, { init: { inbox: false } });
    client.show();
    await flush(20);
    expect(q('[data-tab="changelog"] .tdot')).not.toBeNull();
    q('[data-tab="changelog"]')!.click();
    await flush(20);
    expect(q('.entry .chip')!.textContent).toBe('Sürüm 2.0');
    expect(q('.md h4')!.textContent).toBe('Yeni');
    expect(q('.md li strong')!.textContent).toBe('Karanlık');
    expect(q('.md script')).toBeNull();
    expect(q('[data-tab="changelog"] .tdot')).toBeNull();
    expect(Array.from(store.data.keys()).some((k) => k.startsWith('feeddesk:changelog-seen:'))).toBe(true);
  });

  it('setMarketingOptIn sends PATCH /sdk/v1/preferences', async () => {
    start({}, { init: { inbox: false } });
    client.setMarketingOptIn(true);
    await flush(10);
    const call = net.calls.find((c) => c.url.endsWith('/sdk/v1/preferences'))!;
    expect(call.method).toBe('PATCH');
    expect(call.body).toEqual({ marketingOptIn: true });
  });
});

describe('retention and preferences', () => {
  const RET = { ...FEATURES, retention: true };

  it('opens a pending survey for identified users and ends with thanks', async () => {
    vi.useFakeTimers();
    start({ features: RET, pending: { id: 'sv1', reasons: ['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other'], sentAt: null }, answer: { next: 'thanks', feedbackId: 'f1' } });
    client.identify('user-1', { email: 'a@b.co' });
    await vi.advanceTimersByTimeAsync(2500);
    expect(paths()).toContain('GET /sdk/v1/surveys/pending');
    expect(q('h2')!.textContent).toBe('Aboneliğinizi neden iptal ettiniz?');
    expect(q('[role=tablist]')!.hidden).toBe(true);
    expect(paths()).toContain('POST /sdk/v1/surveys/sv1/open');
    const radios = shadow().querySelectorAll<HTMLInputElement>('input[type=radio]');
    expect(Array.from(radios).map((r) => (r.parentElement as HTMLElement).textContent)).toEqual(['Çok pahalı', 'Yeterince kullanmıyorum', 'Aradığımı bulamadım', 'Teknik bir sorun yaşadım', 'Diğer']);
    expect(q<HTMLButtonElement>('[data-k="survey-send"]')!.disabled).toBe(true);
    radios[0]!.click();
    expect(q<HTMLButtonElement>('[data-k="survey-send"]')!.disabled).toBe(false);
    q('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.advanceTimersByTimeAsync(50);
    expect(net.calls.find((c) => c.url.endsWith('/surveys/sv1/answer'))!.body).toEqual({ reason: 'too_expensive' });
    expect(q('.done h3')!.textContent).toBe('Teşekkürler');
    expect(q('.offer')).toBeNull();
  });

  it('does not check surveys for anonymous users', async () => {
    vi.useFakeTimers();
    start({ features: RET, pending: { id: 'sv1', reasons: [] } });
    await vi.advanceTimersByTimeAsync(3000);
    expect(paths()).not.toContain('GET /sdk/v1/surveys/pending');
  });

  it('survey deep link: technical issue offers bug report, missing feature opens the titled feature form', async () => {
    start({ features: RET, answer: { next: 'bug_report', feedbackId: 'f' } }, { init: { inbox: false } });
    expect(client.handleDeepLink('feeddesk://survey/sv2')).toBe(true);
    await flush(20);
    shadow().querySelectorAll<HTMLInputElement>('input[type=radio]')[3]!.click();
    q('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush(20);
    expect(q('.tech h3')!.textContent).toBe('Sorunu çözmemize yardım edin');
    expect(q('[data-k="survey-chat"]')!.textContent).toBe('Destek ekibiyle konuş');
    q('[data-k="survey-report"]')!.click();
    await flush();
    expect(q('h2')!.textContent).toBe('Hata bildir');
    client.destroy();
    document.body.innerHTML = '';
    start({ features: RET, answer: { next: 'feature_request', feedbackId: 'f' } }, { init: { inbox: false } });
    client.handleDeepLink('feeddesk://survey/sv3');
    await flush(20);
    shadow().querySelectorAll<HTMLInputElement>('input[type=radio]')[2]!.click();
    q('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush(20);
    expect(q('h2')!.textContent).toBe('Ne eksikti?');
    expect(q('textarea')!.getAttribute('placeholder')).toBe('Görmek istediğiniz özelliği yazın');
  });

  it('"other" sends the optional text and ends with thanks', async () => {
    start({ features: RET }, { init: { inbox: false } });
    client.handleDeepLink('feeddesk://survey/sv4');
    await flush(20);
    shadow().querySelectorAll<HTMLInputElement>('input[type=radio]')[4]!.click();
    const ta = q<HTMLTextAreaElement>('[data-k="survey-text"]')!;
    expect(q('[data-k="survey-other"]')!.hidden).toBe(false);
    ta.value = 'Taşınıyorum';
    ta.dispatchEvent(new Event('input'));
    q('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await flush(20);
    expect(net.calls.find((c) => c.url.endsWith('/surveys/sv4/answer'))!.body).toEqual({ reason: 'other', text: 'Taşınıyorum' });
    expect(q('.done h3')!.textContent).toBe('Teşekkürler');
  });

  it('shows survey inbox toasts, opens the survey and ignores legacy offer items', async () => {
    vi.useFakeTimers();
    start({
      features: RET,
      inbox: [
        { id: 'n6', kind: 'offer', title: 'Teklif', body: 'Size özel', deepLink: 'feeddesk://offer/o1', payload: { offeringId: 'winback', impressionId: 'imp1' }, createdAt: '2026-11-25T09:00:00Z' },
        { id: 'n7', kind: 'survey', title: 'Anket', body: 'Bize yardım edin', deepLink: 'feeddesk://survey/sv5', payload: null, createdAt: '2026-11-25T08:00:00Z' },
      ],
    });
    await vi.advanceTimersByTimeAsync(2500);
    expect(q('.toast')!.textContent).toContain('Anket');
    expect(q('.toast')!.textContent).not.toContain('Teklif');
    q('[data-k="notice-open"]')!.click();
    await vi.advanceTimersByTimeAsync(50);
    expect(q('h2')!.textContent).toBe('Aboneliğinizi neden iptal ettiniz?');
    expect(client.handleDeepLink('feeddesk://offer/o1')).toBe(false);
  });

  it('renders legacy chat offer messages as plain team messages', async () => {
    const handlers: Record<string, Array<(p: unknown) => void>> = {};
    const socket: SocketLike = { connected: true, active: true, on: (e: string, fn: (p: unknown) => void) => void (handlers[e] ??= []).push(fn), emit: () => undefined, connect: () => undefined, disconnect: () => undefined };
    start({}, { init: { inbox: false }, platform: { loadChat: vi.fn(async () => ({ createSession: (host) => createChatSession(host, () => socket) }) as ChatModule) } });
    client.handleDeepLink('feeddesk://chat/c1');
    await flush(30);
    handlers.message!.forEach((fn) => fn({ conversationId: 'c1', message: { id: 'mo', conversationId: 'c1', sender: 'team', kind: 'offer', body: 'Size özel teklif', payload: { offeringId: 'winback', impressionId: 'imp1' }, createdAt: '2026-11-24T12:00:00Z', readAt: null, senderName: 'Ayşe', attachments: [] } }));
    expect(q('[data-msg="mo"] .bub')!.textContent).toBe('Size özel teklif');
    expect(q('[data-msg="mo"] .offer')).toBeNull();
  });

  it('renders chat action buttons for visible sections and opens them', async () => {
    const handlers: Record<string, Array<(p: unknown) => void>> = {};
    const socket: SocketLike = { connected: true, active: true, on: (e: string, fn: (p: unknown) => void) => void (handlers[e] ??= []).push(fn), emit: () => undefined, connect: () => undefined, disconnect: () => undefined };
    start({ features: { feedback: true, board: true, roadmap: false, changelog: true, chat: true } }, { init: { inbox: false }, platform: { loadChat: vi.fn(async () => ({ createSession: (host) => createChatSession(host, () => socket) }) as ChatModule) } });
    client.handleDeepLink('feeddesk://chat/c1');
    await flush(30);
    const actions = ['board', 'roadmap', 'bug', 'chat', 'nope', 'board'].map((target) => ({ type: 'open', target }));
    handlers.message!.forEach((fn) => fn({ conversationId: 'c1', message: { id: 'ma', conversationId: 'c1', sender: 'team', kind: 'text', body: null, payload: { actions: [...actions, { type: 'link', target: 'changelog' }] }, createdAt: '2026-11-24T12:00:00Z', readAt: null, senderName: 'Ayşe', attachments: [] } }));
    const buttons = Array.from(shadow().querySelectorAll<HTMLButtonElement>('[data-msg="ma"] [data-k="action"]'));
    expect(buttons.map((b) => b.dataset.target)).toEqual(['board', 'bug']);
    expect(buttons.map((b) => b.textContent)).toEqual([BUNDLED_TR['tab.board'], BUNDLED_TR['type.bug.title']]);
    expect(q('[data-msg="ma"] .bub')).toBeNull();
    const show = vi.spyOn(client, 'show');
    buttons[0]!.click();
    await flush(20);
    expect(show).toHaveBeenCalledWith('board');
    expect(q('[data-view="chat-thread"]')).toBeNull();
    expect(q('[role=tab][aria-selected=true]')!.getAttribute('data-tab')).toBe('board');
  });

  it('lists my feedback on the home tab and opens its detail', async () => {
    start({}, { init: { inbox: false } });
    client.show('feedback');
    await flush(10);
    expect(q('.mine')!.hidden).toBe(false);
    const row = q('[data-feedback="fb1"]')!;
    expect(row.textContent).toContain('Kaydet çalışmıyor');
    expect(row.textContent).toContain('İnceleniyor');
    expect(row.textContent).toContain(BUNDLED_TR['myFeedback.replies']!.replace('{count}', '1'));
    expect(q('.mine h3')!.textContent).toBe(BUNDLED_TR['myFeedback.title']);
    row.click();
    await flush(10);
    expect(q('.dbody')!.textContent).toBe('Kaydet düğmesi tepki vermiyor');
    expect(q('.back')!.hidden).toBe(false);
  });

  it('syncs closed/reopened system events with system rows', async () => {
    const handlers: Record<string, Array<(p: unknown) => void>> = {};
    const socket: SocketLike = { connected: true, active: true, on: (e: string, fn: (p: unknown) => void) => void (handlers[e] ??= []).push(fn), emit: () => undefined, connect: () => undefined, disconnect: () => undefined };
    start({}, { init: { inbox: false }, platform: { loadChat: vi.fn(async () => ({ createSession: (host) => createChatSession(host, () => socket) }) as ChatModule) } });
    client.handleDeepLink('feeddesk://chat/c1');
    await flush(30);
    const sys = (id: string, event: string) => handlers.message!.forEach((fn) => fn({ conversationId: 'c1', message: { id, conversationId: 'c1', sender: 'system', kind: 'system', body: null, payload: { event }, createdAt: '2026-11-24T12:00:00Z', readAt: null, senderName: null, attachments: [] } }));
    sys('x1', 'closed');
    expect(q('.closed')!.hidden).toBe(false);
    expect(q('[data-msg="x1"]')!.textContent).toBe('Sohbet kapatıldı. Yeni bir mesaj yazarak devam edebilirsiniz.');
    sys('x2', 'reopened');
    expect(q('.closed')!.hidden).toBe(true);
    expect(q('[data-msg="x2"]')!.textContent).toBe(BUNDLED_TR['chat.reopened']);
    handlers.ready!.forEach((fn) => fn({ endUserId: 'eu', teamOnline: false }));
    expect(q('.cstat')!.textContent).toContain('çevrim dışıyız');
  });

  it('marketing toggle appears only for identified users and PATCHes on change', async () => {
    start({ marketing: false }, { init: { inbox: false } });
    client.show('feedback');
    await flush();
    expect(q('[role=switch]')).toBeNull();
    client.hide();
    client.identify('u1');
    client.show('feedback');
    await flush(10);
    const sw = q('[role=switch]')!;
    expect(q('.prefs')!.hidden).toBe(false);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(shadow().getElementById(sw.getAttribute('aria-labelledby')!)!.textContent).toBe('Teklif ve kampanya bildirimleri');
    sw.click();
    expect(sw.getAttribute('aria-checked')).toBe('true');
    await flush(10);
    expect(net.calls.find((c) => c.method === 'PATCH')!.body).toEqual({ marketingOptIn: true });
    expect((net.calls.find((c) => c.url.endsWith('/identify'))!.body as { locale: string }).locale).toBe('tr');
    expect(sw.getAttribute('aria-checked')).toBe('true');
  });
});
