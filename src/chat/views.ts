import type { Translate } from '../i18n/translator';
import { renderOfferCard } from '../retention/offer-card';
import { asOffer } from '../retention/offer-tracker';
import type { ChatAttachment, Conversation } from '../types';
import { h, svg, uid } from '../ui/dom';
import { formatStamp } from '../ui/format';
import { ICONS } from '../ui/icons';
import type { View, ViewContext } from '../ui/view';
import { spinner, unreadBadge } from '../ui/views/common';
import { ACCEPTED_FILES, MAX_FILE_BYTES, type ChatController, type ChatEvent } from './controller';
import type { ThreadMessage } from './store';
import { CHAT_STYLES } from './styles';
import type { ChatHost } from './types';

function ensureStyles(root: ShadowRoot): void {
  if (root.querySelector('style[data-fd-chat]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-fd-chat', '');
  style.textContent = CHAT_STYLES;
  root.append(style);
}

function statusLine(controller: ChatController, t: Translate): HTMLElement {
  const online = controller.status?.online === true;
  const el = h('p', { class: `cstat${online ? ' on' : ''}`, 'data-k': 'status' }, h('i', { 'aria-hidden': 'true' }));
  el.append(controller.status ? t(online ? 'chat.subtitle.online' : 'chat.subtitle.offline') : ' ');
  return el;
}

export interface ChatViewFactory {
  thread(conversationId: string | null): View;
}

export class ChatHomeView implements View {
  readonly id = 'chat';
  private off: Array<() => void> = [];
  private ctx: ViewContext | null = null;
  private root: HTMLElement | null = null;

  constructor(
    private readonly controller: ChatController,
    private readonly host: ChatHost,
    private readonly views: ChatViewFactory,
  ) {}

  title(t: Translate): string {
    return t('chat.title');
  }

  render(ctx: ViewContext): HTMLElement {
    this.unbind();
    this.ctx = ctx;
    ensureStyles(ctx.root);
    this.root = h('div', { 'data-view': 'chat-home' });
    this.paint();
    this.off.push(
      this.controller.on((e: ChatEvent) => {
        if (e.type === 'conversations' || e.type === 'status') this.paint();
      }),
    );
    void this.controller.loadStatus();
    void this.controller.refreshConversations().catch(() => undefined);
    return this.root;
  }

  private paint(): void {
    const ctx = this.ctx;
    const root = this.root;
    if (!ctx || !root) return;
    const { t } = ctx;
    const focusedId = ctx.root.activeElement?.getAttribute('data-conv');
    const items = this.controller.conversations.items;
    const children: HTMLElement[] = [
      statusLine(this.controller, t),
      h(
        'button',
        { class: 'btn', type: 'button', 'data-k': 'new', onclick: () => ctx.navigate(this.views.thread(null)) },
        svg(ICONS.plus),
        h('span', null, t('chat.new')),
      ),
    ];
    if (!this.controller.conversations.loaded) {
      children.push(spinner(t));
    } else if (!items.length) {
      children.push(h('div', { class: 'empty' }, h('strong', null, t('chat.empty.title')), h('p', null, t('chat.empty.message'))));
    } else {
      children.push(h('ul', { class: 'convs', 'aria-label': t('chat.title') }, ...items.map((c) => h('li', null, this.row(c, t)))));
    }
    root.replaceChildren(...children);
    if (focusedId) root.querySelector<HTMLElement>(`[data-conv="${focusedId}"]`)?.focus();
  }

  private row(c: Conversation, t: Translate): HTMLElement {
    const ctx = this.ctx!;
    const title = c.subject || c.lastMessagePreview || t('chat.title');
    const btn = h(
      'button',
      { class: `conv${c.unread ? ' unread' : ''}`, type: 'button', 'data-conv': c.id, onclick: () => ctx.navigate(this.views.thread(c.id)) },
      h(
        'span',
        { class: 'tx' },
        h('strong', null, title),
        c.subject && c.lastMessagePreview ? h('span', { class: 'pv' }, c.lastMessagePreview) : null,
      ),
      h(
        'span',
        null,
        h('time', { datetime: c.lastMessageAt ?? '' }, formatStamp(c.lastMessageAt, this.host.locale())),
        c.unread ? unreadBadge(t, c.unread, 'cnt') : null,
      ),
    );
    return btn;
  }

  private unbind(): void {
    this.off.splice(0).forEach((f) => f());
  }

  destroy(): void {
    this.unbind();
    this.ctx = null;
    this.root = null;
  }
}

interface PendingFile {
  key: string;
  name: string;
  state: 'uploading' | 'ready' | 'failed';
  attachment?: ChatAttachment;
}

const NEAR_BOTTOM = 80;

export class ChatThreadView implements View {
  readonly fill = true;
  private off: Array<() => void> = [];
  private ctx: ViewContext | null = null;
  private log: HTMLElement | null = null;
  private typingEl: HTMLElement | null = null;
  private closedEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private chipsEl: HTMLElement | null = null;
  private errorEl: HTMLElement | null = null;
  private input: HTMLTextAreaElement | null = null;
  private sendBtn: HTMLButtonElement | null = null;
  private files: PendingFile[] = [];
  private draft = '';
  private typingTimer: ReturnType<typeof setTimeout> | null = null;
  private loadingOlder = false;
  private starting = false;
  private error: string | null = null;
  private seq = 0;

  constructor(
    private conversationId: string | null,
    private readonly controller: ChatController,
    private readonly host: ChatHost,
  ) {}

  get id(): string {
    return this.conversationId ? `chat:${this.conversationId}` : 'chat:new';
  }

  title(t: Translate): string {
    const c = this.conversationId ? this.controller.conversations.get(this.conversationId) : undefined;
    return c?.subject || t('chat.title');
  }

  render(ctx: ViewContext): HTMLElement {
    this.unbind();
    this.ctx = ctx;
    ensureStyles(ctx.root);
    const { t } = ctx;
    this.statusEl = statusLine(this.controller, t);
    this.log = h('div', { class: 'log', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', 'aria-label': t('chat.title'), tabindex: 0 });
    this.log.addEventListener('scroll', () => this.onScroll());
    this.typingEl = h('div', { class: 'typing', 'aria-live': 'polite' });
    this.closedEl = h('div', { class: 'closed', role: 'status', hidden: true }, t('chat.closed'));
    const composer = this.renderComposer(t);
    const root = h('div', { class: 'thread', 'data-view': 'chat-thread' }, this.statusEl, this.log, this.typingEl, this.closedEl, composer);
    this.paintLog(true);
    this.paintClosed();
    this.off.push(this.controller.on((e) => this.onEvent(e)));
    void this.controller.loadStatus();
    if (this.conversationId) {
      const id = this.conversationId;
      this.controller.setActive(id);
      const store = this.controller.thread(id);
      if (!store.loaded) void this.controller.loadLatest(id).catch(() => this.showError(t('error.generic')));
      else void this.controller.loadLatest(id).catch(() => undefined);
      if (!this.controller.conversations.loaded) void this.controller.refreshConversations().catch(() => undefined);
    }
    const doc = ctx.root.host.ownerDocument;
    const onVisible = () => {
      if (doc.visibilityState === 'visible' && this.conversationId) this.controller.markRead(this.conversationId);
    };
    doc.addEventListener('visibilitychange', onVisible);
    this.off.push(() => doc.removeEventListener('visibilitychange', onVisible));
    return root;
  }

  private renderComposer(t: Translate): HTMLElement {
    const fileInput = h('input', {
      type: 'file',
      accept: ACCEPTED_FILES.join(','),
      multiple: true,
      hidden: true,
      tabindex: -1,
      'aria-hidden': 'true',
      onchange: (e: Event) => {
        const el = e.target as HTMLInputElement;
        const list = Array.from(el.files ?? []);
        el.value = '';
        list.forEach((f) => void this.addFile(f));
      },
    });
    const attach = h('button', { class: 'ib', type: 'button', 'data-k': 'attach', 'aria-label': t('chat.attach'), title: t('chat.attach'), onclick: () => fileInput.click() });
    attach.append(svg(ICONS.attach));
    const inputId = uid('fd-c');
    this.input = h('textarea', {
      id: inputId,
      class: 'in',
      rows: 1,
      maxlength: 5000,
      'data-k': 'composer',
      'data-autofocus': true,
      'aria-label': t('chat.placeholder'),
      placeholder: t('chat.placeholder'),
      oninput: (e: Event) => {
        const el = e.target as HTMLTextAreaElement;
        this.draft = el.value;
        this.autosize();
        this.updateSend();
        if (this.conversationId && el.value.trim()) this.controller.typing(this.conversationId);
      },
      onkeydown: (e: Event) => {
        const k = e as KeyboardEvent;
        if (k.key === 'Enter' && !k.shiftKey && !k.isComposing) {
          e.preventDefault();
          void this.submit();
        }
      },
    });
    this.input.value = this.draft;
    this.sendBtn = h('button', { class: 'send', type: 'submit', 'data-k': 'send', 'aria-label': t('action.send'), title: t('action.send') });
    this.sendBtn.append(svg(ICONS.send, 'ic flip'));
    this.chipsEl = h('div', { class: 'chips' });
    this.errorEl = h('div', { class: 'err', role: 'alert', hidden: true });
    this.paintChips();
    this.updateSend();
    return h(
      'form',
      { class: 'composer', novalidate: true, onsubmit: (e: Event) => (e.preventDefault(), void this.submit()) },
      this.chipsEl,
      this.errorEl,
      h('div', { class: 'row' }, attach, fileInput, this.input, this.sendBtn),
    );
  }

  private autosize(): void {
    const el = this.input;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight) el.style.height = `${Math.min(140, el.scrollHeight + 2)}px`;
    el.style.overflowY = el.scrollHeight > 140 ? 'auto' : 'hidden';
  }

  private canSend(): boolean {
    if (this.starting || this.files.some((f) => f.state === 'uploading')) return false;
    const text = this.draft.trim();
    const ready = this.files.some((f) => f.state === 'ready');
    return this.conversationId ? Boolean(text) || ready : Boolean(text);
  }

  private updateSend(): void {
    if (this.sendBtn) this.sendBtn.disabled = !this.canSend();
  }

  private showError(message: string | null): void {
    this.error = message;
    if (!this.errorEl) return;
    this.errorEl.textContent = message ?? '';
    this.errorEl.hidden = !message;
  }

  private async addFile(file: File): Promise<void> {
    const t = this.ctx?.t;
    if (!t) return;
    const entry: PendingFile = { key: `f${++this.seq}`, name: file.name || 'file', state: 'uploading' };
    if (!ACCEPTED_FILES.includes(file.type) || file.size > MAX_FILE_BYTES) {
      entry.state = 'failed';
      this.files.push(entry);
      this.paintChips();
      this.showError(t('chat.attachmentFailed'));
      return;
    }
    this.files.push(entry);
    this.paintChips();
    this.updateSend();
    try {
      entry.attachment = await this.controller.upload(file);
      entry.state = 'ready';
      if (this.error === t('chat.attachmentFailed')) this.showError(null);
    } catch {
      entry.state = 'failed';
      this.showError(t('chat.attachmentFailed'));
    }
    this.paintChips();
    this.updateSend();
  }

  private paintChips(): void {
    const box = this.chipsEl;
    const t = this.ctx?.t;
    if (!box || !t) return;
    box.hidden = this.files.length === 0;
    box.replaceChildren(
      ...this.files.map((f) => {
        const remove = h('button', {
          class: 'ib',
          type: 'button',
          'aria-label': `${t('screenshot.remove')}: ${f.name}`,
          onclick: () => {
            this.files = this.files.filter((x) => x !== f);
            this.paintChips();
            this.updateSend();
            this.input?.focus();
          },
        });
        remove.append(svg(ICONS.close));
        return h(
          'span',
          { class: `chip${f.state === 'uploading' ? ' busy' : f.state === 'failed' ? ' err' : ''}`, 'aria-busy': f.state === 'uploading' ? 'true' : null },
          h('span', null, f.name),
          remove,
        );
      }),
    );
  }

  private async submit(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || !this.canSend()) return;
    const body = this.draft.trim();
    const attachments = this.files.filter((f) => f.state === 'ready').map((f) => f.attachment!);
    this.draft = '';
    this.files = [];
    if (this.input) {
      this.input.value = '';
      this.autosize();
    }
    this.paintChips();
    this.showError(null);
    if (!this.conversationId) {
      this.starting = true;
      this.updateSend();
      try {
        const { conversationId } = await this.controller.startConversation(body, attachments);
        this.conversationId = conversationId;
        this.controller.setActive(conversationId);
        this.paintLog(true);
      } catch {
        this.draft = body;
        if (this.input) this.input.value = body;
        this.showError(ctx.t(this.host.isOnline() ? 'error.generic' : 'error.offline'));
      } finally {
        this.starting = false;
        this.updateSend();
      }
      return;
    }
    try {
      await this.controller.send(this.conversationId, body, attachments);
    } catch {
      this.showError(ctx.t(this.host.isOnline() ? 'error.generic' : 'error.offline'));
    }
  }

  private onEvent(e: ChatEvent): void {
    const id = this.conversationId;
    if (e.type === 'status') {
      const next = statusLine(this.controller, this.ctx!.t);
      this.statusEl?.replaceWith(next);
      this.statusEl = next;
      return;
    }
    if (!id) return;
    if (e.type === 'thread' && e.conversationId === id) {
      this.paintLog(false);
      this.paintClosed();
    } else if (e.type === 'conversations') {
      this.paintClosed();
    } else if (e.type === 'typing' && e.conversationId === id) {
      this.showTyping(e.name);
    }
  }

  private showTyping(name: string | null | undefined): void {
    const el = this.typingEl;
    const t = this.ctx?.t;
    if (!el || !t) return;
    if (this.typingTimer) clearTimeout(this.typingTimer);
    this.typingTimer = null;
    if (name === null && el.textContent === '') return;
    if (name === null) {
      el.textContent = '';
      return;
    }
    el.textContent = name ? t('chat.typing', { name }) : t('chat.typingTeam');
    this.typingTimer = setTimeout(() => {
      el.textContent = '';
      this.typingTimer = null;
    }, 5000);
  }

  private paintClosed(): void {
    if (!this.closedEl) return;
    const c = this.conversationId ? this.controller.conversations.get(this.conversationId) : undefined;
    this.closedEl.hidden = c?.status !== 'closed';
  }

  private paintLog(forceBottom: boolean): void {
    const log = this.log;
    const ctx = this.ctx;
    if (!log || !ctx) return;
    const { t } = ctx;
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_BOTTOM;
    const prevTop = log.scrollTop;
    const store = this.conversationId ? this.controller.thread(this.conversationId) : null;
    const nodes: HTMLElement[] = [];
    if (!store || (store.loaded && !store.messages.length)) {
      nodes.push(h('div', { class: 'empty' }, h('p', null, t('chat.empty.message'))));
    } else if (!store.loaded) {
      nodes.push(spinner(t));
    } else {
      if (store.hasMore) nodes.push(spinner(t, 'more'));
      const lastMine = [...store.messages].reverse().find((m) => m.sender === 'end_user' && !m.local);
      let prevSender = '';
      for (const m of store.messages) {
        const node = this.renderMessage(m, t, prevSender !== m.sender + (m.senderName ?? ''), m === lastMine);
        if (node) nodes.push(node);
        prevSender = m.sender + (m.senderName ?? '');
      }
    }
    log.replaceChildren(...nodes);
    log.scrollTop = forceBottom || nearBottom ? log.scrollHeight : prevTop;
  }

  private renderMessage(m: ThreadMessage, t: Translate, showWho: boolean, lastMine: boolean): HTMLElement | null {
    const offer = m.kind === 'offer' ? asOffer(m.payload) : null;
    if (offer) {
      return h(
        'div',
        { class: 'msg', 'data-msg': m.id },
        h('span', { class: 'who' }, m.senderName || t('chat.team')),
        renderOfferCard(offer, t, this.host.offers, { announce: (msg) => this.ctx?.announce(msg) }),
      );
    }
    if (m.sender === 'system' || m.kind === 'system') {
      const text = systemText(m, t);
      return text ? h('div', { class: 'sys', 'data-msg': m.id }, text) : null;
    }
    const mine = m.sender === 'end_user';
    const meta: Array<HTMLElement | string> = [h('time', { datetime: m.createdAt }, formatStamp(m.createdAt, this.host.locale()))];
    if (m.local === 'sending') meta.push(t('action.sending'));
    else if (m.local === 'failed') {
      meta.push(
        h(
          'button',
          {
            class: 'lnk',
            type: 'button',
            'data-k': 'retry',
            onclick: () => {
              if (this.conversationId) void this.controller.send(this.conversationId, '', [], m).catch(() => undefined);
            },
          },
          t('action.retry'),
        ),
      );
    } else if (mine && lastMine && m.readAt) meta.push(h('span', { 'data-k': 'read' }, t('chat.read')));
    const who = showWho ? h('span', { class: 'who' }, mine ? t('chat.you') : m.senderName || t('chat.team')) : h('span', { class: 'sr' }, mine ? t('chat.you') : m.senderName || t('chat.team'));
    return h(
      'div',
      { class: `msg${mine ? ' me' : ''}${m.local === 'failed' ? ' failed' : ''}`, 'data-msg': m.id },
      who,
      m.body ? h('div', { class: 'bub' }, m.body) : null,
      m.attachments.length ? h('div', { class: 'att' }, ...m.attachments.map((a) => renderAttachment(a))) : null,
      mine ? null : this.renderActions(m, t),
      h('div', { class: 'meta' }, ...meta),
    );
  }

  private renderActions(m: ThreadMessage, t: Translate): HTMLElement | null {
    const targets = chatActionTargets(m).filter((target) => this.host.canOpenSection(target));
    if (!targets.length) return null;
    return h(
      'div',
      { class: 'acts' },
      ...targets.map((target) =>
        h(
          'button',
          { class: 'act', type: 'button', 'data-k': 'action', 'data-target': target, onclick: () => this.host.openSection(target) },
          svg(ACTION_ICONS[target]),
          h('span', null, t(actionLabelKey(target))),
          svg(ICONS.next, 'ic flip'),
        ),
      ),
    );
  }

  private onScroll(): void {
    const log = this.log;
    const id = this.conversationId;
    if (!log || !id || this.loadingOlder || log.scrollTop > 60) return;
    const store = this.controller.thread(id);
    if (!store.hasMore) return;
    this.loadingOlder = true;
    const prevHeight = log.scrollHeight;
    const prevTop = log.scrollTop;
    void this.controller
      .loadOlder(id)
      .catch(() => false)
      .then(() => {
        this.loadingOlder = false;
        if (this.log) this.log.scrollTop = prevTop + (this.log.scrollHeight - prevHeight);
      });
  }

  private unbind(): void {
    this.off.splice(0).forEach((f) => f());
    if (this.typingTimer) clearTimeout(this.typingTimer);
    this.typingTimer = null;
  }

  destroy(): void {
    this.unbind();
    if (this.conversationId) this.controller.setActive(null);
    this.ctx = null;
  }
}

type ChatActionTarget = 'feedback' | 'bug' | 'feature' | 'board' | 'roadmap' | 'changelog';

const ACTION_ICONS: Record<ChatActionTarget, string> = {
  feedback: ICONS.general,
  bug: ICONS.bug,
  feature: ICONS.feature,
  board: ICONS.up,
  roadmap: ICONS.roadmap,
  changelog: ICONS.star,
};

function actionLabelKey(target: ChatActionTarget): string {
  return target === 'bug' || target === 'feature' ? `type.${target}.title` : `tab.${target}`;
}

export function chatActionTargets(m: Pick<ThreadMessage, 'kind' | 'sender' | 'payload'>): ChatActionTarget[] {
  if (m.kind !== 'text' || m.sender !== 'team') return [];
  const actions = (m.payload as { actions?: unknown } | null)?.actions;
  if (!Array.isArray(actions)) return [];
  const targets: ChatActionTarget[] = [];
  for (const a of actions) {
    const target = (a as { type?: unknown; target?: unknown } | null)?.target;
    if ((a as { type?: unknown } | null)?.type !== 'open' || typeof target !== 'string' || !Object.prototype.hasOwnProperty.call(ACTION_ICONS, target)) continue;
    if (!targets.includes(target as ChatActionTarget)) targets.push(target as ChatActionTarget);
  }
  return targets;
}

function systemText(m: ThreadMessage, t: Translate): string {
  const p = m.payload ?? {};
  if (p.event === 'converted') return t(p.type === 'bug' ? 'chat.converted.bug' : 'chat.converted.feature');
  if (p.event === 'closed' || p.status === 'closed') return t('chat.closed');
  if (p.event === 'reopened') return t('chat.reopened');
  return m.body ?? '';
}

function renderAttachment(a: ChatAttachment): HTMLElement {
  const name = a.fileName || a.mimeType;
  if (a.mimeType.startsWith('image/')) {
    return h('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer' }, h('img', { src: a.url, alt: name, loading: 'lazy', width: a.width ?? null, height: a.height ?? null }));
  }
  const link = h('a', { class: 'file', href: a.url, target: '_blank', rel: 'noopener noreferrer' }, svg(ICONS.file), h('span', null, name));
  return link;
}
