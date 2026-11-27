import type { ApiClient } from '../api/client';
import { parseDeepLink } from '../core/deeplink';
import type { InboxItem } from '../types';

export const NOTICE_KINDS: readonly string[] = ['roadmap_released', 'feedback_reply', 'chat_reply', 'survey', 'offer'];

export interface InboxApi {
  fetch(): Promise<InboxItem[]>;
  seen(ids: string[]): Promise<void>;
}

export class InboxService implements InboxApi {
  constructor(private readonly api: ApiClient) {}

  async fetch(): Promise<InboxItem[]> {
    const res = await this.api.request<{ items?: InboxItem[] }>('GET', '/sdk/v1/inbox');
    return res?.items ?? [];
  }

  async seen(ids: string[]): Promise<void> {
    for (let i = 0; i < ids.length; i += 50) {
      await this.api.request('POST', '/sdk/v1/inbox/seen', { ids: ids.slice(i, i + 50) });
    }
  }
}

export function conversationIdOf(item: InboxItem): string | null {
  const fromPayload = item.payload && typeof item.payload.id === 'string' ? item.payload.id : null;
  return fromPayload ?? parseDeepLink(item.deepLink)?.id ?? null;
}

export class InboxState {
  private items: InboxItem[] = [];
  private listeners: Array<() => void> = [];

  constructor(private readonly api: InboxApi) {}

  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  private changed(): void {
    this.listeners.slice().forEach((l) => l());
  }

  async refresh(): Promise<void> {
    const items = await this.api.fetch();
    const seen = new Set<string>();
    this.items = items
      .filter((i) => i && typeof i.id === 'string' && !seen.has(i.id) && (seen.add(i.id), true))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    this.changed();
  }

  all(): readonly InboxItem[] {
    return this.items;
  }

  notices(accept: (kind: string) => boolean = () => true): InboxItem[] {
    return this.items.filter((i) => NOTICE_KINDS.includes(i.kind) && accept(i.kind));
  }

  nextNotice(accept?: (kind: string) => boolean): InboxItem | null {
    return this.notices(accept)[0] ?? null;
  }

  find(deepLink: string): InboxItem | undefined {
    return this.items.find((i) => i.deepLink === deepLink);
  }

  unreadOther(accept?: (kind: string) => boolean): number {
    return this.notices(accept).filter((i) => i.kind !== 'chat_reply').length;
  }

  unreadChatConversations(): string[] {
    const ids = new Set<string>();
    for (const i of this.items) {
      if (i.kind !== 'chat_reply') continue;
      const id = conversationIdOf(i);
      if (id) ids.add(id);
    }
    return Array.from(ids);
  }

  markSeen(ids: string[]): Promise<void> {
    const set = new Set(ids);
    const removed = this.items.filter((i) => set.has(i.id));
    if (!removed.length) return Promise.resolve();
    this.items = this.items.filter((i) => !set.has(i.id));
    this.changed();
    return this.api.seen(removed.map((i) => i.id)).catch(() => undefined);
  }

  markLinkSeen(deepLink: string): Promise<void> {
    const link = parseDeepLink(deepLink);
    if (!link) return Promise.resolve();
    const ids = this.items
      .filter((i) => {
        const other = parseDeepLink(i.deepLink);
        return other !== null && other.type === link.type && other.id === link.id;
      })
      .map((i) => i.id);
    return this.markSeen(ids);
  }

  dropChat(conversationId: string): void {
    const before = this.items.length;
    this.items = this.items.filter((i) => !(i.kind === 'chat_reply' && conversationIdOf(i) === conversationId));
    if (this.items.length !== before) this.changed();
  }

  clear(): void {
    this.items = [];
    this.changed();
  }
}
