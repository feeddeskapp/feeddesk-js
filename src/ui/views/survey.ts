import type { Translate } from '../../i18n/translator';
import { renderOfferCard } from '../../retention/offer-card';
import type { OfferTracker } from '../../retention/offer-tracker';
import type { SurveyFlow } from '../../retention/survey-flow';
import type { OfferPayload } from '../../types';
import { h, uid } from '../dom';
import type { View, ViewContext } from '../view';

export interface SurveyViewDeps {
  tracker: OfferTracker;
  bugForm(): View;
  featureForm(): View;
  openChat: (() => void) | null;
}

export class SurveyView implements View {
  readonly id: string;
  private ctx: ViewContext | null = null;
  private box: HTMLElement | null = null;
  private off: (() => void) | null = null;
  private lastStep = '';

  constructor(
    private readonly flow: SurveyFlow,
    private readonly deps: SurveyViewDeps,
  ) {
    this.id = `survey:${flow.survey.id}`;
  }

  title(t: Translate): string {
    return t('survey.title');
  }

  render(ctx: ViewContext): HTMLElement {
    this.off?.();
    this.ctx = ctx;
    this.box = h('div', { 'data-view': 'survey' });
    this.lastStep = '';
    this.paint();
    this.off = this.flow.onChange(() => this.paint());
    void this.flow.open();
    return this.box;
  }

  private paint(): void {
    const ctx = this.ctx;
    const box = this.box;
    if (!ctx || !box) return;
    const { t } = ctx;
    const step = this.flow.step;
    if (step === 'feature_request') {
      queueMicrotask(() => ctx.navigate(this.deps.featureForm(), { replace: true }));
      return;
    }
    const changedStep = step !== this.lastStep;
    this.lastStep = step;
    if (step === 'question' || step === 'error' || step === 'submitting') {
      if (changedStep && step !== 'submitting' && step !== 'error') box.replaceChildren(this.question(t));
      else this.syncQuestion(t);
      return;
    }
    if (step === 'offer' && this.flow.offer) box.replaceChildren(this.offer(this.flow.offer, ctx));
    else if (step === 'bug_report') box.replaceChildren(this.technical(ctx));
    else box.replaceChildren(this.thanks(ctx));
    if (changedStep) box.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }

  private question(t: Translate): HTMLElement {
    const legendId = uid('fd-sv');
    const name = uid('fd-sr');
    const options = this.flow.reasons.map((reason) => {
      const id = uid('fd-so');
      return h(
        'label',
        { class: 'opt', for: id },
        h('input', {
          id,
          type: 'radio',
          name,
          value: reason,
          'data-reason': reason,
          checked: this.flow.reason === reason,
          onchange: () => this.flow.select(reason),
        }),
        h('span', null, t(`survey.reason.${reason}`)),
      );
    });
    const textId = uid('fd-st');
    const text = h('textarea', {
      id: textId,
      class: 'in',
      maxlength: 2000,
      'data-k': 'survey-text',
      'aria-label': t('survey.other.placeholder'),
      placeholder: t('survey.other.placeholder'),
      oninput: (e: Event) => this.flow.setText((e.target as HTMLTextAreaElement).value),
    });
    text.value = this.flow.text;
    return h(
      'form',
      { novalidate: true, onsubmit: (e: Event) => (e.preventDefault(), void this.flow.submit()) },
      h('div', { class: 'alert', role: 'alert', 'data-k': 'survey-error', hidden: true }, t('error.generic')),
      h('p', { class: 'sub' }, t('survey.subtitle')),
      h('fieldset', { class: 'opts', role: 'radiogroup', 'aria-labelledby': legendId }, h('legend', { id: legendId, class: 'sr' }, t('survey.title')), ...options),
      h('div', { class: 'field', 'data-k': 'survey-other', hidden: this.flow.reason !== 'other' }, text),
      h('button', { class: 'btn', type: 'submit', 'data-k': 'survey-send', disabled: !this.flow.canSubmit }, t('action.send')),
    );
  }

  private syncQuestion(t: Translate): void {
    const box = this.box!;
    if (!box.querySelector('form') || box.querySelectorAll('input[type=radio]').length !== this.flow.reasons.length) box.replaceChildren(this.question(t));
    const step = this.flow.step;
    const send = box.querySelector<HTMLButtonElement>('[data-k="survey-send"]')!;
    send.disabled = !this.flow.canSubmit;
    send.textContent = t(step === 'submitting' ? 'action.sending' : 'action.send');
    send.setAttribute('aria-busy', step === 'submitting' ? 'true' : 'false');
    box.querySelector<HTMLElement>('[data-k="survey-error"]')!.hidden = step !== 'error';
    box.querySelector<HTMLElement>('[data-k="survey-other"]')!.hidden = this.flow.reason !== 'other';
    box.querySelectorAll<HTMLInputElement>('input[type=radio]').forEach((r) => (r.disabled = step === 'submitting'));
    if (step === 'error') this.ctx?.announce(t('error.generic'));
  }

  private offer(offer: OfferPayload, ctx: ViewContext): HTMLElement {
    const card = renderOfferCard(offer, ctx.t, this.deps.tracker, {
      announce: (m) => ctx.announce(m),
      onDismissed: () => this.flow.finish(),
    });
    card.querySelector('[data-k="offer-cta"]')?.setAttribute('data-autofocus', '');
    return h('div', null, card);
  }

  private technical(ctx: ViewContext): HTMLElement {
    const { t } = ctx;
    const chat = this.deps.openChat;
    return h(
      'div',
      { class: 'tech' },
      h('h3', { class: 'dtitle', tabindex: -1, 'data-autofocus': true }, t('survey.technical.title')),
      h('div', { class: 'cards' },
        h('button', { class: 'btn', type: 'button', 'data-k': 'survey-report', onclick: () => ctx.navigate(this.deps.bugForm(), { replace: true }) }, t('survey.technical.report')),
        chat ? h('button', { class: 'btn sec', type: 'button', 'data-k': 'survey-chat', onclick: () => chat() }, t('survey.technical.chat')) : null,
      ),
    );
  }

  private thanks(ctx: ViewContext): HTMLElement {
    const { t } = ctx;
    ctx.announce(`${t('survey.thanks.title')} ${t('survey.thanks.message')}`);
    return h(
      'div',
      { class: 'done' },
      h('h3', null, t('survey.thanks.title')),
      h('p', null, t('survey.thanks.message')),
      h('button', { class: 'btn', type: 'button', 'data-autofocus': true, onclick: () => ctx.close() }, t('action.close')),
    );
  }

  destroy(): void {
    this.off?.();
    this.off = null;
    this.ctx = null;
    this.box = null;
  }
}

export class OfferView implements View {
  readonly id: string;

  constructor(
    private readonly offer: OfferPayload,
    private readonly tracker: OfferTracker,
  ) {
    this.id = `offer:${offer.impressionId}`;
  }

  title(t: Translate): string {
    return t('offer.badge');
  }

  render(ctx: ViewContext): HTMLElement {
    const card = renderOfferCard(this.offer, ctx.t, this.tracker, { announce: (m) => ctx.announce(m), onDismissed: () => ctx.close() });
    card.querySelector('[data-k="offer-cta"]')?.setAttribute('data-autofocus', '');
    return h('div', null, card);
  }
}
