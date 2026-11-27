import type { BoardState } from '../../board/board-state';
import type { Translate } from '../../i18n/translator';
import type { BoardComment, BoardItem, BoardItemDetail, BoardSort } from '../../types';
import { h, svg } from '../dom';
import { formatDate } from '../format';
import { ICONS } from '../icons';
import type { View, ViewContext } from '../view';
import { spinner } from './common';

export interface BoardViewDeps {
  state: BoardState;
  newRequest(onDone: () => void): View;
}

export function statusLabel(item: BoardItem, t: Translate): string {
  if (item.roadmapItem?.status) return t(`roadmap.${item.roadmapItem.status}`);
  return t(`status.${item.status}`);
}

export function voteButton(state: BoardState, item: BoardItem, ctx: ViewContext): HTMLButtonElement {
  const { t } = ctx;
  const v = state.voteState(item);
  const locked = v.mine && v.voted;
  const label = `${t(v.voted ? 'board.voted' : 'board.vote')}, ${t('board.votes', { count: v.voteCount })}`;
  const btn = h('button', {
    class: `vote${v.voted ? ' on' : ''}`,
    type: 'button',
    'data-vote': item.id,
    'aria-pressed': v.voted ? 'true' : 'false',
    'aria-label': locked ? `${label}. ${t('board.mine')}` : label,
    'aria-disabled': locked ? 'true' : null,
    title: locked ? t('board.mine') : t(v.voted ? 'board.voted' : 'board.vote'),
    onclick: (e: Event) => {
      e.stopPropagation();
      if (locked) return;
      state.toggleVote(item).catch(() => ctx.announce(t('error.generic')));
    },
  });
  btn.append(svg(ICONS.up), h('span', { class: 'n', 'aria-hidden': 'true' }, String(v.voteCount)));
  return btn;
}

export class BoardView implements View {
  readonly id = 'board';
  private ctx: ViewContext | null = null;
  private list: HTMLElement | null = null;
  private off: Array<() => void> = [];
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly deps: BoardViewDeps,
    private readonly detail: (id: string) => View,
  ) {}

  title(t: Translate): string {
    return t('board.title');
  }

  render(ctx: ViewContext): HTMLElement {
    this.unbind();
    this.ctx = ctx;
    const { t } = ctx;
    const state = this.deps.state;
    const search = h('input', {
      class: 'in',
      type: 'search',
      role: 'searchbox',
      'data-k': 'search',
      'aria-label': t('board.search'),
      placeholder: t('board.search'),
      value: state.q,
      oninput: (e: Event) => {
        const q = (e.target as HTMLInputElement).value;
        if (this.searchTimer) clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => void state.reload({ q }), 300);
      },
    });
    const sortBtn = (sort: BoardSort) =>
      h(
        'button',
        {
          class: 'seg',
          type: 'button',
          'data-sort': sort,
          'aria-pressed': state.sort === sort ? 'true' : 'false',
          onclick: () => {
            if (state.sort === sort) return;
            sorts.querySelectorAll('[data-sort]').forEach((b) => b.setAttribute('aria-pressed', b.getAttribute('data-sort') === sort ? 'true' : 'false'));
            void state.reload({ sort });
          },
        },
        t(`board.sort.${sort}`),
      );
    const sorts = h('div', { class: 'segs', role: 'group' }, sortBtn('votes'), sortBtn('newest'));
    const create = h(
      'button',
      { class: 'btn sm', type: 'button', 'data-k': 'new', onclick: () => ctx.navigate(this.deps.newRequest(() => void state.reload())) },
      svg(ICONS.plus),
      h('span', null, t('board.new')),
    );
    this.list = h('div', { class: 'blist' });
    const root = h(
      'div',
      { 'data-view': 'board' },
      h('p', { class: 'sub' }, t('board.subtitle')),
      h('div', { class: 'srch' }, svg(ICONS.search), search),
      h('div', { class: 'bar' }, sorts, create),
      this.list,
    );
    this.paint();
    this.off.push(state.subscribe(() => this.paint()));
    const onScroll = () => this.maybeMore();
    ctx.body.addEventListener('scroll', onScroll, { passive: true });
    this.off.push(() => ctx.body.removeEventListener('scroll', onScroll));
    if (!state.loaded && !state.loading) void state.reload();
    return root;
  }

  private maybeMore(): void {
    const body = this.ctx?.body;
    const state = this.deps.state;
    if (!body || !state.hasMore || state.loading || state.error) return;
    if (body.scrollHeight > 0 && body.scrollHeight - body.scrollTop - body.clientHeight < 240) void state.loadMore();
  }

  private paint(): void {
    const ctx = this.ctx;
    const list = this.list;
    if (!ctx || !list) return;
    const { t } = ctx;
    const state = this.deps.state;
    const active = ctx.root.activeElement;
    const focusVote = active?.getAttribute('data-vote');
    const focusItem = active?.getAttribute('data-item');
    const nodes: HTMLElement[] = [];
    if (state.error && !state.items.length) {
      nodes.push(this.errorBox(t));
    } else if (!state.loaded && state.loading) {
      nodes.push(spinner(ctx.t));
    } else if (state.loaded && !state.items.length) {
      nodes.push(h('div', { class: 'empty' }, h('strong', null, t('board.empty.title')), h('p', null, t('board.empty.message'))));
    } else {
      nodes.push(h('ul', { class: 'items', 'aria-label': t('board.title'), 'aria-busy': state.loading ? 'true' : 'false' }, ...state.items.map((i) => this.row(i, ctx))));
      if (state.loading) nodes.push(spinner(ctx.t));
      else if (state.error) nodes.push(this.errorBox(t));
    }
    list.replaceChildren(...nodes);
    if (focusVote) list.querySelector<HTMLElement>(`[data-vote="${focusVote}"]`)?.focus();
    else if (focusItem) list.querySelector<HTMLElement>(`[data-item="${focusItem}"]`)?.focus();
    if (!state.loading) queueMicrotask(() => this.maybeMore());
  }

  private errorBox(t: Translate): HTMLElement {
    const state = this.deps.state;
    return h(
      'div',
      { class: 'alert', role: 'alert' },
      h('span', null, t('error.generic')),
      h('button', { class: 'lnk', type: 'button', 'data-k': 'retry', onclick: () => void (state.items.length ? state.loadMore() : state.reload()) }, t('action.retry')),
    );
  }

  private row(item: BoardItem, ctx: ViewContext): HTMLElement {
    const { t } = ctx;
    const v = this.deps.state.voteState(item);
    return h(
      'li',
      { class: 'item' },
      voteButton(this.deps.state, item, ctx),
      h(
        'button',
        { class: 'itm', type: 'button', 'data-item': item.id, onclick: () => ctx.navigate(this.detail(item.id)) },
        h('strong', null, item.title || `#${item.number}`),
        item.description ? h('span', { class: 'desc' }, item.description) : null,
        h(
          'span',
          { class: 'meta' },
          h('span', { class: 'chip' }, statusLabel(item, t)),
          v.mine ? h('span', { class: 'chip mine' }, t('board.mine')) : null,
          item.commentCount ? h('span', null, t('board.comments', { count: item.commentCount })) : null,
        ),
      ),
    );
  }

  private unbind(): void {
    this.off.splice(0).forEach((f) => f());
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = null;
  }

  destroy(): void {
    this.unbind();
    this.ctx = null;
    this.list = null;
  }
}

export class BoardDetailView implements View {
  readonly id: string;
  private item: BoardItemDetail | null = null;
  private failed = false;
  private ctx: ViewContext | null = null;
  private box: HTMLElement | null = null;
  private off: Array<() => void> = [];

  constructor(
    private readonly state: BoardState,
    private readonly itemId: string,
  ) {
    this.id = `board:${itemId}`;
  }

  title(t: Translate): string {
    return t('board.title');
  }

  render(ctx: ViewContext): HTMLElement {
    this.unbind();
    this.ctx = ctx;
    this.box = h('div', { 'data-view': 'board-detail' });
    this.paint();
    this.off.push(this.state.subscribe(() => this.paint()));
    if (!this.item) this.load();
    return this.box;
  }

  private load(): void {
    this.failed = false;
    this.paint();
    this.state
      .loadItem(this.itemId)
      .then((item) => (this.item = item))
      .catch(() => (this.failed = true))
      .then(() => this.paint());
  }

  private paint(): void {
    const ctx = this.ctx;
    const box = this.box;
    if (!ctx || !box) return;
    const { t } = ctx;
    const hadFocus = ctx.root.activeElement?.hasAttribute('data-vote');
    if (this.failed) {
      box.replaceChildren(
        h(
          'div',
          { class: 'alert', role: 'alert' },
          h('span', null, t('error.generic')),
          h('button', { class: 'lnk', type: 'button', 'data-k': 'retry', onclick: () => this.load() }, t('action.retry')),
        ),
      );
      return;
    }
    const item = this.item;
    if (!item) {
      box.replaceChildren(spinner(ctx.t));
      return;
    }
    const merged = { ...item, ...(this.state.find(item.id) ?? {}), comments: item.comments ?? [] };
    const body = merged.message ?? item.message ?? item.description ?? '';
    const comments = merged.comments;
    const nodes: Array<HTMLElement | null> = [
      h(
        'div',
        { class: 'dhead' },
        voteButton(this.state, merged, ctx),
        h(
          'div',
          null,
          h('h3', { class: 'dtitle', tabindex: -1, 'data-autofocus': true }, merged.title || `#${merged.number}`),
          h(
            'div',
            { class: 'meta' },
            h('span', { class: 'chip' }, statusLabel(merged, t)),
            merged.mine ? h('span', { class: 'chip mine' }, t('board.mine')) : null,
            h('time', { datetime: merged.createdAt }, formatDate(merged.createdAt, ctx.locale)),
          ),
        ),
      ),
      body ? h('p', { class: 'dbody' }, body) : null,
      renderComments(comments, ctx),
    ];
    box.replaceChildren(...nodes.filter((n): n is HTMLElement => n !== null));
    if (hadFocus) box.querySelector<HTMLElement>('[data-vote]')?.focus();
  }

  private unbind(): void {
    this.off.splice(0).forEach((f) => f());
  }

  destroy(): void {
    this.unbind();
    this.ctx = null;
    this.box = null;
  }
}

export function renderComments(comments: BoardComment[], ctx: ViewContext): HTMLElement | null {
  const { t } = ctx;
  if (!comments.length) return null;
  return h(
    'section',
    { class: 'comments', 'aria-label': t('board.comments', { count: comments.length }) },
    h('h4', null, t('board.comments', { count: comments.length })),
    ...comments.map((c) =>
      h(
        'article',
        { class: `cmt${c.fromTeam ? ' team' : ''}` },
        h(
          'div',
          { class: 'meta' },
          c.fromTeam ? h('strong', null, t('board.teamReply')) : null,
          c.authorName ? h('span', null, c.authorName) : null,
          h('time', { datetime: c.createdAt }, formatDate(c.createdAt, ctx.locale)),
        ),
        h('p', null, c.body),
      ),
    ),
  );
}
