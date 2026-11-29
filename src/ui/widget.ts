import { resolveTabScope } from '../core/tab-scope';
import type { Translator } from '../i18n/translator';
import type { Position, TabId, Theme, WidgetAppearance } from '../types';
import { applyStyleVars, themeTokens, widgetVars, type ThemeMode } from './appearance';
import { focusables, h, svg, uid } from './dom';
import { ICONS } from './icons';
import { STYLES } from './styles';
import type { HomeEntry, View, ViewContext } from './view';
import { unreadBadge } from './views/common';
import { HomeView } from './views/home';

export interface WidgetSettings {
  theme: Theme;
  color: string;
  position: Position;
  showLauncher: boolean;
  dir: 'ltr' | 'rtl';
  localColor: boolean;
  appearance: WidgetAppearance;
}

export interface TabDef {
  id: TabId;
  labelKey: string;
  create(): View;
  badge?(): number;
  dot?(): boolean;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  onOpen(): void;
  onDismiss(): void;
}

export interface OpenRoute {
  view?: () => View;
  root?: () => View;
  child?: () => View;
}

export interface WidgetDeps {
  translator: Translator;
  entries: () => HomeEntry[];
  tabs?: () => TabDef[];
  prepare(): Promise<void>;
  onOpen(view: string): void;
  onClose(): void;
}

export class Widget {
  readonly host: HTMLElement;
  private root: ShadowRoot;
  private shell: HTMLElement;
  private launcher: HTMLButtonElement;
  private panel: HTMLElement | null = null;
  private titleEl!: HTMLElement;
  private backBtn!: HTMLButtonElement;
  private closeBtn!: HTMLButtonElement;
  private body!: HTMLElement;
  private live!: HTMLElement;
  private tabBar!: HTMLElement;
  private activeTab: TabId | null = null;
  private scope: TabId[] | null = null;
  private badge: HTMLElement;
  private unread = 0;
  private notice: Notice | null = null;
  private noticeEl: HTMLElement | null = null;
  private stack: View[] = [];
  private returnFocus: HTMLElement | null = null;
  private media: MediaQueryList | null = null;
  private opening = 0;

  constructor(
    private settings: WidgetSettings,
    private readonly deps: WidgetDeps,
    private readonly doc: Document = document,
  ) {
    this.host = doc.createElement('feeddesk-widget');
    this.host.setAttribute('data-feeddesk', '');
    this.root = this.host.attachShadow({ mode: 'open' });
    const style = doc.createElement('style');
    style.textContent = STYLES;
    this.launcher = h('button', {
      class: 'launcher',
      type: 'button',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      onclick: () => (this.isOpen ? this.close() : this.open()),
      onpointerenter: () => void this.deps.prepare().catch(() => undefined),
      onfocus: () => void this.deps.prepare().catch(() => undefined),
    });
    this.badge = h('span', { class: 'lbadge', 'aria-hidden': 'true', hidden: true });
    this.launcher.append(svg(ICONS.mark), this.badge);
    this.shell = h('div', { class: 'fd' }, this.launcher);
    this.root.append(style, this.shell);
    this.shell.addEventListener('keydown', (e) => this.onKeydown(e));
    this.deps.translator.onChange(() => this.relabel());
    this.apply(settings);
  }

  get isOpen(): boolean {
    return this.panel !== null;
  }

  get currentView(): View | undefined {
    return this.stack[this.stack.length - 1];
  }

  mount(): void {
    if (!this.host.isConnected) (this.doc.body ?? this.doc.documentElement).appendChild(this.host);
  }

  update(partial: Partial<WidgetSettings>): void {
    this.apply({ ...this.settings, ...partial });
  }

  private apply(settings: WidgetSettings): void {
    this.settings = settings;
    const s = this.shell;
    s.setAttribute('data-pos', settings.position === 'bottom-left' ? 'bottom-left' : 'bottom-right');
    s.setAttribute('data-launcher', settings.showLauncher ? 'on' : 'off');
    s.setAttribute('dir', settings.dir);
    s.setAttribute('lang', this.deps.translator.code);
    this.launcher.hidden = !settings.showLauncher;
    this.applyTheme();
    this.relabel();
  }

  private applyTheme(): void {
    const win = this.doc.defaultView;
    if (this.settings.theme === 'auto' && win?.matchMedia) {
      if (!this.media) {
        this.media = win.matchMedia('(prefers-color-scheme: dark)');
        this.media.addEventListener?.('change', () => this.applyTheme());
      }
      this.applyColors(this.media.matches ? 'dark' : 'light');
    } else {
      this.applyColors(this.settings.theme === 'dark' ? 'dark' : 'light');
    }
  }

  private applyColors(mode: ThemeMode): void {
    const s = this.shell;
    s.setAttribute('data-theme', mode);
    const tokens = themeTokens(this.settings, mode);
    applyStyleVars(s, widgetVars(tokens));
    if (tokens.brandDark === null) s.removeAttribute('data-brand');
    else s.setAttribute('data-brand', tokens.brandDark ? 'dark' : 'light');
  }

  private relabel(): void {
    const t = this.deps.translator.t;
    const label = this.unread > 0 ? `${t('launcher.label')}, ${t('a11y.unread', { count: this.unread })}` : t('launcher.label');
    this.launcher.setAttribute('aria-label', label);
    this.launcher.title = label;
    this.shell.setAttribute('lang', this.deps.translator.code);
    if (this.panel) {
      this.closeBtn.setAttribute('aria-label', t('action.close'));
      this.backBtn.setAttribute('aria-label', t('action.back'));
      this.panel.querySelector('.ft')!.textContent = t('poweredBy');
      this.renderTabs();
    }
    this.renderNotice();
  }

  setUnread(n: number): void {
    this.unread = Math.max(0, n | 0);
    this.badge.textContent = this.unread > 99 ? '99+' : String(this.unread);
    this.badge.hidden = this.unread === 0;
    this.relabel();
  }

  refreshTabs(): void {
    if (this.panel) this.renderTabs();
  }

  get currentTab(): TabId | null {
    return this.panel ? this.activeTab : null;
  }

  showNotice(notice: Notice | null): void {
    this.notice = notice;
    if (notice) this.mount();
    this.renderNotice();
  }

  private renderNotice(): void {
    const n = this.panel ? null : this.notice;
    if (!n) {
      this.noticeEl?.remove();
      this.noticeEl = null;
      return;
    }
    if (this.noticeEl?.getAttribute('data-notice') === n.id) return;
    const t = this.deps.translator.t;
    const titleId = uid('fd-n');
    const el = h(
      'div',
      { class: 'toast', role: 'status', 'aria-live': 'polite', 'aria-labelledby': titleId, 'data-notice': n.id },
      h('div', { class: 'tx' }, h('strong', { id: titleId }, n.title), n.body ? h('p', null, n.body) : null),
      h(
        'div',
        { class: 'acts' },
        h('button', { class: 'btn sm', type: 'button', 'data-k': 'notice-open', onclick: () => n.onOpen() }, t('inbox.open')),
        h('button', { class: 'btn sm sec', type: 'button', 'data-k': 'notice-dismiss', onclick: () => n.onDismiss() }, t('inbox.dismiss')),
      ),
    );
    if (this.noticeEl) this.noticeEl.replaceWith(el);
    else this.shell.append(el);
    this.noticeEl = el;
  }

  private resolved(): { tabs: TabDef[]; restricted: boolean } {
    const all = this.deps.tabs?.() ?? [];
    const { tabs, restricted } = resolveTabScope(
      all.map((x) => x.id),
      this.scope,
    );
    return { tabs: all.filter((x) => tabs.includes(x.id)).sort((a, b) => tabs.indexOf(a.id) - tabs.indexOf(b.id)), restricted };
  }

  private tabs(): TabDef[] {
    return this.resolved().tabs;
  }

  private heading(view: View): string {
    const t = this.deps.translator.t;
    const tab = this.stack.length === 1 && this.activeTab && this.resolved().restricted ? this.tabs().find((x) => x.id === this.activeTab) : undefined;
    return tab ? t(tab.labelKey) : view.title(t);
  }

  private renderTabs(): void {
    const tabs = this.tabs();
    const view = this.currentView;
    if (view) this.titleEl.textContent = this.heading(view);
    const visible = tabs.length > 1 && this.stack.length <= 1 && tabs.some((x) => x.id === this.activeTab);
    this.tabBar.hidden = !visible;
    if (!visible) {
      this.body.removeAttribute('role');
      this.body.removeAttribute('aria-labelledby');
      this.body.removeAttribute('tabindex');
      return;
    }
    const t = this.deps.translator.t;
    const focused = this.root.activeElement?.getAttribute('data-tab');
    const buttons = tabs.map((tab) => {
      const selected = tab.id === this.activeTab;
      const count = tab.badge?.() ?? 0;
      const dot = !count && tab.dot?.() === true;
      const btn = h(
        'button',
        {
          class: 'tab',
          type: 'button',
          role: 'tab',
          id: `${this.body.id}-${tab.id}`,
          'data-tab': tab.id,
          'aria-selected': selected ? 'true' : 'false',
          'aria-controls': this.body.id,
          tabindex: selected ? 0 : -1,
          onclick: () => this.selectTab(tab.id, false),
        },
        h('span', null, t(tab.labelKey)),
        count ? unreadBadge(t, count, 'tcnt') : null,
        dot ? h('span', { class: 'tdot' }, h('span', { class: 'sr' }, t('a11y.new'))) : null,
      );
      return btn;
    });
    this.tabBar.replaceChildren(...buttons);
    this.body.setAttribute('role', 'tabpanel');
    this.body.setAttribute('aria-labelledby', `${this.body.id}-${this.activeTab}`);
    this.body.setAttribute('tabindex', '-1');
    if (focused) this.tabBar.querySelector<HTMLElement>(`[data-tab="${focused}"]`)?.focus();
  }

  private onTabKey(e: KeyboardEvent): void {
    const tabs = this.tabs();
    const current = (e.target as HTMLElement | null)?.getAttribute?.('data-tab');
    const index = tabs.findIndex((x) => x.id === current);
    if (index < 0) return;
    const rtl = this.settings.dir === 'rtl';
    let next = -1;
    if (e.key === (rtl ? 'ArrowLeft' : 'ArrowRight')) next = (index + 1) % tabs.length;
    else if (e.key === (rtl ? 'ArrowRight' : 'ArrowLeft')) next = (index - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    e.preventDefault();
    this.selectTab(tabs[next]!.id, true);
  }

  private selectTab(id: TabId, fromKeyboard: boolean): void {
    const tab = this.tabs().find((x) => x.id === id);
    if (!tab || !this.panel) return;
    if (id === this.activeTab && this.stack.length === 1) {
      if (fromKeyboard) this.tabBar.querySelector<HTMLElement>(`[data-tab="${id}"]`)?.focus();
      return;
    }
    this.activeTab = id;
    this.clearStack();
    this.stack.push(tab.create());
    this.renderTop(false);
    this.tabBar.querySelector<HTMLElement>(`[data-tab="${id}"]`)?.focus();
  }

  async open(targetId?: string, route: OpenRoute = {}, scope: TabId[] | null = null): Promise<void> {
    const token = ++this.opening;
    this.mount();
    await Promise.race([this.deps.prepare().catch(() => undefined), new Promise((r) => setTimeout(r, 2000))]);
    if (token !== this.opening) return;
    this.scope = route.view ? null : scope;
    if (route.view) {
      const view = route.view();
      this.present(null, [view]);
      return;
    }
    const tabs = this.tabs();
    let tab = targetId ? tabs.find((x) => x.id === targetId) : undefined;
    const feedbackTab = tabs.find((x) => x.id === 'feedback');
    const entry = !tab && targetId && (feedbackTab || !tabs.length) ? this.deps.entries().find((e) => e.id === targetId) : undefined;
    if (entry) tab = feedbackTab;
    tab ??= tabs[0];
    const root = route.root && tab?.id === targetId ? route.root() : tab ? tab.create() : new HomeView(this.deps.entries);
    const extra = entry ? entry.createView() : tab?.id === targetId ? (route.child?.() ?? null) : null;
    this.present(tab?.id ?? null, extra ? [root, extra] : [root]);
  }

  private present(tab: TabId | null, views: View[]): void {
    if (!this.panel) {
      const active = this.doc.activeElement;
      this.returnFocus = active instanceof HTMLElement && active !== this.doc.body ? active : null;
      this.buildPanel();
    }
    this.activeTab = tab;
    this.clearStack();
    this.stack.push(...views);
    this.renderNotice();
    this.renderTop(true);
    this.launcher.setAttribute('aria-expanded', 'true');
    this.deps.onOpen(views[views.length - 1]!.id);
  }

  close(): void {
    this.opening++;
    if (!this.panel) return;
    this.scope = null;
    this.clearStack();
    this.panel.remove();
    this.panel = null;
    this.launcher.setAttribute('aria-expanded', 'false');
    this.setHostHidden(false);
    const focusTarget = this.returnFocus ?? (this.settings.showLauncher ? this.launcher : null);
    this.returnFocus = null;
    focusTarget?.focus?.();
    this.renderNotice();
    this.deps.onClose();
  }

  destroy(): void {
    this.close();
    this.host.remove();
  }

  setHostHidden(hidden: boolean): void {
    this.host.style.visibility = hidden ? 'hidden' : '';
  }

  private clearStack(): void {
    this.stack.splice(0).forEach((v) => v.destroy?.());
  }

  private buildPanel(): void {
    const t = this.deps.translator.t;
    const titleId = uid('fd-title');
    this.titleEl = h('h2', { id: titleId });
    this.backBtn = h('button', { class: 'ib back', type: 'button', 'aria-label': t('action.back'), onclick: () => this.back() });
    this.backBtn.append(svg(ICONS.back, 'ic flip'));
    this.closeBtn = h('button', { class: 'ib', type: 'button', 'aria-label': t('action.close'), onclick: () => this.close() });
    this.closeBtn.append(svg(ICONS.close));
    this.body = h('div', { class: 'bd', id: uid('fd-body') });
    this.tabBar = h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('launcher.label'), hidden: true, onkeydown: (e: Event) => this.onTabKey(e as KeyboardEvent) });
    this.live = h('div', { class: 'sr', role: 'status', 'aria-live': 'polite' });
    this.panel = h(
      'div',
      { class: 'panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
      h('div', { class: 'hd' }, this.backBtn, this.titleEl, this.closeBtn),
      this.tabBar,
      this.body,
      h('div', { class: 'ft' }, t('poweredBy')),
      this.live,
    );
    this.shell.append(this.panel);
  }

  private context(): ViewContext {
    return {
      t: this.deps.translator.t,
      root: this.root,
      body: this.body,
      locale: this.deps.translator.code,
      navigate: (view, options) => {
        if (options?.replace) this.stack.pop()?.destroy?.();
        this.stack.push(view);
        this.renderTop(true);
      },
      back: () => this.back(),
      close: () => this.close(),
      announce: (message) => {
        this.live.textContent = '';
        setTimeout(() => (this.live.textContent = message), 30);
      },
      setWide: (wide) => this.panel?.classList.toggle('wide', wide),
      setHostHidden: (hidden) => this.setHostHidden(hidden),
    };
  }

  private back(): void {
    if (this.stack.length <= 1) return;
    this.stack.pop()?.destroy?.();
    this.renderTop(true);
  }

  private renderTop(focus: boolean): void {
    const view = this.currentView;
    if (!view || !this.panel) return;
    this.backBtn.hidden = this.stack.length <= 1 || view.terminal === true;
    this.panel.classList.toggle('wide', view.wide === true);
    this.body.classList.toggle('fill', view.fill === true);
    this.renderTabs();
    this.body.replaceChildren(view.render(this.context()));
    this.body.scrollTop = 0;
    if (focus) {
      const auto = this.body.querySelector<HTMLElement>('[data-autofocus]');
      const tab = this.tabBar.hidden ? null : this.tabBar.querySelector<HTMLElement>('[aria-selected="true"]');
      (auto ?? tab ?? focusables(this.body)[0] ?? this.closeBtn).focus();
    }
  }

  private onKeydown(e: KeyboardEvent): void {
    if (!this.panel) return;
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (this.currentView?.onEscape?.()) return;
      this.close();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = focusables(this.panel);
    if (!items.length) return;
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = this.root.activeElement;
    if (e.shiftKey && (active === first || !this.panel.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !this.panel.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  }
}
