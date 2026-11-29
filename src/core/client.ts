import { ApiClient } from '../api/client';
import { BoardService } from '../board/board-service';
import { BoardState } from '../board/board-state';
import { Collector } from '../capture/collector';
import { maskValue } from '../capture/mask';
import type { ChatHost, ChatLoader } from '../chat/types';
import { ChangelogSeen, ContentService } from '../content/content-service';
import { BUNDLED_MESSAGES } from '../i18n/bundled';
import { isRtl, resolveLocale } from '../i18n/locale';
import { loadLocale, Translator } from '../i18n/translator';
import type { LocaleLoader } from '../i18n/types';
import { Identity } from '../identity/identity';
import { InboxService, InboxState } from '../inbox/inbox';
import type { ScreenshotLoader } from '../screenshot/types';
import { MAX_IMAGE_SIDE } from '../screenshot/encode';
import type {
  FeedbackContext,
  FeedbackType,
  FeedDeskEventMap,
  FeedDeskEventName,
  InitOptions,
  LogLevel,
  PendingSurvey,
  RemoteConfig,
  TabId,
  UserTraits,
} from '../types';
import { parseAppearance } from '../ui/appearance';
import { ICONS } from '../ui/icons';
import type { HomeEntry, View, ViewContext } from '../ui/view';
import { BoardDetailView, BoardView } from '../ui/views/board';
import { ChangelogView, RoadmapView } from '../ui/views/content';
import { FeedbackFormView, type FeedbackFormDeps } from '../ui/views/form';
import { HomeView } from '../ui/views/home';
import { Widget, type OpenRoute, type TabDef, type WidgetSettings } from '../ui/widget';
import { DEFAULT_API_URL } from '../version';
import { PreferencesService } from './preferences';
import { OfferTracker, asOffer } from '../retention/offer-tracker';
import { RetentionService, SURVEY_REASONS } from '../retention/retention-service';
import { marketingToggle } from '../ui/views/preferences';
import type { RetentionLoader, RetentionModule } from '../retention/types';
import { LazyView } from '../ui/views/lazy';
import { hash } from './ids';
import { MyFeedbackService } from './my-feedback';
import { FeedbackDetailView, myFeedbackSection } from '../ui/views/my-feedback';
import { h } from '../ui/dom';
import { ChatBridge } from './chat-bridge';
import { buildContext, timezone } from './context';
import { parseDeepLink, tabForLink } from './deeplink';
import { Emitter } from './emitter';
import { Engagement } from './engagement';
import { FeedbackService } from './feedback';
import { createLocalStore, type KeyValueStore } from './storage';
import type { SupportSectionDeps, SupportSectionOptions } from '../ui/support';
import type { SupportHandle, SupportLoader } from '../support/types';
import { FEEDBACK_TYPES, TAB_IDS, resolveTabScope, showRequest, supportTabs, tabOf, visibleTabs, type ShowOptions, type ShowRequest, type ShowScopeOptions } from './tab-scope';
import { UnreadCounter } from './unread';

export interface Platform {
  availableLocales: readonly string[];
  loadLocale: LocaleLoader;
  loadScreenshot: ScreenshotLoader;
  loadChat?: ChatLoader;
  loadRetention?: RetentionLoader;
  loadSupport?: SupportLoader;
}

export interface FeedDeskApi {
  init(options: InitOptions): void;
  identify(userId: string | null, traits?: UserTraits): void;
  reset(): void;
  show(target?: TabId | FeedbackType | string, options?: ShowScopeOptions): void;
  show(options: ShowOptions): void;
  hide(): void;
  openChat(): void;
  handleDeepLink(url: string): boolean;
  log(message: string, level?: LogLevel): void;
  track(event: string, data?: Record<string, unknown>): void;
  setScreen(name: string): void;
  setMarketingOptIn(optIn: boolean): void;
  on<K extends FeedDeskEventName>(event: K, callback: (payload: FeedDeskEventMap[K]) => void): () => void;
  mountSupportSection(target: HTMLElement | string, options?: SupportSectionOptions): () => void;
}

const LEVELS: LogLevel[] = ['log', 'info', 'warn', 'error', 'debug'];
const BACKGROUND_DELAY = 1500;
const surveyKey = (id: string) => `feeddesk:survey-shown:${hash(id)}`;

interface Runtime {
  options: InitOptions;
  win: Window & typeof globalThis;
  api: ApiClient;
  identity: Identity;
  feedback: FeedbackService;
  widget: Widget;
  locale: string;
  content: ContentService;
  seen: ChangelogSeen;
  inbox: InboxState;
  chat: ChatBridge;
  engagement: Engagement;
  board: BoardState;
  prefs: PreferencesService;
  retention: RetentionService;
  offers: OfferTracker;
  myFeedback: MyFeedbackService;
}

export interface Features {
  feedback: boolean;
  board: boolean;
  roadmap: boolean;
  changelog: boolean;
  chat: boolean;
  retention: boolean;
}

export function featuresOf(config: RemoteConfig | undefined): Features {
  const f = config?.features ?? {};
  return {
    feedback: f.feedback !== false,
    board: f.board === true,
    roadmap: (f.roadmap ?? f.board) === true,
    changelog: f.changelog === true,
    chat: f.chat === true,
    retention: f.retention === true,
  };
}

const missingChat: ChatLoader = () => Promise.reject(new Error('Chat module unavailable'));

export class FeedDeskClient implements FeedDeskApi {
  readonly collector = new Collector();
  readonly translator = new Translator(BUNDLED_MESSAGES, 'tr');
  readonly unread = new UnreadCounter();
  private readonly emitter = new Emitter<FeedDeskEventMap>();
  private pending: Array<() => void> = [];
  private rt: Runtime | null = null;
  private remote: RemoteConfig | undefined;
  private screen: string | undefined;
  private localeTask: Promise<void> | null = null;
  private warmed = false;
  private background: 'idle' | 'scheduled' | 'done' = 'idle';
  private timers: Array<() => void> = [];
  private readonly sections = new Set<SupportHandle>();

  constructor(
    private readonly platform: Platform,
    private readonly store: KeyValueStore = createLocalStore(),
  ) {
    this.unread.onChange((n) => {
      this.rt?.widget.setUnread(n);
      this.refreshSections();
      this.emitter.emit('unread', n);
    });
    this.translator.onChange(() => this.refreshSections());
  }

  get initialized(): boolean {
    return this.rt !== null;
  }

  get features(): Features {
    return featuresOf(this.remote);
  }

  init(options: InitOptions): void {
    if (this.rt || typeof window === 'undefined') return;
    if (!options || typeof options.key !== 'string' || !options.key) {
      window.console?.warn?.('[FeedDesk] init: "key" is required');
      return;
    }
    const win = window as Window & typeof globalThis;
    const nativeFetch = win.fetch.bind(win);
    const locale = this.resolveLanguage(options, win);
    const api = new ApiClient({
      baseUrl: options.apiUrl || DEFAULT_API_URL,
      key: options.key,
      fetch: nativeFetch,
      language: () => locale,
    });
    const identity = new Identity(api, this.store, options.key, {
      locale: () => locale,
      timezone,
      ...(options.appVersion ? { appVersion: options.appVersion } : {}),
    });
    api.setAuth(identity);
    this.remote = identity.cachedConfig();
    const feedback = new FeedbackService(api, this.collector, {
      maskPII: () => this.maskPII(),
      context: (pii) => this.context(pii),
    });
    const widget = new Widget(
      this.widgetSettings(options, locale),
      {
        translator: this.translator,
        entries: () => this.entries(),
        tabs: () => this.tabs(),
        prepare: () => this.prepareLocale(),
        onOpen: (view) => {
          this.warmup();
          this.emitter.emit('open', { view });
        },
        onClose: () => this.emitter.emit('close', undefined),
      },
      win.document,
    );
    const content = new ContentService(api);
    const seen = new ChangelogSeen(this.store, options.key);
    const inbox = new InboxState(new InboxService(api));
    const chat = new ChatBridge(this.platform.loadChat ?? missingChat, () => this.chatHost());
    const engagement = new Engagement({
      inbox,
      unread: this.unread,
      seen,
      content,
      chat,
      features: () => this.features,
      supports: (kind) => (kind === 'survey' ? this.features.retention : true),
      showNotice: (n) => widget.showNotice(n),
      open: (link, item) => void this.openLink(link, item.payload),
      refreshTabs: () => widget.refreshTabs(),
    });
    const board = new BoardState(new BoardService(api));
    const retention = new RetentionService(api);
    const prefs = new PreferencesService(api);
    const offers = new OfferTracker(retention, () => options.onOfferTapped);
    this.rt = { options, win, api, identity, feedback, widget, locale, content, seen, inbox, chat, engagement, board, prefs, retention, offers, myFeedback: new MyFeedbackService(api) };
    identity.onConfig((config) => this.applyRemote(config));
    this.collector.install(win, {
      capture: options.capture ?? {},
      skipUrl: (url) => this.isOwnUrl(url),
      ignoreElement: (el) => el === widget.host || widget.host.contains(el),
    });
    if (this.widgetSettings(options, locale).showLauncher) this.whenReady(win, () => widget.mount());
    if (identity.hasSession()) this.scheduleBackground();
    this.pending.splice(0).forEach((fn) => fn());
  }

  identify(userId: string | null, traits?: UserTraits): void {
    if (!this.rt) return this.defer(() => this.identify(userId, traits));
    const rt = this.rt;
    rt.identity.setUser(userId, traits ?? {});
    setTimeout(() => void rt.identity.ensure().catch(() => undefined), 0);
    this.scheduleBackground();
  }

  reset(): void {
    if (!this.rt) return this.defer(() => this.reset());
    const rt = this.rt;
    rt.widget.close();
    rt.widget.showNotice(null);
    rt.chat.destroy();
    rt.inbox.clear();
    rt.board = new BoardState(new BoardService(rt.api));
    rt.offers = new OfferTracker(rt.retention, () => rt.options.onOfferTapped);
    rt.prefs.clear();
    this.unread.reset();
    rt.identity.reset();
    this.background = 'idle';
    this.warmed = false;
  }

  show(target?: TabId | FeedbackType | string, options?: ShowScopeOptions): void;
  show(options: ShowOptions): void;
  show(target?: TabId | FeedbackType | string | ShowOptions, options?: ShowScopeOptions): void {
    this.showResolved(showRequest(target, options));
  }

  private showResolved(request: ShowRequest): void {
    if (!this.rt) return this.defer(() => this.showResolved(request));
    const rt = this.rt;
    const { target: tab, scope } = request;
    const open = () =>
      this.whenReady(rt.win, () => {
        this.warnScope(rt, scope);
        void rt.widget.open(tab, {}, scope);
      });
    const wanted = scope ?? (tab ? [tab] : []);
    const needsConfig = !this.remote?.features && wanted.some((x) => (TAB_IDS as string[]).includes(x) && x !== 'feedback');
    if (!needsConfig) return open();
    rt.identity
      .ensure()
      .catch(() => undefined)
      .then(open);
  }

  mountSupportSection(target: HTMLElement | string, options: SupportSectionOptions = {}): () => void {
    let unmount: (() => void) | null = null;
    let active = true;
    const run = () => {
      if (active) unmount = this.attachSupport(target, options);
    };
    if (this.rt) run();
    else this.defer(run);
    return () => {
      active = false;
      unmount?.();
      unmount = null;
    };
  }

  private attachSupport(target: HTMLElement | string, options: SupportSectionOptions): () => void {
    const rt = this.rt!;
    const el = typeof target === 'string' ? rt.win.document.querySelector<HTMLElement>(target) : target;
    const load = this.platform.loadSupport;
    if (!el || !load) {
      rt.win.console?.warn?.(`[FeedDesk] mountSupportSection: ${el ? 'support module unavailable' : `target "${String(target)}" not found`}`);
      return () => undefined;
    }
    const deps: SupportSectionDeps = {
      translator: this.translator,
      settings: () => this.widgetSettings(rt.options, this.translator.code),
      rows: () => supportTabs(options.tabs, this.remote ? visibleTabs(this.features) : null),
      unread: () => this.chatUnread(),
      open: (tab) => this.show(tab, { exclusive: true }),
    };
    let section: SupportHandle | null = null;
    let active = true;
    if (!this.remote) void rt.identity.ensure().catch(() => undefined);
    Promise.all([load(), this.prepareLocale().catch(() => undefined)])
      .then(([module]) => {
        if (!active || this.rt !== rt) return;
        section = module.mount(el, options, deps);
        this.sections.add(section);
      })
      .catch(() => rt.win.console?.warn?.('[FeedDesk] mountSupportSection: support module failed to load'));
    return () => {
      active = false;
      if (!section) return;
      this.sections.delete(section);
      section.destroy();
      section = null;
    };
  }

  private refreshSections(): void {
    this.sections.forEach((s) => s.render());
  }

  private warnScope(rt: Runtime, scope: TabId[] | null): void {
    if (!scope || !this.remote || !resolveTabScope(visibleTabs(this.features), scope).fellBack) return;
    rt.win.console?.warn?.(`[FeedDesk] show: none of the requested tabs (${scope.join(', ')}) are enabled for this project; showing all visible tabs`);
  }

  openChat(): void {
    this.show('chat');
  }

  hide(): void {
    if (!this.rt) return this.defer(() => this.hide());
    this.rt.widget.close();
  }

  handleDeepLink(url: string): boolean {
    return this.openLink(url, null);
  }

  private openLink(url: string, payload: Record<string, unknown> | null): boolean {
    const link = parseDeepLink(url);
    const rt = this.rt;
    const inboxPayload = rt && url ? (rt.inbox.find(url)?.payload ?? null) : null;
    const offer = asOffer(payload) ?? asOffer(inboxPayload);
    if (!link && !offer) return false;
    const tab = link ? tabForLink(link) : null;
    if (!tab && !offer && link?.type !== 'survey') return false;
    if (link?.type === 'survey' && !link.id) return false;
    if (!rt) {
      this.defer(() => void this.openLink(url, payload));
      return true;
    }
    if (url) void rt.inbox.markLinkSeen(url);
    const go = () => {
      if (offer && (!tab || link?.type === 'offer')) return this.openStandalone(() => this.retentionView('offer', 'offer.badge', (m) => m.offerView(offer, rt.offers)));
      if (link?.type === 'survey') {
        if (this.features.retention) this.openSurvey({ id: link.id!, reasons: SURVEY_REASONS.slice() });
        return;
      }
      if (!tab || !link) return;
      const route: OpenRoute = {};
      if (link.id && tab === 'chat') route.child = () => rt.chat.threadView(link.id!);
      if (link.id && tab === 'board') route.child = () => new BoardDetailView(rt.board, link.id!);
      if (link.id && tab === 'feedback') route.child = () => new FeedbackDetailView(rt.myFeedback, link.id!);
      if (link.id && tab === 'roadmap') route.root = () => new RoadmapView(rt.content, link.id);
      this.whenReady(rt.win, () => void rt.widget.open(tab, route));
    };
    if (this.remote?.features) go();
    else
      rt.identity
        .ensure()
        .catch(() => undefined)
        .then(go);
    return true;
  }

  private openStandalone(view: () => View): void {
    const rt = this.rt;
    if (!rt) return;
    this.whenReady(rt.win, () => void rt.widget.open(undefined, { view }));
  }

  private openSurvey(survey: PendingSurvey): void {
    const rt = this.rt;
    if (!rt) return;
    this.store.set(surveyKey(survey.id), true);
    this.openStandalone(() =>
      this.retentionView(`survey:${survey.id}`, 'survey.title', (m) =>
        m.surveyView(rt.retention, survey, {
          tracker: rt.offers,
          bugForm: () => new FeedbackFormView('bug', this.formDeps()),
          featureForm: () => new FeedbackFormView('feature', this.formDeps(), { titleKey: 'survey.missing.title', placeholderKey: 'survey.missing.placeholder' }),
          openChat: this.features.chat ? () => this.openChat() : null,
        }),
      ),
    );
  }

  private retentionView(id: string, titleKey: string, build: (m: RetentionModule) => View): View {
    const load = this.platform.loadRetention ?? (() => Promise.reject(new Error('Retention module unavailable')));
    return new LazyView(id, titleKey, () => load().then(build));
  }

  private async checkSurvey(rt: Runtime): Promise<void> {
    if (!this.features.retention || !rt.identity.hasUser) return;
    const survey = await rt.retention.pending().catch(() => null);
    if (!survey || this.rt !== rt || rt.widget.isOpen || this.store.get(surveyKey(survey.id))) return;
    void rt.inbox.markLinkSeen(`feeddesk://survey/${survey.id}`);
    this.openSurvey(survey);
  }

  log(message: string, level: LogLevel = 'info'): void {
    this.collector.log(String(message), LEVELS.includes(level) ? level : 'info');
  }

  track(event: string, data?: Record<string, unknown>): void {
    this.collector.add('event', String(event), data);
  }

  setScreen(name: string): void {
    this.screen = String(name);
    this.collector.add('navigation', this.screen, { screen: this.screen });
  }

  setMarketingOptIn(optIn: boolean): void {
    if (!this.rt) return this.defer(() => this.setMarketingOptIn(optIn));
    const rt = this.rt;
    const value = Boolean(optIn);
    rt.identity.setMarketingOptIn(value);
    setTimeout(
      () =>
        void rt.prefs
          .setMarketingOptIn(value)
          .then(() => {
            if (value) void rt.engagement.refreshInbox();
          })
          .catch(() => undefined),
      0,
    );
  }

  on<K extends FeedDeskEventName>(event: K, callback: (payload: FeedDeskEventMap[K]) => void): () => void {
    return this.emitter.on(event, callback);
  }

  destroy(): void {
    this.collector.uninstall();
    this.timers.splice(0).forEach((cancel) => cancel());
    this.rt?.chat.destroy();
    this.rt?.widget.destroy();
    this.sections.forEach((s) => s.destroy());
    this.sections.clear();
    this.rt = null;
    this.pending = [];
    this.localeTask = null;
    this.warmed = false;
    this.background = 'idle';
  }

  private defer(fn: () => void): void {
    this.pending.push(fn);
  }

  private whenReady(win: Window, fn: () => void): void {
    if (win.document.body) fn();
    else win.document.addEventListener('DOMContentLoaded', fn, { once: true });
  }

  private scheduleBackground(): void {
    const rt = this.rt;
    if (!rt || this.background !== 'idle' || rt.options.inbox === false) return;
    this.background = 'scheduled';
    const win = rt.win;
    const run = () => {
      if (this.rt !== rt) return;
      this.background = 'done';
      void this.runBackground(rt);
    };
    const later = () => {
      const handle = win.setTimeout(() => {
        const idle = (win as unknown as { requestIdleCallback?: (cb: () => void, o: { timeout: number }) => number }).requestIdleCallback;
        if (idle) idle(run, { timeout: 3000 });
        else run();
      }, BACKGROUND_DELAY);
      this.timers.push(() => win.clearTimeout(handle));
    };
    if (win.document.readyState === 'complete') later();
    else win.addEventListener('load', later, { once: true });
  }

  private async runBackground(rt: Runtime): Promise<void> {
    try {
      await rt.identity.ensure();
    } catch {
      return;
    }
    this.warmup();
    await rt.engagement.start();
    await this.checkSurvey(rt);
  }

  private resolveLanguage(options: InitOptions, win: Window): string {
    const nav = win.navigator;
    const candidates = options.language
      ? [options.language]
      : [...(nav.languages ?? []), nav.language, this.remoteDefaultLanguage()];
    return resolveLocale(candidates, this.platform.availableLocales);
  }

  private remoteDefaultLanguage(): string | undefined {
    return this.remote?.project?.defaultLanguage;
  }

  private prepareLocale(): Promise<void> {
    const rt = this.rt;
    if (!rt) return Promise.resolve();
    if (rt.locale === 'tr' || this.translator.code === rt.locale) return Promise.resolve();
    this.localeTask ??= loadLocale(rt.locale, this.platform.availableLocales, this.platform.loadLocale, BUNDLED_MESSAGES).then(
      ({ code, messages, secondary }) => {
        this.translator.set(code, messages, secondary);
        rt.widget.update({ dir: isRtl(code) ? 'rtl' : 'ltr' });
      },
    );
    return this.localeTask;
  }

  private warmup(): void {
    const rt = this.rt;
    if (!rt) return;
    if (this.features.changelog) void rt.engagement.refreshChangelog();
    if (this.warmed) return;
    this.warmed = true;
    if (!rt.identity.isFresh()) {
      void rt.identity.ensure().catch(() => undefined);
      return;
    }
    rt.api
      .request<RemoteConfig>('GET', '/sdk/v1/config')
      .then((config) => config && rt.identity.updateConfig(config))
      .catch(() => undefined);
  }

  private applyRemote(config: RemoteConfig): void {
    const before = JSON.stringify(featuresOf(this.remote));
    this.remote = config;
    const rt = this.rt;
    if (!rt) return;
    const settings = this.widgetSettings(rt.options, this.translator.code);
    rt.widget.update(settings);
    if (settings.showLauncher) this.whenReady(rt.win, () => rt.widget.mount());
    if (before !== JSON.stringify(this.features)) rt.widget.refreshTabs();
    this.refreshSections();
  }

  private widgetSettings(options: InitOptions, code: string): WidgetSettings {
    const w = this.remote?.widget ?? {};
    return {
      theme: options.theme ?? w.theme ?? 'auto',
      color: options.color ?? this.remote?.project?.brandColor ?? '#14213D',
      position: options.position ?? w.position ?? 'bottom-right',
      showLauncher: options.showLauncher ?? w.showLauncher ?? true,
      dir: isRtl(code) ? 'rtl' : 'ltr',
      localColor: options.color !== undefined,
      appearance: parseAppearance(w.appearance),
    };
  }

  maskPII(): boolean {
    const local = this.rt?.options.privacy?.maskPII ?? true;
    return local || this.remote?.privacy?.piiMasking === true;
  }

  private context(pii: boolean): FeedbackContext {
    const rt = this.rt!;
    const options = rt.options;
    return buildContext(
      rt.win,
      {
        widgetLanguage: this.translator.code,
        ...(options.appVersion ? { appVersion: options.appVersion } : {}),
        ...(options.buildNumber ? { buildNumber: options.buildNumber } : {}),
        ...(this.screen ? { screen: this.screen } : {}),
      },
      pii,
    );
  }

  private chatHost(): ChatHost {
    const rt = this.rt!;
    return {
      api: rt.api,
      auth: rt.identity,
      key: rt.options.key,
      win: rt.win,
      t: this.translator.t,
      locale: () => this.translator.code,
      isOnline: () => rt.win.navigator.onLine !== false,
      context: () => maskValue(this.context(this.maskPII()), false) as FeedbackContext,
      onUnread: (n) => rt.engagement.chatUnread(n),
      onRead: (id) => rt.inbox.dropChat(id),
      offers: rt.offers,
      canOpenSection: (target) => {
        const tab = tabOf(target) as keyof Features;
        return (TAB_IDS as string[]).includes(tab) && tab !== 'chat' && this.features[tab] === true;
      },
      openSection: (target) => this.show(target),
    };
  }

  private isOwnUrl(url: string): boolean {
    const rt = this.rt;
    if (!rt) return false;
    try {
      return rt.api.isOwnUrl(new URL(url, rt.win.location.href).href);
    } catch {
      return false;
    }
  }

  private tabs(): TabDef[] {
    const rt = this.rt;
    if (!rt) return [];
    const f = this.features;
    const tabs: TabDef[] = [];
    if (f.feedback) tabs.push({ id: 'feedback', labelKey: 'tab.feedback', create: () => new HomeView(() => this.entries(), (ctx) => this.homeFooter(ctx)) });
    if (f.board) tabs.push({ id: 'board', labelKey: 'tab.board', create: () => this.boardView() });
    if (f.roadmap) tabs.push({ id: 'roadmap', labelKey: 'tab.roadmap', create: () => new RoadmapView(rt.content) });
    if (f.changelog) tabs.push({ id: 'changelog', labelKey: 'tab.changelog', create: () => new ChangelogView(rt.content, rt.seen), dot: () => rt.seen.hasNew() });
    if (f.chat) tabs.push({ id: 'chat', labelKey: 'tab.chat', create: () => rt.chat.homeView(), badge: () => this.chatUnread() });
    return tabs;
  }

  private homeFooter(ctx: ViewContext): HTMLElement | null {
    const rt = this.rt!;
    const parts: HTMLElement[] = [];
    if (rt.identity.hasUser || rt.identity.hasSession()) parts.push(myFeedbackSection(rt.myFeedback, ctx, (id) => new FeedbackDetailView(rt.myFeedback, id)));
    if (rt.identity.hasUser) parts.push(marketingToggle(rt.prefs, ctx.t, ctx.announce));
    return parts.length ? h('div', null, ...parts) : null;
  }

  private chatUnread(): number {
    const rt = this.rt;
    if (!rt) return 0;
    return rt.chat.unread() ?? rt.inbox.unreadChatConversations().length;
  }

  private boardView(): View {
    const rt = this.rt!;
    const board = rt.board;
    return new BoardView(
      {
        state: board,
        newRequest: (onDone) =>
          new FeedbackFormView('feature', this.formDeps(), {
            onSubmitted: (ctx) => {
              ctx.announce(`${ctx.t('success.title')} ${ctx.t('success.message')}`);
              ctx.back();
              onDone();
            },
          }),
      },
      (id) => new BoardDetailView(board, id),
    );
  }

  private entries(): HomeEntry[] {
    if (this.remote?.features?.feedback === false) return [];
    return FEEDBACK_TYPES.map((type) => ({
      id: type,
      icon: ICONS[type],
      titleKey: `type.${type}.title`,
      descriptionKey: `type.${type}.description`,
      createView: () => new FeedbackFormView(type, this.formDeps()),
    }));
  }

  private formDeps(): FeedbackFormDeps {
    const rt = this.rt!;
    return {
      emailKnown: () => Boolean(rt.identity.email),
      isOnline: () => rt.win.navigator.onLine !== false,
      loadScreenshot: () => this.platform.loadScreenshot(),
      capture: async (ctx, module) => {
        ctx.setHostHidden(true);
        await new Promise<void>((r) => rt.win.requestAnimationFrame(() => rt.win.requestAnimationFrame(() => r())));
        try {
          return await module.capture({ exclude: (n) => n === rt.widget.host, maxSize: MAX_IMAGE_SIDE });
        } finally {
          ctx.setHostHidden(false);
        }
      },
      submit: async (draft) => {
        const created = await rt.feedback.submit(draft);
        this.emitter.emit('submit', { id: created.id, number: created.number, type: draft.type });
      },
    };
  }
}
