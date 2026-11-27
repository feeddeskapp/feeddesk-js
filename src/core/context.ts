import { maskText, maskUrl } from '../capture/mask';
import { parseUserAgent } from '../capture/user-agent';
import type { FeedbackContext } from '../types';
import { SDK_NAME, SDK_VERSION } from '../version';

export interface ContextState {
  appVersion?: string;
  buildNumber?: string;
  screen?: string;
  widgetLanguage: string;
}

export function deviceLocale(win: Window): string {
  return win.navigator.language || 'tr-TR';
}

export function timezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

export function buildContext(win: Window, state: ContextState, pii: boolean): FeedbackContext {
  const ua = parseUserAgent(win.navigator.userAgent, win.navigator.maxTouchPoints || 0);
  const screen = state.screen ?? win.location.pathname;
  const ctx: FeedbackContext = {
    device: ua.device,
    os: ua.os,
    screen: pii ? maskText(screen) : screen,
    url: maskUrl(win.location.href, pii),
    locale: deviceLocale(win),
    viewport: { width: win.innerWidth, height: win.innerHeight },
    sdk: { name: SDK_NAME, version: SDK_VERSION },
    custom: {
      browser: ua.browser,
      browserVersion: ua.browserVersion,
      widgetLanguage: state.widgetLanguage,
      pixelRatio: win.devicePixelRatio || 1,
    },
  };
  if (ua.deviceModel) ctx.deviceModel = ua.deviceModel;
  if (ua.osVersion) ctx.osVersion = ua.osVersion;
  if (state.appVersion) ctx.appVersion = state.appVersion;
  if (state.buildNumber) ctx.buildNumber = state.buildNumber;
  const tz = timezone();
  if (tz) ctx.timezone = tz;
  return ctx;
}
