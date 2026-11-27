import type { ChangelogSeen, ContentApi } from '../../content/content-service';
import type { Translate } from '../../i18n/translator';
import { renderMarkdown } from '../../markdown/markdown';
import type { ChangelogEntry, RoadmapColumn } from '../../types';
import { h } from '../dom';
import { formatDate } from '../format';
import type { View, ViewContext } from '../view';
import { spinner } from './common';

abstract class AsyncView<T> implements View {
  abstract readonly id: string;
  private data: T | null = null;
  private failed = false;
  private ctx: ViewContext | null = null;
  private box: HTMLElement | null = null;

  abstract title(t: Translate): string;
  protected abstract fetch(): Promise<T>;
  protected abstract draw(data: T, ctx: ViewContext): HTMLElement[];
  protected loaded(_data: T): void {}

  render(ctx: ViewContext): HTMLElement {
    this.ctx = ctx;
    this.box = h('div', { 'data-view': this.id });
    this.paint();
    this.load();
    return this.box;
  }

  private load(): void {
    this.failed = false;
    this.fetch()
      .then((data) => {
        this.data = data;
        this.loaded(data);
      })
      .catch(() => (this.failed = this.data === null))
      .then(() => this.paint());
  }

  private paint(): void {
    const ctx = this.ctx;
    const box = this.box;
    if (!ctx || !box) return;
    const { t } = ctx;
    if (this.data !== null) box.replaceChildren(...this.draw(this.data, ctx));
    else if (this.failed)
      box.replaceChildren(
        h(
          'div',
          { class: 'alert', role: 'alert' },
          h('span', null, t('error.generic')),
          h('button', { class: 'lnk', type: 'button', 'data-k': 'retry', onclick: () => (this.paint(), this.load()) }, t('action.retry')),
        ),
      );
    else box.replaceChildren(spinner(t));
  }

  destroy(): void {
    this.ctx = null;
    this.box = null;
  }
}

export class RoadmapView extends AsyncView<RoadmapColumn[]> {
  readonly id = 'roadmap';

  constructor(
    private readonly content: ContentApi,
    private readonly highlight: string | null = null,
  ) {
    super();
  }

  title(t: Translate): string {
    return t('roadmap.title');
  }

  protected fetch(): Promise<RoadmapColumn[]> {
    return this.content.roadmap();
  }

  protected draw(columns: RoadmapColumn[], ctx: ViewContext): HTMLElement[] {
    const { t } = ctx;
    if (!columns.some((c) => c.items.length)) return [h('div', { class: 'empty' }, h('p', null, t('roadmap.empty')))];
    const sections = columns.map((col) =>
      h(
        'section',
        { class: `rcol s-${col.status}`, 'aria-label': t(`roadmap.${col.status}`) },
        h('h3', null, h('i', { 'aria-hidden': 'true' }), t(`roadmap.${col.status}`), h('span', { class: 'cnt' }, String(col.items.length))),
        col.items.length
          ? h(
              'ul',
              null,
              ...col.items.map((item) =>
                h(
                  'li',
                  { class: `rcard${item.id === this.highlight ? ' hl' : ''}`, 'data-roadmap': item.id, tabindex: item.id === this.highlight ? -1 : null },
                  h('strong', null, item.title),
                  item.description ? h('span', { class: 'desc' }, item.description) : null,
                  h(
                    'span',
                    { class: 'meta' },
                    h('span', null, t('board.votes', { count: item.voteCount })),
                    item.releasedAt ? h('time', { datetime: item.releasedAt }, formatDate(item.releasedAt, ctx.locale)) : null,
                  ),
                ),
              ),
            )
          : h('p', { class: 'none' }, '—'),
      ),
    );
    if (this.highlight) queueMicrotask(() => ctx.body.querySelector<HTMLElement>('.rcard.hl')?.focus());
    return sections;
  }
}

export class ChangelogView extends AsyncView<ChangelogEntry[]> {
  readonly id = 'changelog';

  constructor(
    private readonly content: { changelog(force?: boolean): Promise<ChangelogEntry[]> },
    private readonly seen: ChangelogSeen,
  ) {
    super();
  }

  title(t: Translate): string {
    return t('changelog.title');
  }

  protected fetch(): Promise<ChangelogEntry[]> {
    return this.content.changelog(true);
  }

  protected loaded(entries: ChangelogEntry[]): void {
    this.seen.update(entries);
    this.seen.markSeen();
  }

  protected draw(entries: ChangelogEntry[], ctx: ViewContext): HTMLElement[] {
    const { t } = ctx;
    if (!entries.length) return [h('div', { class: 'empty' }, h('p', null, t('changelog.empty')))];
    return entries.map((e) => {
      const md = h('div', { class: 'md' });
      md.innerHTML = renderMarkdown(e.body ?? '');
      return h(
        'article',
        { class: 'entry', 'data-entry': e.id },
        h(
          'div',
          { class: 'meta' },
          e.version ? h('span', { class: 'chip' }, t('changelog.version', { version: e.version })) : null,
          h('time', { datetime: e.publishedAt }, formatDate(e.publishedAt, ctx.locale)),
        ),
        h('h3', null, e.title),
        md,
      );
    });
  }
}
