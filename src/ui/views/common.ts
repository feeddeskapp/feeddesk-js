import type { Translate } from '../../i18n/translator';
import { h } from '../dom';

export function spinner(t: Translate, className = 'loading'): HTMLElement {
  return h('div', { class: className, role: 'status', 'aria-busy': 'true' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), h('span', { class: 'sr' }, t('common.loading')));
}

export function unreadBadge(t: Translate, count: number, className: string): HTMLElement {
  return h('span', { class: className }, h('span', { 'aria-hidden': 'true' }, count > 99 ? '99+' : String(count)), h('span', { class: 'sr' }, t('a11y.unread', { count })));
}
