import { query } from '../api/client';
import type { ChatAttachment, ChatMessage, ChatStatus, Conversation, MessagePage } from '../types';
import { RealtimeConnection, type SocketFactory } from './realtime';
import { ConversationList, MessageStore, type ThreadMessage } from './store';
import type { ChatHost } from './types';

export type ChatEvent =
  | { type: 'conversations' }
  | { type: 'thread'; conversationId: string }
  | { type: 'typing'; conversationId: string; name: string | null }
  | { type: 'status' }
  | { type: 'connection'; connected: boolean };

export interface StartResult {
  conversationId: string;
}

const TYPING_THROTTLE = 2500;
const PAGE = 30;
export const ACCEPTED_FILES = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export class ChatController {
  readonly conversations = new ConversationList();
  readonly threads = new Map<string, MessageStore>();
  status: ChatStatus | null = null;
  private listeners: Array<(e: ChatEvent) => void> = [];
  private realtime: RealtimeConnection | null = null;
  private active: string | null = null;
  private lastTyping = new Map<string, number>();
  private readTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private statusAt = 0;
  private started = false;
  private convTask: Promise<void> | null = null;

  constructor(
    private readonly host: ChatHost,
    private readonly socketFactory: SocketFactory | null,
  ) {}

  on(listener: (e: ChatEvent) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private emit(e: ChatEvent): void {
    this.listeners.slice().forEach((l) => l(e));
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    void this.refreshConversations().catch(() => undefined);
    if (this.socketFactory) {
      this.realtime = new RealtimeConnection(this.socketFactory, `${this.host.api.baseUrl}/sdk`, this.host.key, this.host.auth, {
        onEvent: (event, payload) => this.onSocket(event, payload),
        onConnect: (resumed) => {
          this.emit({ type: 'connection', connected: true });
          if (resumed) void this.resync();
        },
        onDisconnect: () => this.emit({ type: 'connection', connected: false }),
      });
      this.realtime.start();
      this.host.win.addEventListener('online', this.onOnline);
    }
  }

  private readonly onOnline = () => this.realtime?.nudge();

  get connected(): boolean {
    return this.realtime?.connected === true;
  }

  unread(): number {
    return this.conversations.totalUnread();
  }

  private publishUnread(): void {
    this.host.onUnread(this.unread());
  }

  thread(conversationId: string): MessageStore {
    let store = this.threads.get(conversationId);
    if (!store) {
      store = new MessageStore(conversationId);
      this.threads.set(conversationId, store);
    }
    return store;
  }

  async loadStatus(force = false): Promise<ChatStatus | null> {
    if (!force && this.status && Date.now() - this.statusAt < 60_000) return this.status;
    try {
      this.status = await this.host.api.request<ChatStatus>('GET', '/sdk/v1/chat/status');
      this.statusAt = Date.now();
      this.emit({ type: 'status' });
    } catch {
      return this.status;
    }
    return this.status;
  }

  refreshConversations(): Promise<void> {
    this.convTask ??= this.host.api
      .request<{ items?: Conversation[] }>('GET', '/sdk/v1/conversations')
      .then((res) => {
        this.conversations.replace(res?.items ?? []);
        if (this.active) {
          const c = this.conversations.get(this.active);
          if (c) c.unread = 0;
        }
        this.emit({ type: 'conversations' });
        this.publishUnread();
      })
      .finally(() => {
        this.convTask = null;
      });
    return this.convTask;
  }

  async loadLatest(conversationId: string): Promise<void> {
    const page = await this.fetchPage(conversationId, null);
    this.thread(conversationId).applyPage(page, false);
    this.emit({ type: 'thread', conversationId });
  }

  async loadOlder(conversationId: string): Promise<boolean> {
    const store = this.thread(conversationId);
    if (!store.hasMore || !store.nextBefore) return false;
    const page = await this.fetchPage(conversationId, store.nextBefore);
    store.applyPage(page, true);
    this.emit({ type: 'thread', conversationId });
    return true;
  }

  private fetchPage(conversationId: string, before: string | null): Promise<MessagePage> {
    return this.host.api.request<MessagePage>(
      'GET',
      `/sdk/v1/conversations/${encodeURIComponent(conversationId)}/messages${query({ before, limit: PAGE })}`,
    );
  }

  async upload(file: File): Promise<ChatAttachment> {
    const form = new FormData();
    form.append('file', file, file.name || 'file');
    form.append('kind', file.type === 'application/pdf' ? 'file' : 'image');
    const res = await this.host.api.request<{ id: string; url: string; width?: number; height?: number }>('POST', '/sdk/v1/attachments', form);
    return {
      id: res.id,
      kind: file.type === 'application/pdf' ? 'file' : 'image',
      mimeType: file.type,
      size: file.size,
      fileName: file.name || null,
      width: res.width ?? null,
      height: res.height ?? null,
      url: res.url,
    };
  }

  async startConversation(body: string, attachments: ChatAttachment[]): Promise<StartResult> {
    const res = await this.host.api.request<{ conversation: Conversation; message: ChatMessage }>('POST', '/sdk/v1/conversations', {
      message: body,
      ...(attachments.length ? { attachmentIds: attachments.map((a) => a.id) } : {}),
      context: this.host.context(),
    });
    const id = res.conversation.id;
    this.conversations.upsert({ ...res.conversation, unread: 0, lastMessageAt: res.message.createdAt, lastMessagePreview: res.message.body });
    const store = this.thread(id);
    store.upsert(res.message);
    store.loaded = true;
    this.emit({ type: 'conversations' });
    this.emit({ type: 'thread', conversationId: id });
    return { conversationId: id };
  }

  async send(conversationId: string, body: string, attachments: ChatAttachment[], retryOf?: ThreadMessage): Promise<void> {
    const store = this.thread(conversationId);
    const pending = retryOf ? store.retry(retryOf.id) ?? retryOf : store.addPending(body, attachments);
    this.emit({ type: 'thread', conversationId });
    try {
      const message = await this.host.api.request<ChatMessage>('POST', `/sdk/v1/conversations/${encodeURIComponent(conversationId)}/messages`, {
        ...(pending.body ? { body: pending.body } : {}),
        ...(pending.attachments.length ? { attachmentIds: pending.attachments.map((a) => a.id) } : {}),
      });
      store.confirm(pending.id, message);
      const c = this.conversations.get(conversationId);
      if (c?.status === 'closed') c.status = 'open';
      this.conversations.touch(message, false);
      this.emit({ type: 'conversations' });
    } catch (e) {
      store.fail(pending.id);
      throw e;
    } finally {
      this.emit({ type: 'thread', conversationId });
    }
  }

  typing(conversationId: string): void {
    const now = Date.now();
    if (now - (this.lastTyping.get(conversationId) ?? 0) < TYPING_THROTTLE) return;
    this.lastTyping.set(conversationId, now);
    this.realtime?.emit('typing', { conversationId });
  }

  setActive(conversationId: string | null): void {
    this.active = conversationId;
    if (conversationId) this.markRead(conversationId);
  }

  isActive(conversationId: string): boolean {
    return this.active === conversationId && this.host.win.document.visibilityState !== 'hidden';
  }

  markRead(conversationId: string): void {
    const c = this.conversations.get(conversationId);
    const hadUnread = (c?.unread ?? 0) > 0 || this.thread(conversationId).lastTeamMessage()?.readAt === null;
    if (c) c.unread = 0;
    this.publishUnread();
    this.host.onRead(conversationId);
    if (!hadUnread || this.readTimers.has(conversationId)) return;
    this.readTimers.set(
      conversationId,
      setTimeout(() => {
        this.readTimers.delete(conversationId);
        void this.host.api.request('POST', `/sdk/v1/conversations/${encodeURIComponent(conversationId)}/read`).catch(() => undefined);
      }, 300),
    );
  }

  private onSocket(event: string, payload: any): void {
    if (!payload || typeof payload !== 'object') return;
    switch (event) {
      case 'ready': {
        if (typeof payload.teamOnline !== 'boolean') return;
        this.status = { enabled: this.status?.enabled ?? true, businessHours: this.status?.businessHours ?? null, online: payload.teamOnline || Boolean(this.status?.businessHours && this.status.online) };
        this.statusAt = Date.now();
        this.emit({ type: 'status' });
        return;
      }
      case 'message': {
        const message = payload.message as ChatMessage | undefined;
        const conversationId = (payload.conversationId as string | undefined) ?? message?.conversationId;
        if (!message || !conversationId) return;
        const normalized = { ...message, conversationId };
        const known = this.conversations.get(conversationId);
        const event = normalized.sender === 'system' ? (normalized.payload as { event?: string } | null)?.event : undefined;
        if (event === 'closed' || event === 'reopened') this.conversations.upsert({ id: conversationId, status: event === 'closed' ? 'closed' : 'open' });
        const isNew = this.thread(conversationId).upsert(normalized);
        const visible = this.isActive(conversationId);
        if (isNew) this.conversations.touch(normalized, !visible);
        if (normalized.sender !== 'end_user') this.emit({ type: 'typing', conversationId, name: null });
        this.emit({ type: 'thread', conversationId });
        this.emit({ type: 'conversations' });
        if (visible && normalized.sender !== 'end_user') this.markRead(conversationId);
        else this.publishUnread();
        if (!known) void this.refreshConversations().catch(() => undefined);
        return;
      }
      case 'conversation': {
        if (typeof payload.id !== 'string') return;
        const visible = this.isActive(payload.id);
        this.conversations.upsert({
          id: payload.id,
          ...(typeof payload.status === 'string' ? { status: payload.status } : {}),
          ...(typeof payload.unread === 'number' ? { unread: visible ? 0 : payload.unread } : {}),
        });
        this.emit({ type: 'conversations' });
        this.emit({ type: 'thread', conversationId: payload.id });
        this.publishUnread();
        return;
      }
      case 'typing': {
        if (typeof payload.conversationId !== 'string') return;
        this.emit({ type: 'typing', conversationId: payload.conversationId, name: typeof payload.name === 'string' ? payload.name : null });
        return;
      }
      case 'read': {
        if (typeof payload.conversationId !== 'string') return;
        if (this.thread(payload.conversationId).markReadUpTo(String(payload.readAt ?? new Date().toISOString()))) {
          this.emit({ type: 'thread', conversationId: payload.conversationId });
        }
        return;
      }
    }
  }

  private async resync(): Promise<void> {
    await this.refreshConversations().catch(() => undefined);
    const ids = Array.from(this.threads.values())
      .filter((t) => t.loaded)
      .map((t) => t.conversationId);
    await Promise.all(ids.map((id) => this.loadLatest(id).catch(() => undefined)));
    if (this.active) this.markRead(this.active);
  }

  destroy(): void {
    this.realtime?.stop();
    this.realtime = null;
    this.host.win.removeEventListener('online', this.onOnline);
    this.readTimers.forEach((t) => clearTimeout(t));
    this.readTimers.clear();
    this.listeners = [];
  }
}
