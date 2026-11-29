import type { ApiClient } from '../api/client';
import type { OfferTracker } from '../retention/offer-tracker';
import type { Translate } from '../i18n/translator';
import type { FeedbackContext } from '../types';
import type { View } from '../ui/view';

export interface ChatAuth {
  token(): Promise<string>;
  refresh(): Promise<string>;
}

export interface ChatHost {
  api: ApiClient;
  auth: ChatAuth;
  key: string;
  win: Window & typeof globalThis;
  t: Translate;
  locale(): string;
  isOnline(): boolean;
  context(): FeedbackContext;
  onUnread(total: number): void;
  onRead(conversationId: string): void;
  offers: OfferTracker;
  canOpenSection(target: string): boolean;
  openSection(target: string): void;
}

export interface ChatSession {
  start(): void;
  homeView(): View;
  threadView(conversationId: string): View;
  unread(): number;
  destroy(): void;
}

export interface ChatModule {
  createSession(host: ChatHost): ChatSession;
}

export type ChatLoader = () => Promise<ChatModule>;

export const CHAT_GLOBAL = '__feeddeskChat';
