import type { MyFeedbackApi } from '../../core/my-feedback';
import type { Translate } from '../../i18n/translator';
import type { MyFeedbackDetail, MyFeedbackItem } from '../../types';
import { h } from '../dom';
import { formatDate } from '../format';
import type { View, ViewContext } from '../view';
import { renderComments } from './board';
import { spinner } from './common';

function statusText(item: { status: string; roadmapItem?: { status: string } | null }, t: Translate): string {
  return item.roadmapItem?.status ? t(`roadmap.${item.roadmapItem.status}`) : t(`status.${item.status}`);
}

export function myFeedbackSection(api: MyFeedbackApi, ctx: ViewContext, detail: (id: string) => View): HTMLElement {
  const { t } = ctx;
  const list = h('ul', { class: 'mine-list' });
  const section = h('section', { class: 'mine', hidden: true, 'aria-label': t('myFeedback.title'), 'data-view': 'my-feedback' }, h('h3', null, t('myFeedback.title')), list);
  api
    .list()
    .then((items: MyFeedbackItem[]) => {
      section.hidden = false;
      if (!items.length) {
        list.replaceChildren(h('li', { class: 'empty' }, h('p', null, t('myFeedback.empty'))));
        return;
      }
      list.replaceChildren(
        ...items.slice(0, 10).map((item) =>
          h(
            'li',
            null,
            h(
              'button',
              { class: 'itm row', type: 'button', 'data-feedback': item.id, onclick: () => ctx.navigate(detail(item.id)) },
              h('strong', null, item.title || item.preview || `#${item.number}`),
              h(
                'span',
                { class: 'meta' },
                h('span', { class: 'chip' }, t(`type.${item.type}.title`)),
                h('span', { class: 'chip' }, statusText(item, t)),
                item.replyCount ? h('span', null, t('myFeedback.replies', { count: item.replyCount })) : null,
              ),
            ),
          ),
        ),
      );
    })
    .catch(() => undefined);
  return section;
}

export class FeedbackDetailView implements View {
  readonly id: string;
  private data: MyFeedbackDetail | null = null;
  private failed = false;
  private ctx: ViewContext | null = null;
  private box: HTMLElement | null = null;

  constructor(
    private readonly api: MyFeedbackApi,
    private readonly feedbackId: string,
  ) {
    this.id = `feedback:${feedbackId}`;
  }

  title(t: Translate): string {
    return t('myFeedback.title');
  }

  render(ctx: ViewContext): HTMLElement {
    this.ctx = ctx;
    this.box = h('div', { 'data-view': 'feedback-detail' });
    this.paint();
    if (!this.data) this.load();
    return this.box;
  }

  private load(): void {
    this.failed = false;
    this.api
      .item(this.feedbackId)
      .then((d) => (this.data = d))
      .catch(() => (this.failed = true))
      .then(() => this.paint());
  }

  private paint(): void {
    const ctx = this.ctx;
    const box = this.box;
    if (!ctx || !box) return;
    const { t } = ctx;
    const d = this.data;
    if (this.failed) {
      box.replaceChildren(
        h(
          'div',
          { class: 'alert', role: 'alert' },
          h('span', null, t('error.generic')),
          h('button', { class: 'lnk', type: 'button', 'data-k': 'retry', onclick: () => (this.paint(), this.load()) }, t('action.retry')),
        ),
      );
      return;
    }
    if (!d) {
      box.replaceChildren(spinner(t));
      return;
    }
    const nodes: Array<HTMLElement | null> = [
      h('h3', { class: 'dtitle', tabindex: -1, 'data-autofocus': true }, d.title || `#${d.number}`),
      h(
        'div',
        { class: 'meta' },
        h('span', { class: 'chip' }, t(`type.${d.type}.title`)),
        h('span', { class: 'chip' }, statusText(d, t)),
        h('time', { datetime: d.createdAt }, formatDate(d.createdAt, ctx.locale)),
      ),
      d.message ? h('p', { class: 'dbody' }, d.message) : null,
      renderComments(d.comments ?? [], ctx),
    ];
    box.replaceChildren(...nodes.filter((n): n is HTMLElement => n !== null));
    if (box.isConnected) box.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }

  destroy(): void {
    this.ctx = null;
    this.box = null;
  }
}
