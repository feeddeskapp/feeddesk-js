import type { ChatAttachment, ChatMessage, Conversation, MessagePage } from '../types';

export type DeliveryState = 'sending' | 'failed';

export interface ThreadMessage extends ChatMessage {
  local?: DeliveryState;
}

let localSeq = 0;
export const isLocalId = (id: string) => id.startsWith('local-');

const time = (m: ChatMessage) => {
  const t = Date.parse(m.createdAt);
  return Number.isFinite(t) ? t : 0;
};

function compare(a: ThreadMessage, b: ThreadMessage): number {
  if (Boolean(a.local) !== Boolean(b.local)) return a.local ? 1 : -1;
  return time(a) - time(b) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

const sameContent = (a: ChatMessage, b: ChatMessage) =>
  (a.body ?? '').trim() === (b.body ?? '').trim() && a.attachments.length === b.attachments.length;

export class MessageStore {
  messages: ThreadMessage[] = [];
  hasMore = false;
  nextBefore: string | null = null;
  loaded = false;
  private readonly absorbed = new Map<string, string>();

  constructor(readonly conversationId: string) {}

  applyPage(page: MessagePage, older: boolean): void {
    for (const m of page.items ?? []) this.upsert(m);
    if (older || !this.loaded) {
      this.hasMore = Boolean(page.hasMore);
      this.nextBefore = page.nextBefore ?? (page.items?.[0]?.id ?? null);
    }
    this.loaded = true;
  }

  has(id: string): boolean {
    return this.messages.some((m) => m.id === id);
  }

  upsert(message: ChatMessage): boolean {
    if (!message || typeof message.id !== 'string') return false;
    const normalized: ThreadMessage = { ...message, attachments: message.attachments ?? [] };
    const index = this.messages.findIndex((m) => m.id === message.id);
    if (index >= 0) {
      const prev = this.messages[index]!;
      this.messages[index] = { ...normalized, readAt: normalized.readAt ?? prev.readAt };
      return false;
    }
    if (normalized.sender === 'end_user') {
      const pending = this.messages.find((m) => m.local === 'sending' && !this.absorbed.has(m.id) && sameContent(m, normalized));
      if (pending) {
        this.absorbed.set(pending.id, normalized.id);
        this.messages = this.messages.filter((m) => m !== pending);
      }
    }
    this.messages.push(normalized);
    this.messages.sort(compare);
    return true;
  }

  addPending(body: string, attachments: ChatAttachment[] = []): ThreadMessage {
    const message: ThreadMessage = {
      id: `local-${++localSeq}`,
      conversationId: this.conversationId,
      sender: 'end_user',
      kind: 'text',
      body: body || null,
      payload: null,
      createdAt: new Date().toISOString(),
      readAt: null,
      senderName: null,
      attachments,
      local: 'sending',
    };
    this.messages.push(message);
    this.messages.sort(compare);
    return message;
  }

  confirm(localId: string, message: ChatMessage): void {
    this.messages = this.messages.filter((m) => m.id !== localId);
    this.absorbed.delete(localId);
    this.upsert(message);
  }

  fail(localId: string): void {
    const m = this.messages.find((x) => x.id === localId);
    if (m && !this.absorbed.has(localId)) m.local = 'failed';
  }

  retry(localId: string): ThreadMessage | null {
    const m = this.messages.find((x) => x.id === localId && x.local === 'failed');
    if (!m) return null;
    m.local = 'sending';
    return m;
  }

  remove(localId: string): void {
    this.messages = this.messages.filter((m) => m.id !== localId);
  }

  markReadUpTo(readAt: string): boolean {
    const limit = Date.parse(readAt);
    let changed = false;
    for (const m of this.messages) {
      if (m.sender !== 'end_user' || m.readAt || m.local) continue;
      if (!Number.isFinite(limit) || time(m) <= limit) {
        m.readAt = readAt;
        changed = true;
      }
    }
    return changed;
  }

  lastTeamMessage(): ThreadMessage | undefined {
    for (let i = this.messages.length - 1; i >= 0; i--) if (this.messages[i]!.sender !== 'end_user') return this.messages[i];
    return undefined;
  }
}

export class ConversationList {
  items: Conversation[] = [];
  loaded = false;

  replace(items: Conversation[]): void {
    const seen = new Set<string>();
    this.items = items.filter((c) => c && !seen.has(c.id) && (seen.add(c.id), true)).map((c) => ({ ...c, unread: Number(c.unread) || 0 }));
    this.sort();
    this.loaded = true;
  }

  get(id: string): Conversation | undefined {
    return this.items.find((c) => c.id === id);
  }

  upsert(patch: Partial<Conversation> & { id: string }): Conversation {
    const existing = this.get(patch.id);
    if (existing) {
      Object.assign(existing, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
      this.sort();
      return existing;
    }
    const created: Conversation = { status: 'open', subject: null, unread: 0, ...patch };
    this.items.push(created);
    this.sort();
    return created;
  }

  touch(message: ChatMessage, countUnread: boolean): void {
    const c = this.upsert({ id: message.conversationId, lastMessageAt: message.createdAt, lastMessagePreview: message.body ?? message.attachments?.[0]?.fileName ?? '' });
    if (countUnread && message.sender !== 'end_user') c.unread = (c.unread || 0) + 1;
  }

  totalUnread(): number {
    return this.items.reduce((sum, c) => sum + (Number(c.unread) || 0), 0);
  }

  private sort(): void {
    const t = (c: Conversation) => Date.parse(c.lastMessageAt ?? c.createdAt ?? '') || 0;
    this.items.sort((a, b) => t(b) - t(a));
  }
}
