import { FeedDeskClient, type FeedDeskApi, type Platform } from './core/client';
import { AVAILABLE_LOCALES } from './generated/locale-list';
import { LOCALE_IMPORTERS } from './generated/locale-imports';

export const npmPlatform: Platform = {
  availableLocales: AVAILABLE_LOCALES,
  loadLocale: (code) => {
    const importer = LOCALE_IMPORTERS[code];
    return importer ? importer().then((m) => m.default) : Promise.resolve(null);
  },
  loadScreenshot: () => import('./screenshot/module').then((m) => m.screenshotModule),
  loadChat: () => import('./chat/module').then((m) => m.chatModule),
  loadRetention: () => import('./retention/module').then((m) => m.retentionModule),
  loadSupport: () => import('./support/module').then((m) => m.supportModule),
};

export function createFeedDesk(): FeedDeskClient {
  return new FeedDeskClient(npmPlatform);
}

export const FeedDesk: FeedDeskClient = createFeedDesk();
export default FeedDesk;

export { FeedDeskClient };
export type { FeedDeskApi, Platform };
export { FeedDeskApiError } from './api/errors';
export { SDK_NAME, SDK_VERSION } from './version';
export { parseDeepLink } from './core/deeplink';
export type { ShowOptions, ShowScopeOptions } from './core/tab-scope';
export type { SupportSectionOptions } from './ui/support';
export type { DeepLink, DeepLinkType } from './core/deeplink';
export { renderMarkdown } from './markdown/markdown';
export type {
  AppearancePalette,
  BoardComment,
  BoardItem,
  BoardItemDetail,
  BoardSort,
  Breadcrumb,
  BreadcrumbType,
  CaptureOptions,
  ChangelogEntry,
  ChatAttachment,
  ChatMessage,
  ChatStatus,
  ConsoleEntry,
  FeedbackContext,
  FeedbackLogs,
  FeedbackType,
  FeedDeskEventMap,
  FeedDeskEventName,
  InboxItem,
  InboxKind,
  InitOptions,
  LogLevel,
  NetworkEntry,
  OfferPayload,
  OfferResult,
  OpenEvent,
  Position,
  PrivacyOptions,
  RemoteConfig,
  RoadmapColumn,
  RoadmapItem,
  RoadmapStatus,
  SubmitEvent,
  TabId,
  Theme,
  UserTraits,
  WidgetAppearance,
} from './types';
