import { query } from '../api/client';
import { ACCEPTED_IMAGES } from '../core/files';
import type { ChatAiStatus, ChatAttachment, ChatMessage, ChatStatus, MessagePage } from '../types';
import { RealtimeConnection, type SocketFactory } from './realtime';
import { MessageStore, type ThreadMessage } from './store';
import type { ChatHost } from './types';

export type ChatEvent =
  | { type: 'thread' }
  | { type: 'typing'; name: string | null; from?: 'team' | 'ai' }
  | { type: 'status' }
  | { type: 'connection'; connected: boolean };

const TYPING_THROTTLE = 2500;
const PAGE = 30;
export const ACCEPTED_FILES = [...ACCEPTED_IMAGES, 'application/pdf'];

export function parseAiStatus(raw: unknown): ChatAiStatus | null {
  if (!raw || typeof raw !== 'object') return null;
  const ai = raw as { enabled?: unknown; personaName?: unknown };
  return { enabled: ai.enabled === true, personaName: typeof ai.personaName === 'string' && ai.personaName.trim() ? ai.personaName : null };
}

export class ChatController {
  readonly thread = new MessageStore();
  status: ChatStatus | null = null;
  private readonly statuses = new Map<string, string>();
  private readonly handedOff = new Set<string>();
  private unreadCount = 0;
  private listeners: Array<(e: ChatEvent) => void> = [];
  private realtime: RealtimeConnection | null = null;
  private active = false;
  private lastTyping = 0;
  private readTimer: ReturnType<typeof setTimeout> | null = null;
  private statusAt = 0;
  private started = false;
  private latestTask: Promise<void> | null = null;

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
    void this.loadLatest().catch(() => undefined);
    if (this.socketFactory) {
      this.realtime = new RealtimeConnection(this.socketFactory, `${this.host.api.baseUrl}/sdk`, this.host.key, this.host.auth, {
        onEvent: (event, payload) => this.onSocket(event, payload),
        onConnect: (resumed) => {
          this.emit({ type: 'connection', connected: true });
          if (resumed) void this.loadLatest().catch(() => undefined);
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
    return this.unreadCount;
  }

  private setUnread(n: number): void {
    this.unreadCount = Math.max(0, n);
    this.host.onUnread(this.unreadCount);
  }

  isClosed(): boolean {
    const id = this.thread.latestConversationId();
    return id !== null && this.statuses.get(id) === 'closed';
  }

  async loadStatus(force = false): Promise<ChatStatus | null> {
    if (!force && this.status && Date.now() - this.statusAt < 60_000) return this.status;
    try {
      const status = await this.host.api.request<ChatStatus>('GET', '/sdk/v1/chat/status');
      this.status = { ...status, ai: parseAiStatus(status?.ai) };
      this.statusAt = Date.now();
      this.emit({ type: 'status' });
    } catch {
      return this.status;
    }
    return this.status;
  }

  loadLatest(): Promise<void> {
    this.latestTask ??= this.fetchPage(null)
      .then((page) => {
        this.thread.applyPage(page, false);
        (page.items ?? []).forEach((m) => this.trackStatus(m));
        this.emit({ type: 'thread' });
        this.unreadCount = Number(page.unread) || 0;
        if (this.isActive()) this.markRead();
        else this.setUnread(this.unreadCount);
      })
      .finally(() => {
        this.latestTask = null;
      });
    return this.latestTask;
  }

  async loadOlder(): Promise<boolean> {
    const store = this.thread;
    if (!store.hasMore || !store.nextBefore) return false;
    const page = await this.fetchPage(store.nextBefore);
    store.applyPage(page, true);
    this.emit({ type: 'thread' });
    return true;
  }

  private fetchPage(before: string | null): Promise<MessagePage> {
    return this.host.api.request<MessagePage>('GET', `/sdk/v1/chat/messages${query({ before, limit: PAGE })}`);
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

  async send(body: string, attachments: ChatAttachment[], retryOf?: ThreadMessage): Promise<void> {
    const store = this.thread;
    const pending = retryOf ? store.retry(retryOf.id) ?? retryOf : store.addPending(body, attachments);
    this.emit({ type: 'thread' });
    try {
      const message = await this.host.api.request<ChatMessage>('POST', '/sdk/v1/chat/messages', {
        ...(pending.body ? { body: pending.body } : {}),
        ...(pending.attachments.length ? { attachmentIds: pending.attachments.map((a) => a.id) } : {}),
        context: this.host.context(),
        logs: this.host.logs(),
      });
      store.confirm(pending.id, message);
      if (message.conversationId) this.statuses.set(message.conversationId, 'open');
    } catch (e) {
      store.fail(pending.id);
      throw e;
    } finally {
      this.emit({ type: 'thread' });
    }
  }

  typing(): void {
    const now = Date.now();
    if (now - this.lastTyping < TYPING_THROTTLE) return;
    this.lastTyping = now;
    this.realtime?.emit('typing', {});
  }

  setActive(active: boolean): void {
    this.active = active;
    if (active) this.markRead();
  }

  isActive(): boolean {
    return this.active && this.host.win.document.visibilityState !== 'hidden';
  }

  markRead(): void {
    const hadUnread = this.unreadCount > 0 || this.thread.lastTeamMessage()?.readAt === null;
    this.setUnread(0);
    this.host.onRead();
    if (!hadUnread || this.readTimer) return;
    this.readTimer = setTimeout(() => {
      this.readTimer = null;
      void this.host.api.request('POST', '/sdk/v1/chat/read').catch(() => undefined);
    }, 300);
  }

  canHandoff(): boolean {
    if (this.status?.ai?.enabled !== true) return false;
    const id = this.thread.latestConversationId();
    if (!id || this.handedOff.has(id)) return false;
    return this.thread.messages.some((m) => m.conversationId === id && m.sender === 'ai');
  }

  async handoff(): Promise<boolean> {
    const id = this.thread.latestConversationId();
    const res = await this.host.api.request<{ ok: boolean; handedOff: boolean }>('POST', '/sdk/v1/chat/handoff');
    if (id) this.handedOff.add(id);
    this.emit({ type: 'thread' });
    return res?.handedOff === true;
  }

  private trackStatus(message: ChatMessage): void {
    if (message.sender !== 'system' && message.kind !== 'system') return;
    const event = (message.payload as { event?: string } | null)?.event;
    if (event === 'ai_handoff') this.handedOff.add(message.conversationId);
    if (event === 'closed' || event === 'reopened') this.statuses.set(message.conversationId, event === 'closed' ? 'closed' : 'open');
  }

  private onSocket(event: string, payload: any): void {
    if (!payload || typeof payload !== 'object') return;
    switch (event) {
      case 'ready': {
        if (typeof payload.teamOnline !== 'boolean') return;
        this.status = {
          enabled: this.status?.enabled ?? true,
          businessHours: this.status?.businessHours ?? null,
          online: payload.teamOnline || Boolean(this.status?.businessHours && this.status.online),
          ai: this.status?.ai ?? null,
        };
        this.statusAt = Date.now();
        this.emit({ type: 'status' });
        return;
      }
      case 'message': {
        const message = payload.message as ChatMessage | undefined;
        const conversationId = (payload.conversationId as string | undefined) ?? message?.conversationId;
        if (!message || !conversationId) return;
        const normalized = { ...message, conversationId };
        this.trackStatus(normalized);
        const isNew = this.thread.upsert(normalized);
        const visible = this.isActive();
        if (normalized.sender !== 'end_user') this.emit({ type: 'typing', name: null });
        this.emit({ type: 'thread' });
        if (visible && normalized.sender !== 'end_user') this.markRead();
        else if (isNew && normalized.sender !== 'end_user') this.setUnread(this.unreadCount + 1);
        return;
      }
      case 'conversation': {
        if (typeof payload.id !== 'string') return;
        if (typeof payload.status === 'string') this.statuses.set(payload.id, payload.status);
        if (typeof payload.unread === 'number' && !this.isActive() && payload.unread > this.unreadCount) this.setUnread(payload.unread);
        this.emit({ type: 'thread' });
        return;
      }
      case 'typing': {
        const from = payload.from === 'ai' || payload.from === 'team' ? payload.from : undefined;
        this.emit({ type: 'typing', name: typeof payload.name === 'string' ? payload.name : null, ...(from ? { from } : {}) });
        return;
      }
      case 'read': {
        const conversationId = typeof payload.conversationId === 'string' ? payload.conversationId : undefined;
        if (this.thread.markReadUpTo(String(payload.readAt ?? new Date().toISOString()), conversationId)) this.emit({ type: 'thread' });
        return;
      }
    }
  }

  destroy(): void {
    this.realtime?.stop();
    this.realtime = null;
    this.host.win.removeEventListener('online', this.onOnline);
    if (this.readTimer) clearTimeout(this.readTimer);
    this.readTimer = null;
    this.listeners = [];
  }
}
