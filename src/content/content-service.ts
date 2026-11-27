import type { ApiClient } from '../api/client';
import { hash } from '../core/ids';
import type { KeyValueStore } from '../core/storage';
import type { ChangelogEntry, RoadmapColumn } from '../types';

export const ROADMAP_STATUSES = ['planned', 'in_progress', 'released'] as const;

export interface ContentApi {
  roadmap(): Promise<RoadmapColumn[]>;
  changelog(): Promise<ChangelogEntry[]>;
}

export class ContentService implements ContentApi {
  private changelogTask: Promise<ChangelogEntry[]> | null = null;

  constructor(private readonly api: ApiClient) {}

  async roadmap(): Promise<RoadmapColumn[]> {
    const res = await this.api.request<{ columns?: RoadmapColumn[] }>('GET', '/sdk/v1/roadmap');
    const columns = res?.columns ?? [];
    return ROADMAP_STATUSES.map((status) => ({ status, items: columns.find((c) => c.status === status)?.items ?? [] }));
  }

  changelog(force = false): Promise<ChangelogEntry[]> {
    if (force || !this.changelogTask) {
      const task = this.api
        .request<{ items?: ChangelogEntry[] }>('GET', '/sdk/v1/changelog')
        .then((res) => (res?.items ?? []).slice().sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)));
      task.catch(() => {
        if (this.changelogTask === task) this.changelogTask = null;
      });
      this.changelogTask = task;
    }
    return this.changelogTask;
  }
}

export function latestPublishedAt(entries: readonly ChangelogEntry[]): string | null {
  let best: string | null = null;
  let bestTime = -Infinity;
  for (const e of entries) {
    const t = Date.parse(e.publishedAt);
    if (Number.isFinite(t) && t > bestTime) {
      bestTime = t;
      best = e.publishedAt;
    }
  }
  return best;
}

export class ChangelogSeen {
  private readonly key: string;
  private latest: string | null = null;
  private listeners: Array<(hasNew: boolean) => void> = [];

  constructor(
    private readonly store: KeyValueStore,
    publishableKey: string,
  ) {
    this.key = `feeddesk:changelog-seen:${hash(publishableKey)}`;
  }

  onChange(listener: (hasNew: boolean) => void): void {
    this.listeners.push(listener);
  }

  get lastSeen(): string | null {
    const v = this.store.get<string>(this.key);
    return typeof v === 'string' ? v : null;
  }

  update(entries: readonly ChangelogEntry[]): void {
    this.latest = latestPublishedAt(entries);
    this.emit();
  }

  hasNew(): boolean {
    if (!this.latest) return false;
    const seen = this.lastSeen;
    if (!seen) return true;
    return Date.parse(this.latest) > Date.parse(seen);
  }

  markSeen(): void {
    if (!this.latest || !this.hasNew()) return;
    this.store.set(this.key, this.latest);
    this.emit();
  }

  private emit(): void {
    const value = this.hasNew();
    this.listeners.forEach((l) => l(value));
  }
}
