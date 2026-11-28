import { FeedDeskClient } from '../core/client';
import { createGlobalApi, drainQueue, type GlobalFeedDesk } from '../core/global';
import { optionsFromDataset, scriptBaseUrl } from '../core/script-options';
import { AVAILABLE_LOCALES } from '../generated/locale-list';
import type { Messages } from '../i18n/types';
import { createScriptChatLoader } from '../chat/script-loader';
import { createScriptChunkLoader } from '../core/chunk-loader';
import { RETENTION_GLOBAL, type RetentionModule } from '../retention/types';
import { SUPPORT_GLOBAL, type SupportModule } from '../support/types';
import { createScriptScreenshotLoader } from '../screenshot/script-loader';
import { DEFAULT_API_URL } from '../version';

(function bootstrap() {
  const w = window as unknown as { FeedDesk?: GlobalFeedDesk | ((...a: unknown[]) => void) & { q?: unknown[] } };
  const existing = w.FeedDesk as (GlobalFeedDesk & { q?: unknown[] }) | undefined;
  if (existing && (existing as GlobalFeedDesk).loaded) return;

  const script =
    (document.currentScript as HTMLScriptElement | null) ??
    document.querySelector<HTMLScriptElement>('script[data-key][src*="feeddesk"]');
  const dataset = script?.dataset ?? {};
  const base = scriptBaseUrl(script?.src, `${(dataset.api || DEFAULT_API_URL).replace(/\/+$/, '')}/widget/v1/`);
  const nativeFetch = window.fetch.bind(window);

  const client = new FeedDeskClient({
    availableLocales: AVAILABLE_LOCALES,
    loadLocale: (code) =>
      nativeFetch(`${base}i18n/${code}.json`, { credentials: 'omit' }).then((r) => (r.ok ? (r.json() as Promise<Messages>) : null)),
    loadScreenshot: createScriptScreenshotLoader(base),
    loadChat: createScriptChatLoader(base),
    loadRetention: createScriptChunkLoader<RetentionModule>(`${base}feeddesk-retention.js`, RETENTION_GLOBAL),
    loadSupport: createScriptChunkLoader<SupportModule>(`${base}feeddesk-support.js`, SUPPORT_GLOBAL),
  });
  const api = createGlobalApi(client);
  const queue = existing?.q;
  w.FeedDesk = api;
  const { hasInit } = drainQueue(api, queue);
  if (!hasInit) {
    const opts = optionsFromDataset(dataset);
    if (opts) client.init(opts);
  }
})();
