import { describe, expect, it, vi } from 'vitest';
import type { FeedDeskApi } from '../src/core/client';
import { createGlobalApi, drainQueue } from '../src/core/global';
import { optionsFromDataset, scriptBaseUrl } from '../src/core/script-options';

function fakeClient() {
  const order: string[] = [];
  const client = {} as Record<string, unknown>;
  for (const m of ['init', 'identify', 'reset', 'show', 'hide', 'log', 'track', 'setScreen', 'setMarketingOptIn', 'on']) {
    client[m] = vi.fn((...args: unknown[]) => order.push(`${m}:${JSON.stringify(args[0] ?? null)}`));
  }
  return { client: client as unknown as FeedDeskApi, order };
}

describe('pre-load queue stub', () => {
  it('replays queued calls with init first', () => {
    const w: { FeedDesk?: ((...a: unknown[]) => void) & { q?: unknown[] } } = {};
    w.FeedDesk = w.FeedDesk || function (...args: unknown[]) { (w.FeedDesk!.q = w.FeedDesk!.q || []).push(args); };
    w.FeedDesk('identify', 'u1', { email: 'a@b.co' });
    w.FeedDesk('show', 'bug');
    w.FeedDesk('init', { key: 'pk_1' });
    const { client, order } = fakeClient();
    const api = createGlobalApi(client);
    const result = drainQueue(api, w.FeedDesk.q);
    expect(result.hasInit).toBe(true);
    expect(order).toEqual(['init:{"key":"pk_1"}', 'identify:"u1"', 'show:"bug"']);
  });

  it('handles `arguments` objects pushed by the classic snippet', () => {
    const q: unknown[] = [];
    (function (..._a: unknown[]) { q.push(arguments); })('track', 'signup', { plan: 'pro' });
    const { client } = fakeClient();
    const api = createGlobalApi(client);
    expect(drainQueue(api, q).hasInit).toBe(false);
    expect(client.track).toHaveBeenCalledWith('signup', { plan: 'pro' });
  });

  it('exposes both call styles and ignores unknown methods', () => {
    const { client } = fakeClient();
    const api = createGlobalApi(client);
    api('log', 'a', 'warn');
    api.show('feature');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    (api as unknown as (m: string) => void)('explode');
    expect(client.log).toHaveBeenCalledWith('a', 'warn');
    expect(client.show).toHaveBeenCalledWith('feature');
    expect(warn).toHaveBeenCalled();
    expect(api.loaded).toBe(true);
  });
});

describe('script data attributes', () => {
  it('parses data-* options', () => {
    const el = document.createElement('script');
    el.dataset.key = 'pk_abc';
    el.dataset.api = 'http://localhost:17430';
    el.dataset.position = 'bottom-left';
    el.dataset.theme = 'dark';
    el.dataset.language = 'de';
    el.dataset.color = '#ff0000';
    el.dataset.launcher = 'false';
    expect(optionsFromDataset(el.dataset)).toEqual({
      key: 'pk_abc',
      apiUrl: 'http://localhost:17430',
      position: 'bottom-left',
      theme: 'dark',
      language: 'de',
      color: '#ff0000',
      showLauncher: false,
    });
  });

  it('requires a key and ignores invalid enums', () => {
    expect(optionsFromDataset({})).toBeNull();
    expect(optionsFromDataset({ key: 'k', theme: 'neon', position: 'top' })).toEqual({ key: 'k' });
  });

  it('derives the asset base url from the script src', () => {
    expect(scriptBaseUrl('https://cdn.x/widget/v1/feeddesk.js', 'f')).toBe('https://cdn.x/widget/v1/');
    expect(scriptBaseUrl(undefined, 'https://f/widget/v1/')).toBe('https://f/widget/v1/');
  });
});
