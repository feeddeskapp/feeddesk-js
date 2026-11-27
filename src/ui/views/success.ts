import type { Translate } from '../../i18n/translator';
import { h, svg } from '../dom';
import { ICONS } from '../icons';
import type { View, ViewContext } from '../view';

export class SuccessView implements View {
  readonly id = 'success';
  readonly terminal = true;

  title(t: Translate): string {
    return t('success.title');
  }

  render(ctx: ViewContext): HTMLElement {
    const { t } = ctx;
    ctx.announce(`${t('success.title')} ${t('success.message')}`);
    return h(
      'div',
      { class: 'done' },
      h('div', { class: 'ok' }, svg(ICONS.check)),
      h('h3', null, t('success.title')),
      h('p', null, t('success.message')),
      h('button', { class: 'btn', type: 'button', 'data-autofocus': true, onclick: () => ctx.close() }, t('action.close')),
    );
  }
}
