import type { Breadcrumb } from '../types';
import type { RingBuffer } from './ring-buffer';

export function patchNavigation(buffer: RingBuffer<Breadcrumb>, win: Window): () => void {
  const history = win.history;
  const push = history.pushState;
  const replace = history.replaceState;
  let last = win.location.href;
  const record = (kind: string) => {
    const href = win.location.href;
    if (href === last && kind !== 'load') return;
    buffer.push({ type: 'navigation', message: href, timestamp: new Date().toISOString(), data: { from: last, kind } });
    last = href;
  };
  history.pushState = function (this: History, ...args: Parameters<History['pushState']>) {
    const r = push.apply(this, args);
    record('pushState');
    return r;
  };
  history.replaceState = function (this: History, ...args: Parameters<History['replaceState']>) {
    const r = replace.apply(this, args);
    record('replaceState');
    return r;
  };
  const onPop = () => record('popstate');
  const onHash = () => record('hashchange');
  win.addEventListener('popstate', onPop);
  win.addEventListener('hashchange', onHash);
  return () => {
    history.pushState = push;
    history.replaceState = replace;
    win.removeEventListener('popstate', onPop);
    win.removeEventListener('hashchange', onHash);
  };
}

export function describeElement(el: Element): string {
  let s = el.tagName.toLowerCase();
  if (el.id) s += `#${el.id}`;
  const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
  if (cls.length) s += `.${cls.join('.')}`;
  const label = el.getAttribute('aria-label') ?? (el instanceof HTMLInputElement ? el.name : el.textContent);
  const text = (label ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return text && !(el instanceof HTMLInputElement && el.type === 'password') ? `${s} "${text}"` : s;
}

export function patchClicks(buffer: RingBuffer<Breadcrumb>, doc: Document, ignore: (el: Element) => boolean): () => void {
  const onClick = (e: Event) => {
    const target = e.target;
    if (!(target instanceof Element) || ignore(target)) return;
    const el = target.closest('a,button,input,select,textarea,[role=button],[onclick]') ?? target;
    buffer.push({ type: 'custom', message: `click ${describeElement(el)}`, timestamp: new Date().toISOString() });
  };
  doc.addEventListener('click', onClick, true);
  return () => doc.removeEventListener('click', onClick, true);
}
