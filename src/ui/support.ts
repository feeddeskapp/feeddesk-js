import type { Translator } from '../i18n/translator';
import type { TabId } from '../types';
import { applyStyleVars, supportVars, themeTokens } from './appearance';
import { h, svg, uid } from './dom';
import { ICONS } from './icons';
import { unreadBadge } from './views/common';
import type { WidgetSettings } from './widget';

export interface SupportSectionOptions {
  tabs?: TabId[];
  title?: string;
  showTitle?: boolean;
  showDescriptions?: boolean;
}

export interface SupportSectionDeps {
  translator: Translator;
  settings(): WidgetSettings;
  rows(): TabId[];
  unread(): number;
  open(tab: TabId): void;
}

export const TAB_ICONS: Record<TabId, string> = {
  feedback: ICONS.general,
  board: ICONS.up,
  roadmap: ICONS.roadmap,
  changelog: ICONS.star,
  chat: ICONS.chat,
};

const STYLES = `
:host{display:block}
.fs{--rs:1;--b:#e2e5ec;--fg:#14213D;--mu:#5a6377;--bg:#fff;--ac:#FF6B4A;--br:#14213D;color:var(--fg);font:1rem/1.4 var(--ff,) system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;text-align:start}
.fs[data-theme=dark]{--b:#27324c;--fg:#eef1f7;--mu:#a3abbe;--bg:#111a2e;--br:var(--ac)}
h2{margin:0 0 .5em;padding-inline:1rem;font-size:.8125rem;font-weight:600;text-transform:uppercase;letter-spacing:.03em;color:var(--mu)}
ul{list-style:none;margin:0;padding:0;background:var(--bg);border:1px solid var(--b);border-radius:calc(12px*var(--rs));overflow:hidden}
li+li{border-top:1px solid var(--b)}
button{display:flex;align-items:center;gap:.75rem;width:100%;min-height:3rem;padding:.75rem 1rem;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}
button:hover{background:rgba(127,127,127,.08)}
button:focus{outline:none}
button:focus-visible{outline:2px solid var(--ac);outline-offset:-2px}
.ic{display:inline-flex;flex:none;line-height:0}
.ic svg{width:1.25em;height:1.25em}
.i{color:var(--br)}
.t{flex:1;min-width:0}
.t strong{display:block;font-weight:600}
.t span{display:block;color:var(--mu);font-size:.875rem;margin-top:.125rem}
.n{min-width:1.25rem;height:1.25rem;padding:0 .375rem;border-radius:.625rem;background:var(--ac);color:var(--acf,#fff);font-size:.75rem;font-weight:700;line-height:1.25rem;text-align:center}
.c{color:var(--mu)}
.fs[dir=rtl] .c{transform:scaleX(-1)}
.sr{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
`;

export class SupportSection {
  readonly host: HTMLElement;
  private readonly shell: HTMLElement;
  private media: MediaQueryList | null = null;
  private readonly onMedia = () => this.render();

  constructor(
    target: HTMLElement,
    private readonly options: SupportSectionOptions,
    private readonly deps: SupportSectionDeps,
  ) {
    const doc = target.ownerDocument;
    this.host = doc.createElement('feeddesk-support');
    const root = this.host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = STYLES;
    this.shell = h('div', { class: 'fs' });
    root.append(style, this.shell);
    target.append(this.host);
    this.render();
  }

  render(): void {
    const settings = this.deps.settings();
    const t = this.deps.translator.t;
    const s = this.shell;
    s.setAttribute('dir', settings.dir);
    s.setAttribute('lang', this.deps.translator.code);
    const mode = this.theme(settings);
    s.setAttribute('data-theme', mode);
    applyStyleVars(s, supportVars(themeTokens(settings, mode)));
    const rows = this.deps.rows();
    this.host.hidden = rows.length === 0;
    if (!rows.length) return s.replaceChildren();
    const heading = this.options.title ?? t('support.title');
    const headingId = uid('fd-support');
    const showTitle = this.options.showTitle !== false;
    const describe = this.options.showDescriptions !== false;
    const items = rows.map((tab) => {
      const count = tab === 'chat' ? this.deps.unread() : 0;
      const ids = { title: uid('fd-st'), desc: uid('fd-sd'), unread: uid('fd-su') };
      const badge = count > 0 ? unreadBadge(t, count, 'n') : null;
      badge?.querySelector('.sr')?.setAttribute('id', ids.unread);
      const described = [describe ? ids.desc : '', count > 0 ? ids.unread : ''].filter(Boolean).join(' ');
      return h(
        'li',
        null,
        h(
          'button',
          { type: 'button', 'data-tab': tab, 'aria-labelledby': ids.title, 'aria-describedby': described || null, onclick: () => this.deps.open(tab) },
          svg(TAB_ICONS[tab], 'ic i'),
          h('span', { class: 't' }, h('strong', { id: ids.title }, t(`tab.${tab}`)), describe ? h('span', { id: ids.desc }, t(`support.${tab}.description`)) : null),
          badge,
          svg(ICONS.next, 'ic c'),
        ),
      );
    });
    const list = h('ul', showTitle ? { 'aria-labelledby': headingId } : { 'aria-label': heading }, ...items);
    s.replaceChildren(...(showTitle ? [h('h2', { id: headingId }, heading), list] : [list]));
  }

  destroy(): void {
    this.media?.removeEventListener?.('change', this.onMedia);
    this.media = null;
    this.host.remove();
  }

  private theme(settings: WidgetSettings): 'light' | 'dark' {
    if (settings.theme !== 'auto') return settings.theme === 'dark' ? 'dark' : 'light';
    const win = this.host.ownerDocument.defaultView;
    if (!win?.matchMedia) return 'light';
    if (!this.media) {
      this.media = win.matchMedia('(prefers-color-scheme: dark)');
      this.media.addEventListener?.('change', this.onMedia);
    }
    return this.media.matches ? 'dark' : 'light';
  }
}
