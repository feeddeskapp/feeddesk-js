export type FeedbackType = 'bug' | 'feature' | 'general';
export type Theme = 'light' | 'dark' | 'auto';
export type Position = 'bottom-right' | 'bottom-left';
export type LogLevel = 'log' | 'info' | 'warn' | 'error' | 'debug';

export interface PrivacyOptions {
  maskPII?: boolean;
}

export interface CaptureOptions {
  console?: boolean;
  network?: boolean;
  navigation?: boolean;
  clicks?: boolean;
}

export interface InitOptions {
  key: string;
  apiUrl?: string;
  language?: string;
  theme?: Theme;
  color?: string;
  position?: Position;
  showLauncher?: boolean;
  appVersion?: string;
  buildNumber?: string;
  privacy?: PrivacyOptions;
  capture?: CaptureOptions;
  inbox?: boolean;
  onOfferTapped?: (offeringId: string, offer: OfferPayload) => void | Promise<OfferResult | void>;
  onOfferResult?: (offer: OfferPayload, result: OfferResult) => void;
}

export interface UserTraits {
  email?: string;
  name?: string;
  revenueCatAppUserId?: string;
  [key: string]: unknown;
}

export interface SubmitEvent {
  id: string;
  number: number;
  type: FeedbackType;
}

export interface OpenEvent {
  view: string;
}

export interface FeedDeskEventMap {
  open: OpenEvent;
  close: void;
  submit: SubmitEvent;
  unread: number;
}

export type FeedDeskEventName = keyof FeedDeskEventMap;

export interface RemoteConfig {
  project?: { id?: string; name?: string; brandColor?: string; defaultLanguage?: string };
  features?: { feedback?: boolean; chat?: boolean; board?: boolean; roadmap?: boolean; changelog?: boolean; retention?: boolean };
  privacy?: { piiMasking?: boolean };
  widget?: { position?: Position; theme?: Theme; showLauncher?: boolean; shakeToOpen?: boolean; appearance?: WidgetAppearance | null };
}

export interface AppearancePalette {
  primary?: string;
  onPrimary?: string;
  accent?: string;
  background?: string;
  surface?: string;
  text?: string;
  mutedText?: string;
  border?: string;
}

export interface WidgetAppearance {
  fontFamily: string | null;
  cornerRadius: number | null;
  colors: { light: AppearancePalette; dark: AppearancePalette };
}

export interface ConsoleEntry {
  level: LogLevel;
  message: string;
  timestamp: string;
}

export interface NetworkEntry {
  method: string;
  url: string;
  status: number;
  durationMs: number;
  timestamp: string;
  error?: string;
}

export type BreadcrumbType = 'navigation' | 'event' | 'log' | 'custom';

export interface Breadcrumb {
  type: BreadcrumbType;
  message: string;
  timestamp: string;
  data?: Record<string, unknown>;
}

export interface FeedbackLogs {
  console: ConsoleEntry[];
  network: NetworkEntry[];
  breadcrumbs: Breadcrumb[];
}

export interface FeedbackContext {
  device?: string;
  deviceModel?: string;
  os?: string;
  osVersion?: string;
  appVersion?: string;
  buildNumber?: string;
  screen?: string;
  url?: string;
  locale?: string;
  timezone?: string;
  viewport?: { width: number; height: number };
  sdk: { name: string; version: string };
  custom?: Record<string, unknown>;
}

export type TabId = 'feedback' | 'board' | 'roadmap' | 'changelog' | 'chat';

export type FeedbackStatus = 'new' | 'in_review' | 'planned' | 'closed' | string;
export type RoadmapStatus = 'planned' | 'in_progress' | 'released';

export interface BoardItem {
  id: string;
  number: number;
  title: string | null;
  description?: string | null;
  message?: string | null;
  status: FeedbackStatus;
  voteCount: number;
  createdAt: string;
  commentCount: number;
  roadmapItem?: { id: string; title: string; status: RoadmapStatus } | null;
  voted?: boolean;
  mine?: boolean;
}

export interface BoardComment {
  id: string;
  body: string;
  createdAt: string;
  fromTeam: boolean;
  authorName: string | null;
}

export interface BoardItemDetail extends BoardItem {
  comments: BoardComment[];
}

export interface BoardPage {
  items: BoardItem[];
  nextCursor: string | null;
  total: number;
}

export type BoardSort = 'votes' | 'newest';

export interface VoteResult {
  id: string;
  voteCount: number;
  voted: boolean;
}

export interface RoadmapItem {
  id: string;
  title: string;
  description: string | null;
  status: RoadmapStatus;
  releasedAt: string | null;
  voteCount: number;
  feedbackCount: number;
}

export interface RoadmapColumn {
  status: RoadmapStatus;
  items: RoadmapItem[];
}

export interface ChangelogEntry {
  id: string;
  title: string;
  body: string;
  version: string | null;
  publishedAt: string;
  roadmapItems: Array<{ id: string; title: string }>;
}

export type InboxKind = 'roadmap_released' | 'chat_reply' | 'feedback_reply' | 'changelog' | 'survey' | 'offer';

export interface InboxItem {
  id: string;
  kind: InboxKind | string;
  title: string;
  body: string;
  deepLink: string | null;
  payload: Record<string, unknown> | null;
  createdAt: string;
}

export interface ChatStatus {
  enabled: boolean;
  online: boolean;
  businessHours: unknown;
}

export interface ChatAttachment {
  id: string;
  kind: string;
  mimeType: string;
  size: number;
  fileName: string | null;
  width: number | null;
  height: number | null;
  url: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  sender: 'end_user' | 'team' | 'system';
  kind: 'text' | 'offer' | 'system' | string;
  body: string | null;
  payload: Record<string, unknown> | null;
  offerId?: string | null;
  createdAt: string;
  readAt: string | null;
  senderName: string | null;
  attachments: ChatAttachment[];
}

export interface MessagePage {
  items: ChatMessage[];
  hasMore: boolean;
  nextBefore: string | null;
  unread?: number;
}

export type SurveyReason = 'too_expensive' | 'not_using' | 'missing_feature' | 'technical_issue' | 'other';

export interface PendingSurvey {
  id: string;
  reasons: SurveyReason[];
  sentAt?: string | null;
}

export type SurveyNext = 'offer' | 'bug_report' | 'feature_request' | 'thanks';

export interface OfferPayload {
  offerId: string;
  offeringId: string;
  title: string;
  message: string;
  impressionId: string;
  purchaseMode: OfferPurchaseMode;
  packageId: string | null;
}

export type OfferPurchaseMode = 'paywall' | 'direct';

export type OfferResult = 'purchased' | 'cancelled' | 'unavailable';

export interface SurveyAnswer {
  next: SurveyNext;
  offer: OfferPayload | null;
  feedbackId: string | null;
}

export type OfferEventType = 'shown' | 'tapped' | 'dismissed' | 'purchased';

export interface MarketingPreferences {
  marketingOptIn: boolean;
  marketingOptInAt: string | null;
}

export interface MyFeedbackItem {
  id: string;
  number: number;
  type: FeedbackType;
  status: FeedbackStatus;
  title: string | null;
  preview: string;
  createdAt: string;
  updatedAt?: string;
  replyCount: number;
}

export interface MyFeedbackDetail {
  id: string;
  number: number;
  type: FeedbackType;
  status: FeedbackStatus;
  title: string | null;
  message: string;
  createdAt: string;
  mergedInto?: { id: string; number: number; status: FeedbackStatus } | null;
  roadmapItem?: { id: string; title: string; status: RoadmapStatus } | null;
  comments: BoardComment[];
}
