import type { Translate } from '../../i18n/translator';
import { h, svg } from '../dom';
import type { HomeEntry, View, ViewContext } from '../view';

export class HomeView implements View {
  readonly id = 'home';

  constructor(
    private readonly entries: () => HomeEntry[],
    private readonly footer?: (ctx: ViewContext) => HTMLElement | null,
  ) {}

  title(t: Translate): string {
    return t('home.title');
  }

  render(ctx: ViewContext): HTMLElement {
    const { t } = ctx;
    const cards = this.entries().map((entry) => {
      const btn = h(
        'button',
        { class: 'card', type: 'button', 'data-entry': entry.id, onclick: () => ctx.navigate(entry.createView()) },
        h('span', { class: 'badge' }, svg(entry.icon)),
        h('span', null, h('strong', null, t(entry.titleKey)), h('span', { class: 'd' }, t(entry.descriptionKey))),
      );
      return btn;
    });
    return h('div', null, h('p', { class: 'sub' }, t('home.subtitle')), h('div', { class: 'cards' }, ...cards), this.footer?.(ctx) ?? null);
  }
}
