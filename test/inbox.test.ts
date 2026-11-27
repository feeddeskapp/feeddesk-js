import { describe, expect, it, vi } from 'vitest';
import { parseDeepLink, tabForLink } from '../src/core/deeplink';
import { UnreadCounter } from '../src/core/unread';
import { InboxState, type InboxApi } from '../src/inbox/inbox';
import { ChangelogSeen, latestPublishedAt } from '../src/content/content-service';
import type { ChangelogEntry, InboxItem } from '../src/types';
import { memoryStore } from './helpers';

const entry = (id: string, kind: string, deepLink: string | null, createdAt: string, payload: Record<string, unknown> | null = null): InboxItem => ({
  id,
  kind,
  title: `t-${id}`,
  body: `b-${id}`,
  deepLink,
  payload,
  createdAt,
});

describe('deep links', () => {
  it('parses feeddesk://<type>/<id>', () => {
    expect(parseDeepLink('feeddesk://chat/abc-1')).toEqual({ type: 'chat', id: 'abc-1' });
    expect(parseDeepLink('feeddesk://changelog')).toEqual({ type: 'changelog', id: null });
    expect(parseDeepLink('FEEDDESK://Roadmap/x%20y/')).toEqual({ type: 'roadmap', id: 'x y' });
    expect(parseDeepLink('https://x.com/chat/1')).toBeNull();
    expect(parseDeepLink('feeddesk://unknown/1')).toBeNull();
    expect(parseDeepLink(42)).toBeNull();
    expect(tabForLink({ type: 'feedback', id: '1' })).toBe('feedback');
    expect(tabForLink({ type: 'board', id: '1' })).toBe('board');
    expect(tabForLink({ type: 'survey', id: '1' })).toBeNull();
  });
});

describe('InboxState', () => {
  const items = [
    entry('i1', 'roadmap_released', 'feeddesk://roadmap/r1', '2026-11-20T10:00:00Z', { type: 'roadmap', id: 'r1' }),
    entry('i2', 'chat_reply', 'feeddesk://chat/c1', '2026-11-24T10:00:00Z', { type: 'chat', id: 'c1', messageId: 'm' }),
    entry('i3', 'chat_reply', 'feeddesk://chat/c1', '2026-11-23T10:00:00Z', { type: 'chat', id: 'c1' }),
    entry('i4', 'feedback_reply', 'feeddesk://feedback/f1', '2026-11-22T10:00:00Z'),
    entry('i5', 'survey', 'feeddesk://survey/s1', '2026-11-25T10:00:00Z'),
    entry('i1', 'roadmap_released', 'feeddesk://roadmap/r1', '2026-11-20T10:00:00Z'),
  ];

  function make() {
    const api: InboxApi = { fetch: vi.fn(async () => items), seen: vi.fn(async () => undefined) };
    return { api, state: new InboxState(api) };
  }

  it('orders notices newest first, dedupes, and splits unread by source', async () => {
    const { state } = make();
    await state.refresh();
    expect(state.all().map((i) => i.id)).toEqual(['i5', 'i2', 'i3', 'i4', 'i1']);
    expect(state.notices().map((i) => i.id)).toEqual(['i5', 'i2', 'i3', 'i4', 'i1']);
    expect(state.nextNotice()!.id).toBe('i5');
    expect(state.unreadOther()).toBe(3);
    const noSurvey = (kind: string) => kind !== 'survey';
    expect(state.notices(noSurvey).map((i) => i.id)).toEqual(['i2', 'i3', 'i4', 'i1']);
    expect(state.nextNotice(noSurvey)!.id).toBe('i2');
    expect(state.unreadOther(noSurvey)).toBe(2);
    expect(state.unreadChatConversations()).toEqual(['c1']);
  });

  it('marks seen locally and on the server, by id or deep link', async () => {
    const { state, api } = make();
    await state.refresh();
    const changes = vi.fn();
    state.onChange(changes);
    await state.markSeen(['i4', 'missing']);
    expect(api.seen).toHaveBeenCalledWith(['i4']);
    expect(changes).toHaveBeenCalledTimes(1);
    await state.markLinkSeen('feeddesk://chat/c1');
    expect(api.seen).toHaveBeenLastCalledWith(['i2', 'i3']);
    expect(state.unreadChatConversations()).toEqual([]);
    state.dropChat('nope');
    expect(changes).toHaveBeenCalledTimes(2);
  });
});

describe('UnreadCounter', () => {
  it('emits the combined total only when it changes', () => {
    const u = new UnreadCounter();
    const seen: number[] = [];
    u.onChange((n) => seen.push(n));
    u.set('inbox', 2);
    u.set('chat', 1);
    u.set('chat', 1);
    u.set('inbox', 0);
    u.reset();
    expect(seen).toEqual([2, 3, 1, 0]);
  });
});

describe('ChangelogSeen', () => {
  const log = (publishedAt: string): ChangelogEntry => ({ id: publishedAt, title: 't', body: '', version: null, publishedAt, roadmapItems: [] });

  it('shows "new" until the latest publishedAt is seen', () => {
    const store = memoryStore();
    const seen = new ChangelogSeen(store, 'pk_test');
    expect(seen.hasNew()).toBe(false);
    const entries = [log('2026-11-01T00:00:00Z'), log('2026-11-10T00:00:00Z')];
    expect(latestPublishedAt(entries)).toBe('2026-11-10T00:00:00Z');
    seen.update(entries);
    expect(seen.hasNew()).toBe(true);
    seen.markSeen();
    expect(seen.hasNew()).toBe(false);
    const again = new ChangelogSeen(store, 'pk_test');
    again.update(entries);
    expect(again.hasNew()).toBe(false);
    again.update([...entries, log('2026-11-20T00:00:00Z')]);
    expect(again.hasNew()).toBe(true);
  });
});
