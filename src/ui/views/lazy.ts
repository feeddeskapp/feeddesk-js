import type { Translate } from '../../i18n/translator';
import { h } from '../dom';
import type { View, ViewContext } from '../view';
import { spinner } from './common';

export class LazyView implements View {
  private destroyed = false;

  constructor(
    readonly id: string,
    private readonly titleKey: string,
    private readonly load: () => Promise<View>,
  ) {}

  title(t: Translate): string {
    return t(this.titleKey);
  }

  render(ctx: ViewContext): HTMLElement {
    const box = h('div', { 'data-view': 'lazy' }, spinner(ctx.t));
    this.destroyed = false;
    this.load().then(
      (view) => {
        if (!this.destroyed) ctx.navigate(view, { replace: true });
      },
      () => {
        if (this.destroyed) return;
        box.replaceChildren(
          h(
            'div',
            { class: 'alert', role: 'alert' },
            h('span', null, ctx.t('error.generic')),
            h('button', { class: 'lnk', type: 'button', 'data-k': 'retry', onclick: () => ctx.navigate(new LazyView(this.id, this.titleKey, this.load), { replace: true }) }, ctx.t('action.retry')),
          ),
        );
      },
    );
    return box;
  }

  destroy(): void {
    this.destroyed = true;
  }
}
