import type { Breadcrumb, CaptureOptions, ConsoleEntry, FeedbackLogs, LogLevel, NetworkEntry } from '../types';
import { patchClicks, patchNavigation } from './breadcrumbs';
import { patchConsole } from './console';
import { truncate } from './format';
import { maskText, maskUrl, maskValue } from './mask';
import { patchFetch, patchXhr, type SkipPredicate } from './network';
import { RingBuffer } from './ring-buffer';

export interface CollectorInstallOptions {
  capture: CaptureOptions;
  skipUrl: SkipPredicate;
  ignoreElement: (el: Element) => boolean;
}

const isUrlCrumb = (b: Breadcrumb) => b.type === 'navigation' && !(b.data && 'screen' in b.data);

export class Collector {
  readonly console = new RingBuffer<ConsoleEntry>(50);
  readonly network = new RingBuffer<NetworkEntry>(50);
  readonly breadcrumbs = new RingBuffer<Breadcrumb>(50);
  private restore: Array<() => void> = [];

  install(win: Window & typeof globalThis, opts: CollectorInstallOptions): void {
    if (this.restore.length) return;
    const c = opts.capture;
    if (c.console !== false) this.restore.push(patchConsole(this.console, win.console, win));
    if (c.network !== false) {
      this.restore.push(patchFetch(this.network, opts.skipUrl, win));
      this.restore.push(patchXhr(this.network, opts.skipUrl, win));
    }
    if (c.navigation !== false) this.restore.push(patchNavigation(this.breadcrumbs, win));
    if (c.clicks === true) this.restore.push(patchClicks(this.breadcrumbs, win.document, opts.ignoreElement));
  }

  uninstall(): void {
    this.restore.splice(0).reverse().forEach((fn) => fn());
  }

  add(type: Breadcrumb['type'], message: string, data?: Record<string, unknown>): void {
    const crumb: Breadcrumb = { type, message: truncate(String(message)), timestamp: new Date().toISOString() };
    if (data && typeof data === 'object') crumb.data = data;
    this.breadcrumbs.push(crumb);
  }

  log(message: string, level: LogLevel = 'info'): void {
    this.add('log', message, { level });
  }

  snapshot(pii: boolean, base: string | undefined = typeof location !== 'undefined' ? location.href : undefined): FeedbackLogs {
    const text = (s: string) => (pii ? maskText(s) : (maskValue(s, false) as string));
    return {
      console: this.console.toArray().map((e) => ({ ...e, message: text(e.message) })),
      network: this.network.toArray().map((e) => {
        const entry: NetworkEntry = { ...e, url: maskUrl(e.url, pii, base) };
        if (e.error) entry.error = text(e.error);
        return entry;
      }),
      breadcrumbs: this.breadcrumbs.toArray().map((b) => {
        const crumb: Breadcrumb = {
          ...b,
          message: isUrlCrumb(b) ? maskUrl(b.message, pii, base) : text(b.message),
        };
        if (b.data) {
          const data = maskValue(b.data, pii) as Record<string, unknown>;
          if (isUrlCrumb(b) && typeof b.data.from === 'string') data.from = maskUrl(b.data.from, pii, base);
          crumb.data = data;
        }
        return crumb;
      }),
    };
  }
}
