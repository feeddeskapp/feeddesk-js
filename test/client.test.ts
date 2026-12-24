import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FeedDeskClient, type Platform } from '../src/core/client';
import { FeedbackService } from '../src/core/feedback';
import { Collector } from '../src/capture/collector';
import { ApiClient } from '../src/api/client';
import { BUNDLED_MESSAGES } from '../src/i18n/bundled';
import { SDK_VERSION } from '../src/version';
import { future, memoryStore, mockFetch, type Handler } from './helpers';

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

function platform(overrides: Partial<Platform> = {}): Platform {
  return {
    availableLocales: ['tr'],
    loadLocale: vi.fn(async () => null),
    loadScreenshot: vi.fn(async () => {
      throw new Error('not in tests');
    }),
    ...overrides,
  };
}

const okHandler: Handler = (req) => {
  if (req.url.endsWith('/sdk/v1/identify')) return { status: 200, body: { endUserId: 'eu', token: 'tok', expiresAt: future(), config: { privacy: { piiMasking: false } } } };
  if (req.url.endsWith('/sdk/v1/feedback')) return { status: 201, body: { id: 'fb1', number: 42 } };
  if (req.url.endsWith('/sdk/v1/config')) return { status: 200, body: {} };
  return { status: 200, body: {} };
};

let client: FeedDeskClient;
let net: ReturnType<typeof mockFetch>;

function start(handler: Handler = okHandler, p: Platform = platform(), extra: Record<string, unknown> = {}) {
  net = mockFetch(handler);
  vi.stubGlobal('fetch', net.fn);
  client = new FeedDeskClient(p, memoryStore());
  client.init({ key: 'pk_test', apiUrl: 'https://api.test', appVersion: '2.0.0', ...extra });
  return client;
}

const shadow = () => document.querySelector('feeddesk-widget')!.shadowRoot!;
const sdkCalls = () => net.calls.filter((c) => c.url.startsWith('https://api.test/sdk/'));
const feedbackCalls = () => sdkCalls().filter((c) => c.url.endsWith('/feedback'));

async function fillAndSend(message: string) {
  const textarea = shadow().querySelector('textarea')!;
  textarea.value = message;
  textarea.dispatchEvent(new Event('input'));
  shadow().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  for (let i = 0; i < 10; i++) await tick();
}

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  client?.destroy();
  vi.unstubAllGlobals();
});

describe('FeedDeskClient', () => {
  it('does zero network calls on init and renders a launcher in shadow DOM', async () => {
    start();
    await tick(10);
    expect(net.calls).toHaveLength(0);
    const launcher = shadow().querySelector<HTMLButtonElement>('.launcher')!;
    expect(launcher.getAttribute('aria-label')).toBe('Geri bildirim');
    expect(document.querySelector('.launcher')).toBeNull();
  });

  it('queues calls made before init', async () => {
    net = mockFetch(okHandler);
    vi.stubGlobal('fetch', net.fn);
    client = new FeedDeskClient(platform(), memoryStore());
    client.show('feature');
    expect(document.querySelector('feeddesk-widget')).toBeNull();
    client.init({ key: 'pk_test', apiUrl: 'https://api.test' });
    await tick(5);
    expect(shadow().querySelector('h2')!.textContent).toBe('Özellik iste');
  });

  it('submits feedback with context and logs, then shows success', async () => {
    start();
    const onSubmit = vi.fn();
    const onOpen = vi.fn();
    client.on('submit', onSubmit);
    client.on('open', onOpen);
    expect(sdkCalls()).toHaveLength(0);
    console.log('checkout started for ali@x.io');
    await fetch('https://shop.test/api/cart?id=99');
    client.track('add_to_cart', { sku: 'A1' });
    client.setScreen('Checkout');
    client.show('bug');
    await tick(5);
    expect(onOpen).toHaveBeenCalledWith({ view: 'form:bug' });
    expect(shadow().querySelector('[role=dialog]')!.getAttribute('aria-modal')).toBe('true');
    await fillAndSend('Kaydet butonu çalışmıyor, kart 4111 1111 1111 1111');
    const fb = sdkCalls().find((c) => c.url.endsWith('/feedback'))!;
    const body = fb.body as Record<string, any>;
    expect(body.type).toBe('bug');
    expect(body.message).toBe('Kaydet butonu çalışmıyor, kart [redacted]');
    expect(body.attachmentIds).toEqual([]);
    expect(body.context).toMatchObject({ appVersion: '2.0.0', screen: 'Checkout', sdk: { name: 'feeddesk-js', version: SDK_VERSION } });
    expect(body.context.viewport).toBeDefined();
    expect(body.logs.console.some((e: any) => e.message === 'checkout started for [redacted]')).toBe(true);
    expect(body.logs.network).toEqual([expect.objectContaining({ method: 'GET', url: 'https://shop.test/api/cart?id=[redacted]', status: 200 })]);
    expect(body.logs.network.some((e: any) => e.url.includes('api.test'))).toBe(false);
    expect(body.logs.breadcrumbs.map((b: any) => b.type)).toEqual(['event', 'navigation']);
    expect(onSubmit).toHaveBeenCalledWith({ id: 'fb1', number: 42, type: 'bug' });
    expect(shadow().textContent).toContain('Teşekkürler!');
  });

  it('respects maskPII=false when the server does not force masking', async () => {
    start(okHandler, platform(), { privacy: { maskPII: false } });
    console.warn('mail ali@x.io');
    client.show('general');
    await tick(5);
    await fillAndSend('hello');
    const body = sdkCalls().find((c) => c.url.endsWith('/feedback'))!.body as Record<string, any>;
    expect(body.logs.console[body.logs.console.length - 1].message).toBe('mail ali@x.io');
  });

  it('server privacy.piiMasking=true wins over client maskPII=false', async () => {
    const handler: Handler = (req) =>
      req.url.endsWith('/identify')
        ? { status: 200, body: { endUserId: 'e', token: 't', expiresAt: future(), config: { privacy: { piiMasking: true } } } }
        : { status: 201, body: { id: 'x', number: 1 } };
    start(handler, platform(), { privacy: { maskPII: false } });
    console.warn('mail ali@x.io');
    client.show('general');
    await tick(5);
    await fillAndSend('hello');
    const body = sdkCalls().find((c) => c.url.endsWith('/feedback'))!.body as Record<string, any>;
    expect(body.logs.console[body.logs.console.length - 1].message).toBe('mail [redacted]');
  });

  it('sends rating for general feedback and validates empty message', async () => {
    start();
    client.show('general');
    await tick(5);
    const stars = shadow().querySelectorAll<HTMLButtonElement>('[role=radio]');
    expect(stars).toHaveLength(5);
    stars[3]!.click();
    expect(stars[3]!.getAttribute('aria-checked')).toBe('true');
    shadow().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await tick();
    expect(shadow().textContent).toContain('Lütfen bir mesaj yazın.');
    expect(feedbackCalls()).toHaveLength(0);
    await fillAndSend('Harika');
    const body = sdkCalls().find((c) => c.url.endsWith('/feedback'))!.body as Record<string, any>;
    expect(body.rating).toBe(4);
  });

  it('shows error.unavailable on 402', async () => {
    const handler: Handler = (req) =>
      req.url.endsWith('/identify')
        ? { status: 200, body: { endUserId: 'e', token: 't', expiresAt: future() } }
        : { status: 402, body: { statusCode: 402, code: 'PLAN_LIMIT_REACHED', message: 'limit' } };
    start(handler);
    client.show('bug');
    await tick(5);
    await fillAndSend('x');
    expect(shadow().querySelector('[role=alert]')!.textContent).toContain('Geri bildirim şu anda gönderilemiyor');
  });

  it('shows the offline message without calling the API', async () => {
    start();
    vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    client.show('bug');
    await tick(5);
    expect(shadow().textContent).toContain('İnternet bağlantısı yok');
    await fillAndSend('x');
    expect(feedbackCalls()).toHaveLength(0);
    expect(shadow().querySelector('form')).not.toBeNull();
  });

  it('closes on Escape and emits close', async () => {
    start();
    const onClose = vi.fn();
    client.on('close', onClose);
    client.show();
    await tick(5);
    expect(shadow().querySelectorAll('.card')).toHaveLength(3);
    shadow().querySelector('.card')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true }));
    expect(shadow().querySelector('[role=dialog]')).toBeNull();
    expect(onClose).toHaveBeenCalled();
  });

  it('loads only the active locale lazily and applies RTL', async () => {
    const loadLocale = vi.fn(async (code: string) => (code === 'ar' ? { 'home.title': 'AR-TITLE' } : null));
    start(okHandler, platform({ availableLocales: ['tr', 'en', 'ar'], loadLocale }), { language: 'ar-EG' });
    await tick(5);
    expect(loadLocale).not.toHaveBeenCalled();
    client.show();
    await tick(5);
    expect(loadLocale.mock.calls.map((c) => c[0])).toEqual(['ar', 'en']);
    expect(shadow().querySelector('.fd')!.getAttribute('dir')).toBe('rtl');
    expect(shadow().querySelector('h2')!.textContent).toBe('AR-TITLE');
  });

  it('loads a complete locale once and falls back to English, then Turkish, for missing keys', async () => {
    const full = Object.fromEntries(Object.keys(BUNDLED_MESSAGES).map((k) => [k, `DE:${k}`]));
    const loadLocale = vi.fn(async (code: string) => (code === 'de' ? full : null));
    start(okHandler, platform({ availableLocales: ['tr', 'en', 'de'], loadLocale }), { language: 'de' });
    client.show();
    await tick(5);
    expect(loadLocale.mock.calls.map((c) => c[0])).toEqual(['de']);
    client.destroy();
    document.body.innerHTML = '';
    const partial = { 'home.title': 'DE-TITLE' };
    const loader2 = vi.fn(async (code: string) => (code === 'de' ? partial : code === 'en' ? { 'tab.chat': 'Write to us' } : null));
    start(okHandler, platform({ availableLocales: ['tr', 'en', 'de'], loadLocale: loader2 }), { language: 'de' });
    client.show();
    await tick(5);
    expect(client.translator.t('home.title')).toBe('DE-TITLE');
    expect(client.translator.t('tab.chat')).toBe('Write to us');
    expect(client.translator.t('tab.board')).toBe('İstekler');
  });

  it('hides the launcher with showLauncher=false', async () => {
    start(okHandler, platform(), { showLauncher: false });
    await tick(5);
    expect(document.querySelector('feeddesk-widget')).toBeNull();
    client.show();
    await tick(5);
    expect(shadow().querySelector<HTMLButtonElement>('.launcher')!.hidden).toBe(true);
  });
});

describe('FeedbackService attachments', () => {
  it('uploads the image as multipart then references it', async () => {
    const net2 = mockFetch((req) => {
      if (req.url.endsWith('/attachments')) return { status: 201, body: { id: 'att1', url: 'u', width: 1, height: 1 } };
      return { status: 201, body: { id: 'f', number: 1 } };
    });
    const api = new ApiClient({ baseUrl: 'https://api.test', key: 'k', fetch: net2.fn, language: () => 'tr' });
    api.setAuth({ token: async () => 't', refresh: async () => 't2' });
    const svc = new FeedbackService(api, new Collector(), { maskPII: () => true, context: () => ({ sdk: { name: 'feeddesk-js', version: '0.1.0' } }) });
    await svc.submit({ type: 'bug', message: 'x', image: new Blob(['abc'], { type: 'image/webp' }) });
    const upload = net2.calls[0]!;
    expect(upload.url).toBe('https://api.test/sdk/v1/attachments');
    const form = upload.body as FormData;
    expect(form.get('kind')).toBe('screenshot');
    expect((form.get('file') as File).name).toBe('screenshot.webp');
    expect(upload.headers['Content-Type']).toBeUndefined();
    expect((net2.calls[1]!.body as Record<string, unknown>).attachmentIds).toEqual(['att1']);
    await svc.submit({ type: 'bug', message: 'x', image: new Blob(['abc'], { type: 'image/png' }), imageKind: 'image' });
    const photo = net2.calls[2]!.body as FormData;
    expect(photo.get('kind')).toBe('image');
    expect((photo.get('file') as File).name).toBe('image.png');
  });
});
