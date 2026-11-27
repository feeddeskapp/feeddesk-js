import type { PreferencesService } from '../../core/preferences';
import type { Translate } from '../../i18n/translator';
import { h, uid } from '../dom';

export function marketingToggle(prefs: PreferencesService, t: Translate, announce: (m: string) => void): HTMLElement {
  const labelId = uid('fd-mk');
  const descId = uid('fd-md');
  const toggle = h('button', {
    class: 'switch',
    type: 'button',
    role: 'switch',
    'data-k': 'marketing',
    'aria-labelledby': labelId,
    'aria-describedby': descId,
    'aria-checked': 'false',
    disabled: true,
  });
  toggle.append(h('span', { class: 'knob', 'aria-hidden': 'true' }));
  const section = h(
    'section',
    { class: 'prefs', hidden: true, 'data-view': 'preferences' },
    h('div', { class: 'tx' }, h('strong', { id: labelId }, t('marketing.title')), h('p', { id: descId }, t('marketing.description'))),
    toggle,
  );
  let busy = false;
  const set = (on: boolean) => {
    toggle.setAttribute('aria-checked', on ? 'true' : 'false');
    toggle.disabled = false;
    section.hidden = false;
  };
  toggle.addEventListener('click', () => {
    if (busy) return;
    const next = toggle.getAttribute('aria-checked') !== 'true';
    busy = true;
    set(next);
    prefs
      .setMarketingOptIn(next)
      .then((p) => set(p.marketingOptIn))
      .catch(() => {
        set(!next);
        announce(t('error.generic'));
      })
      .then(() => (busy = false));
  });
  if (prefs.current) set(prefs.current.marketingOptIn);
  prefs
    .get()
    .then((p) => set(p.marketingOptIn))
    .catch(() => undefined);
  return section;
}
