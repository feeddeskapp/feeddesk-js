import { FeedDeskApiError } from '../../api/errors';
import type { FeedbackDraft } from '../../core/feedback';
import { ACCEPTED_IMAGES, MAX_FILE_BYTES } from '../../core/files';
import type { Translate } from '../../i18n/translator';
import { encodeImage } from '../../screenshot/encode';
import type { AnnotationResult, ScreenshotModule } from '../../screenshot/types';
import type { FeedbackType } from '../../types';
import { h, svg, uid } from '../dom';
import { ICONS } from '../icons';
import type { View, ViewContext } from '../view';
import { AnnotateView } from './annotate';
import { SuccessView } from './success';

export interface FeedbackFormDeps {
  emailKnown(): boolean;
  isOnline(): boolean;
  submit(draft: FeedbackDraft): Promise<void>;
  loadScreenshot(): Promise<ScreenshotModule>;
  capture(ctx: ViewContext, module: ScreenshotModule): Promise<HTMLCanvasElement>;
}

export interface FeedbackFormOptions {
  onSubmitted?(ctx: ViewContext): void;
  titleKey?: string;
  placeholderKey?: string;
}

type ErrorKey = 'error.generic' | 'error.offline' | 'error.unavailable' | 'screenshot.failed' | 'chat.attachmentFailed';

export function errorKeyFor(e: unknown, online: boolean): ErrorKey {
  if (e instanceof FeedDeskApiError) {
    if (e.isUnavailable) return 'error.unavailable';
    if (e.isNetwork) return online ? 'error.generic' : 'error.offline';
  }
  return 'error.generic';
}

export class FeedbackFormView implements View {
  readonly id: string;
  private message = '';
  private titleText = '';
  private email = '';
  private rating = 0;
  private photo: { file: File; bitmap: ImageBitmap } | null = null;
  private shot: { base: HTMLCanvasElement; result: AnnotationResult } | null = null;
  private error: ErrorKey | null = null;
  private invalid = false;
  private sending = false;
  private capturing = false;
  private ctx: ViewContext | null = null;
  private cleanup: Array<() => void> = [];
  private alerts: HTMLElement | null = null;
  private sendBtn: HTMLButtonElement | null = null;
  private focusKey: string | null = null;

  constructor(
    readonly type: FeedbackType,
    private readonly deps: FeedbackFormDeps,
    private readonly options: FeedbackFormOptions = {},
  ) {
    this.id = `form:${type}`;
  }

  title(t: Translate): string {
    return t(this.options.titleKey ?? `type.${this.type}.title`);
  }

  render(ctx: ViewContext): HTMLElement {
    this.unbind();
    this.ctx = ctx;
    const { t } = ctx;
    this.alerts = h('div');
    this.renderAlerts();

    const form = h('form', { novalidate: true, onsubmit: (e: Event) => (e.preventDefault(), void this.send()) });
    form.append(this.alerts);

    if (this.type !== 'general') {
      const id = uid('fd-t');
      form.append(
        h(
          'div',
          { class: 'field' },
          h('label', { for: id }, t('form.title.label')),
          h('input', {
            id,
            class: 'in',
            type: 'text',
            maxlength: 200,
            autocomplete: 'off',
            'data-k': 'title',
            placeholder: t('form.title.placeholder'),
            value: this.titleText,
            oninput: (e: Event) => (this.titleText = (e.target as HTMLInputElement).value),
          }),
        ),
      );
    } else {
      form.append(this.renderRating(t));
    }

    const msgId = uid('fd-m');
    const hintId = uid('fd-h');
    const textarea = h('textarea', {
      id: msgId,
      class: 'in',
      maxlength: 5000,
      'data-k': 'message',
      required: true,
      'aria-required': 'true',
      'aria-invalid': this.invalid ? 'true' : 'false',
      'aria-describedby': this.invalid ? hintId : null,
      placeholder: t(this.options.placeholderKey ?? `form.message.placeholder.${this.type}`),
      'data-autofocus': this.type !== 'general',
      oninput: (e: Event) => {
        this.message = (e.target as HTMLTextAreaElement).value;
        if (this.invalid && this.message.trim()) {
          this.invalid = false;
          textarea.setAttribute('aria-invalid', 'false');
          hint.hidden = true;
        }
      },
    });
    textarea.value = this.message;
    const hint = h('div', { id: hintId, class: 'hint', hidden: !this.invalid }, t('form.message.required'));
    form.append(h('div', { class: 'field' }, h('label', { for: msgId }, t('form.message.label')), textarea, hint));

    if (!this.deps.emailKnown()) {
      const id = uid('fd-e');
      form.append(
        h(
          'div',
          { class: 'field' },
          h('label', { for: id }, t('form.email.label')),
          h('input', {
            id,
            class: 'in',
            type: 'email',
            inputmode: 'email',
            autocomplete: 'email',
            'data-k': 'email',
            placeholder: t('form.email.placeholder'),
            value: this.email,
            oninput: (e: Event) => (this.email = (e.target as HTMLInputElement).value),
          }),
        ),
      );
    }

    form.append(this.renderShot(ctx));
    form.append(h('p', { class: 'note' }, t('privacy.note')));
    this.sendBtn = h('button', { class: 'btn', type: 'submit', 'data-k': 'send', disabled: this.sending }, t(this.sending ? 'action.sending' : 'action.send'));
    form.append(this.sendBtn);

    const win = ctx.root.host.ownerDocument.defaultView;
    if (win) {
      const onNet = () => this.renderAlerts();
      win.addEventListener('online', onNet);
      win.addEventListener('offline', onNet);
      this.cleanup.push(() => {
        win.removeEventListener('online', onNet);
        win.removeEventListener('offline', onNet);
      });
    }
    return form;
  }

  private renderRating(t: Translate): HTMLElement {
    const labelId = uid('fd-r');
    const output = h('output', { 'aria-hidden': 'true' }, this.rating ? t('form.rating.value', { rating: this.rating }) : '');
    const stars: HTMLButtonElement[] = [];
    const select = (n: number, focus: boolean) => {
      this.rating = n;
      stars.forEach((s, i) => {
        const on = i < n;
        s.classList.toggle('on', on);
        s.setAttribute('aria-checked', i === n - 1 ? 'true' : 'false');
        s.tabIndex = i === Math.max(0, n - 1) ? 0 : -1;
      });
      output.textContent = n ? t('form.rating.value', { rating: n }) : '';
      if (focus) stars[n - 1]?.focus();
    };
    for (let i = 1; i <= 5; i++) {
      const star = h('button', {
        class: 'star',
        type: 'button',
        role: 'radio',
        'aria-label': t('form.rating.value', { rating: i }),
        'data-autofocus': i === 1,
        onclick: () => select(i, false),
        onkeydown: (e: Event) => {
          const k = (e as KeyboardEvent).key;
          const rtl = star.closest('[dir]')?.getAttribute('dir') === 'rtl';
          const next = rtl ? 'ArrowLeft' : 'ArrowRight';
          const prev = rtl ? 'ArrowRight' : 'ArrowLeft';
          const current = this.rating || 0;
          let n = 0;
          if (k === next || k === 'ArrowUp') n = Math.min(5, current + 1);
          else if (k === prev || k === 'ArrowDown') n = Math.max(1, current - 1);
          else if (k === 'Home') n = 1;
          else if (k === 'End') n = 5;
          if (n) {
            e.preventDefault();
            select(n, true);
          }
        },
      });
      star.append(svg(ICONS.star));
      stars.push(star);
    }
    select(this.rating, false);
    return h(
      'div',
      { class: 'field' },
      h('div', { class: 'lbl', id: labelId }, t('form.rating.label')),
      h('div', { class: 'stars', role: 'radiogroup', 'aria-labelledby': labelId }, ...stars, output),
    );
  }

  private renderShot(ctx: ViewContext): HTMLElement {
    const { t } = ctx;
    if (!this.shot && !this.photo) {
      const btn = h(
        'button',
        { class: 'shot-add', type: 'button', 'data-k': 'shot', disabled: this.capturing, onclick: () => void this.captureShot() },
        svg(ICONS.camera),
        h('span', null, t(this.capturing ? 'screenshot.capturing' : 'screenshot.add')),
      );
      const input = h('input', {
        type: 'file',
        accept: ACCEPTED_IMAGES.join(','),
        hidden: true,
        onchange: (e: Event) => {
          const file = (e.target as HTMLInputElement).files?.[0];
          if (file) void this.pickPhoto(file);
        },
      });
      const pick = h(
        'button',
        { class: 'shot-add', type: 'button', 'data-k': 'photo', disabled: this.capturing, onclick: () => input.click() },
        svg(ICONS.photo),
        h('span', null, t('chat.attachPhoto')),
      );
      return h('div', { class: 'field adds' }, btn, pick, input);
    }
    const src = this.shot?.result.canvas ?? this.photo!.bitmap;
    const thumb = document.createElement('canvas');
    const scale = Math.min(1, 192 / src.width);
    thumb.width = Math.max(1, Math.round(src.width * scale));
    thumb.height = Math.max(1, Math.round(src.height * scale));
    thumb.getContext('2d')?.drawImage(src, 0, 0, thumb.width, thumb.height);
    thumb.setAttribute('role', 'img');
    thumb.setAttribute('aria-label', this.photo?.file.name ?? t('screenshot.add'));
    return h(
      'div',
      { class: 'field shot' },
      thumb,
      h(
        'div',
        { class: 'acts' },
        this.shot ? h('button', { class: 'lnk', type: 'button', 'data-k': 'edit', onclick: () => void this.editShot() }, t('screenshot.edit')) : null,
        h(
          'button',
          {
            class: 'lnk',
            type: 'button',
            'data-k': 'remove',
            onclick: () => {
              this.shot = null;
              this.photo = null;
              this.rerender();
            },
          },
          t('screenshot.remove'),
        ),
      ),
    );
  }

  private renderAlerts(): void {
    const ctx = this.ctx;
    const box = this.alerts;
    if (!ctx || !box) return;
    const { t } = ctx;
    box.replaceChildren();
    if (!this.deps.isOnline()) {
      box.append(h('div', { class: 'alert off', role: 'status' }, svg(ICONS.offline), h('span', null, t('error.offline'))));
    }
    if (this.error && !(this.error === 'error.offline' && !this.deps.isOnline())) {
      const retry =
        this.error === 'screenshot.failed' || this.error === 'chat.attachmentFailed'
          ? null
          : h('button', { class: 'lnk', type: 'button', 'data-k': 'retry', onclick: () => void this.send() }, t('action.retry'));
      box.append(h('div', { class: 'alert', role: 'alert' }, h('span', null, t(this.error)), retry));
    }
  }

  private rerender(): void {
    const ctx = this.ctx;
    if (!ctx || !this.alerts?.isConnected) return;
    const active = ctx.root.activeElement?.getAttribute('data-k');
    if (active) this.focusKey = active;
    const form = this.alerts.parentElement;
    const next = this.render(ctx);
    form?.replaceWith(next);
    if (!this.focusKey) return;
    const find = (k: string) => next.querySelector<HTMLElement>(`[data-k="${k}"]`);
    const target = find(this.focusKey) ?? find('retry') ?? find('edit') ?? find('remove') ?? find('shot') ?? find('send');
    if (target && !(target as HTMLButtonElement).disabled) {
      target.focus();
      this.focusKey = null;
    }
  }

  private async withModule(): Promise<ScreenshotModule | null> {
    try {
      return await this.deps.loadScreenshot();
    } catch {
      this.error = 'screenshot.failed';
      return null;
    }
  }

  private async captureShot(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.capturing) return;
    this.capturing = true;
    this.error = null;
    this.rerender();
    ctx.announce(ctx.t('screenshot.capturing'));
    const module = await this.withModule();
    let base: HTMLCanvasElement | null = null;
    if (module) {
      try {
        base = await this.deps.capture(ctx, module);
      } catch {
        this.error = 'screenshot.failed';
      }
    }
    this.capturing = false;
    if (module && base) {
      const image = base;
      ctx.navigate(new AnnotateView({ module, image, onDone: (result) => (this.shot = { base: image, result }) }));
    } else {
      this.rerender();
      if (this.error) ctx.announce(ctx.t(this.error));
    }
  }

  private async pickPhoto(file: File): Promise<void> {
    this.error = null;
    try {
      if (!ACCEPTED_IMAGES.includes(file.type) || file.size > MAX_FILE_BYTES) throw new Error('unsupported');
      this.photo = { file, bitmap: await createImageBitmap(file) };
    } catch {
      this.error = 'chat.attachmentFailed';
    }
    this.rerender();
    if (this.error) this.ctx?.announce(this.ctx.t(this.error));
  }

  private async editShot(): Promise<void> {
    const ctx = this.ctx;
    const shot = this.shot;
    if (!ctx || !shot) return;
    const module = await this.withModule();
    if (!module) return this.rerender();
    ctx.navigate(
      new AnnotateView({
        module,
        image: shot.base,
        state: shot.result.state,
        onDone: (result) => (this.shot = { base: shot.base, result }),
      }),
    );
  }

  private async send(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx || this.sending) return;
    if (!this.message.trim()) {
      this.invalid = true;
      this.rerender();
      ctx.root.querySelector<HTMLTextAreaElement>('textarea')?.focus();
      return;
    }
    if (!this.deps.isOnline()) {
      this.error = 'error.offline';
      this.rerender();
      ctx.announce(ctx.t('error.offline'));
      return;
    }
    this.sending = true;
    this.error = null;
    this.rerender();
    ctx.announce(ctx.t('action.sending'));
    try {
      const draft: FeedbackDraft = { type: this.type, message: this.message };
      if (this.titleText.trim()) draft.title = this.titleText;
      if (this.type === 'general' && this.rating) draft.rating = this.rating;
      if (this.email.trim()) draft.email = this.email;
      if (this.shot) draft.image = await encodeImage(this.shot.result.canvas);
      else if (this.photo) {
        draft.image = this.photo.file;
        draft.imageKind = 'image';
      }
      await this.deps.submit(draft);
      this.sending = false;
      if (this.options.onSubmitted) this.options.onSubmitted(ctx);
      else ctx.navigate(new SuccessView());
    } catch (e) {
      this.sending = false;
      this.error = errorKeyFor(e, this.deps.isOnline());
      this.rerender();
      ctx.announce(ctx.t(this.error));
    }
  }

  private unbind(): void {
    this.cleanup.splice(0).forEach((fn) => fn());
  }

  destroy(): void {
    this.unbind();
    this.ctx = null;
  }
}
