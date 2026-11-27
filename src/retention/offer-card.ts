import type { Translate } from '../i18n/translator';
import type { OfferPayload } from '../types';
import { h, uid } from '../ui/dom';
import type { OfferTracker } from './offer-tracker';

export interface OfferCardOptions {
  onDismissed?(): void;
  announce?(message: string): void;
}

export function renderOfferCard(offer: OfferPayload, t: Translate, tracker: OfferTracker, options: OfferCardOptions = {}): HTMLElement {
  const titleId = uid('fd-of');
  const card = h('section', { class: 'offer', 'aria-labelledby': titleId, 'data-offer': offer.impressionId });
  const paint = () => {
    const state = tracker.state(offer);
    const nodes: Array<HTMLElement | null> = [
      h('span', { class: 'obadge' }, t('offer.badge')),
      h('strong', { id: titleId }, offer.title),
      offer.message ? h('p', null, offer.message) : null,
    ];
    if (state === 'unavailable') nodes.push(h('p', { class: 'onote', role: 'status' }, t('offer.unavailable')));
    if (state === 'open' || state === 'unavailable') {
      nodes.push(
        h(
          'div',
          { class: 'oacts' },
          h(
            'button',
            {
              class: 'btn sm',
              type: 'button',
              'data-k': 'offer-cta',
              onclick: () => {
                const next = tracker.tap(offer);
                paint();
                if (next === 'unavailable') options.announce?.(t('offer.unavailable'));
              },
            },
            t('offer.cta'),
          ),
          h(
            'button',
            {
              class: 'btn sm sec',
              type: 'button',
              'data-k': 'offer-dismiss',
              onclick: () => {
                tracker.dismiss(offer);
                paint();
                options.onDismissed?.();
              },
            },
            t('offer.dismiss'),
          ),
        ),
      );
    }
    card.classList.toggle('done', state === 'dismissed' || state === 'tapped');
    card.replaceChildren(...nodes.filter((n): n is HTMLElement => n !== null));
  };
  paint();
  tracker.shown(offer);
  return card;
}
