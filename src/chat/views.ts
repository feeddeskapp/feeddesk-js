import type { Translate } from '../i18n/translator';
import type { ChatAttachment } from '../types';
import { h, svg, uid } from '../ui/dom';
import { formatDate, formatStamp } from '../ui/format';
import { ICONS } from '../ui/icons';
import type { View, ViewContext } from '../ui/view';
import { spinner } from '../ui/views/common';
import { MAX_FILE_BYTES } from '../core/files';
import { ACCEPTED_FILES, type ChatController, type ChatEvent } from './controller';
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

function aiNotice(controller: ChatController, t: Translate): HTMLElement {
  return h('p', { class: 'ainote', 'data-k': 'ai-notice', hidden: controller.status?.ai?.enabled !== true }, t('chat.ai.notice'));
}

function aiName(m: ThreadMessage, t: Translate): string {
  const persona = (m.payload as { persona?: unknown } | null)?.persona;
  if (typeof persona === 'string' && persona.trim()) return persona;
  return m.senderName || t('chat.ai.assistant');
}

interface PendingFile {
  key: string;
  name: string;
  state: 'uploading' | 'ready' | 'failed';
  attachment?: ChatAttachment;
}

const NEAR_BOTTOM = 80;

export class ChatThreadView implements View {
  readonly id = 'chat';
  readonly fill = true;
  private off: Array<() => void> = [];
  private ctx: ViewContext | null = null;
  private log: HTMLElement | null = null;
  private typingEl: HTMLElement | null = null;
  private closedEl: HTMLElement | null = null;
  private statusEl: HTMLElement | null = null;
  private noticeEl: HTMLElement | null = null;
  private handoffEl: HTMLElement | null = null;
  private handingOff = false;
  private chipsEl: HTMLElement | null = null;
  private errorEl: HTMLElement | null = null;
  private input: HTMLTextAreaElement | null = null;
  private sendBtn: HTMLButtonElement | null = null;
  private files: PendingFile[] = [];
  private draft = '';
  private typingTimer: ReturnType<typeof setTimeout> | null = null;
  private loadingOlder = false;
  private stickToBottom = true;
  private error: string | null = null;
  private seq = 0;

  constructor(
    private readonly controller: ChatController,
    private readonly host: ChatHost,
  ) {}

  title(t: Translate): string {
    return t('chat.title');
  }

  render(ctx: ViewContext): HTMLElement {
    this.unbind();
    this.ctx = ctx;
    this.stickToBottom = true;
    ensureStyles(ctx.root);
    const { t } = ctx;
    this.statusEl = statusLine(this.controller, t);
    this.log = h('div', { class: 'log', role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions', 'aria-label': t('chat.title'), tabindex: 0 });
    this.log.addEventListener('scroll', () => this.onScroll());
    this.typingEl = h('div', { class: 'typing', 'aria-live': 'polite' });
    this.closedEl = h('div', { class: 'closed', role: 'status', hidden: true }, t('chat.closed'));
    this.noticeEl = aiNotice(this.controller, t);
    this.handoffEl = h('div', { class: 'handoff', hidden: true });
    const composer = this.renderComposer(t);
    const root = h(
      'div',
      { class: 'thread', 'data-view': 'chat-thread' },
      this.statusEl,
      this.noticeEl,
      this.log,
      this.typingEl,
      this.handoffEl,
      this.closedEl,
      composer,
    );
    this.paintLog(true);
    this.pinAfterAttach();
    this.paintClosed();
    this.paintHandoff();
    this.off.push(this.controller.on((e) => this.onEvent(e)));
    void this.controller.loadStatus();
    this.controller.setActive(true);
    const loaded = this.controller.thread.loaded;
    void this.controller.loadLatest().catch(() => {
      if (!loaded) this.showError(t('error.generic'));
    });
    const doc = ctx.root.host.ownerDocument;
    const onVisible = () => {
      if (doc.visibilityState === 'visible') this.controller.markRead();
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
        if (el.value.trim()) this.controller.typing();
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
    if (this.files.some((f) => f.state === 'uploading')) return false;
    return Boolean(this.draft.trim()) || this.files.some((f) => f.state === 'ready');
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
    this.updateSend();
    try {
      await this.controller.send(body, attachments);
    } catch {
      this.showError(ctx.t(this.host.isOnline() ? 'error.generic' : 'error.offline'));
    }
  }

  private onEvent(e: ChatEvent): void {
    if (e.type === 'status') {
      const next = statusLine(this.controller, this.ctx!.t);
      this.statusEl?.replaceWith(next);
      this.statusEl = next;
      const notice = aiNotice(this.controller, this.ctx!.t);
      this.noticeEl?.replaceWith(notice);
      this.noticeEl = notice;
      this.paintHandoff();
    } else if (e.type === 'thread') {
      this.paintLog(false);
      this.paintClosed();
      this.paintHandoff();
    } else if (e.type === 'typing') {
      this.showTyping(e.from === 'ai' ? e.name || this.ctx!.t('chat.ai.assistant') : e.name);
    }
  }

  private paintHandoff(): void {
    const box = this.handoffEl;
    const t = this.ctx?.t;
    if (!box || !t) return;
    const visible = this.controller.canHandoff();
    box.hidden = !visible;
    if (!visible) {
      box.replaceChildren();
      return;
    }
    box.replaceChildren(
      h(
        'button',
        { class: 'btn sec ho', type: 'button', 'data-k': 'handoff', disabled: this.handingOff, 'aria-busy': this.handingOff ? 'true' : null, onclick: () => void this.handoff() },
        t('chat.ai.talkToHuman'),
      ),
    );
  }

  private async handoff(): Promise<void> {
    const t = this.ctx?.t;
    if (!t || this.handingOff) return;
    this.handingOff = true;
    this.paintHandoff();
    try {
      await this.controller.handoff();
      this.showError(null);
    } catch {
      this.showError(t(this.host.isOnline() ? 'error.generic' : 'error.offline'));
    } finally {
      this.handingOff = false;
      this.paintHandoff();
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
    this.closedEl.hidden = !this.controller.isClosed();
  }

  private paintLog(forceBottom: boolean): void {
    const log = this.log;
    const ctx = this.ctx;
    if (!log || !ctx) return;
    const { t } = ctx;
    const prevTop = log.scrollTop;
    const store = this.controller.thread;
    const nodes: HTMLElement[] = [];
    if (!store.loaded) {
      nodes.push(spinner(t));
    } else if (!store.messages.length) {
      nodes.push(h('div', { class: 'empty' }, h('p', null, t('chat.empty.message'))));
    } else {
      if (store.hasMore) nodes.push(spinner(t, 'more'));
      const lastMine = [...store.messages].reverse().find((m) => m.sender === 'end_user' && !m.local);
      let prevSender = '';
      let prevConversation: string | null = null;
      for (const m of store.messages) {
        const newConversation = prevConversation !== null && Boolean(m.conversationId) && m.conversationId !== prevConversation;
        if (newConversation) nodes.push(this.renderDivider(m));
        const node = this.renderMessage(m, t, newConversation || prevSender !== m.sender + (m.senderName ?? ''), m === lastMine);
        if (node) nodes.push(node);
        prevSender = m.sender + (m.senderName ?? '');
        if (m.conversationId) prevConversation = m.conversationId;
      }
    }
    log.replaceChildren(...nodes);
    for (const img of log.querySelectorAll('img')) img.addEventListener('load', () => this.keepBottom(), { once: true });
    log.scrollTop = forceBottom || this.stickToBottom ? log.scrollHeight : prevTop;
  }

  private keepBottom(): void {
    if (this.log && this.stickToBottom) this.log.scrollTop = this.log.scrollHeight;
  }

  private pinAfterAttach(): void {
    const win = this.ctx?.root.host.ownerDocument.defaultView;
    const raf = win?.requestAnimationFrame?.bind(win) ?? ((cb: FrameRequestCallback) => setTimeout(() => cb(0), 16));
    raf(() => this.keepBottom());
  }

  private renderDivider(m: ThreadMessage): HTMLElement {
    const label = formatDate(m.createdAt, this.host.locale());
    return h('div', { class: 'sep', role: 'separator', 'aria-label': label, 'data-k': 'conversation-divider' }, h('time', { datetime: m.createdAt }, label));
  }

  private renderMessage(m: ThreadMessage, t: Translate, showWho: boolean, lastMine: boolean): HTMLElement | null {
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
              void this.controller.send('', [], m).catch(() => undefined);
            },
          },
          t('action.retry'),
        ),
      );
    } else if (mine && lastMine && m.readAt) meta.push(h('span', { 'data-k': 'read' }, t('chat.read')));
    const ai = m.sender === 'ai';
    const name = mine ? t('chat.you') : ai ? aiName(m, t) : m.senderName || t('chat.team');
    const who =
      showWho || ai
        ? h('span', { class: 'who' }, name, ai ? h('span', { class: 'aib', 'data-k': 'ai-badge' }, t('chat.ai.badge')) : null)
        : h('span', { class: 'sr' }, name);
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
    if (!log) return;
    if (log.isConnected && log.clientHeight > 0) this.stickToBottom = log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_BOTTOM;
    if (this.loadingOlder || log.scrollTop > 60) return;
    if (!this.controller.thread.hasMore) return;
    this.loadingOlder = true;
    const prevHeight = log.scrollHeight;
    const prevTop = log.scrollTop;
    void this.controller
      .loadOlder()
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
    this.controller.setActive(false);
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
  if (p.event === 'ai_handoff') return m.body || t('chat.ai.handedOff');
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
