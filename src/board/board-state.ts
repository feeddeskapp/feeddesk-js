import type { BoardItem, BoardItemDetail, BoardSort } from '../types';
import type { BoardApi } from './board-service';

export interface VoteState {
  voted: boolean;
  voteCount: number;
  mine: boolean;
}

export function canToggleVote(item: VoteState): boolean {
  return !(item.mine && item.voted);
}

export function optimisticVote(item: VoteState): VoteState {
  if (!canToggleVote(item)) return item;
  const voted = !item.voted;
  return { ...item, voted, voteCount: Math.max(0, item.voteCount + (voted ? 1 : -1)) };
}

type Listener = () => void;

export class BoardState {
  items: BoardItem[] = [];
  sort: BoardSort = 'votes';
  q = '';
  total = 0;
  nextCursor: string | null = null;
  loading = false;
  error = false;
  loaded = false;
  private request = 0;
  private readonly pending = new Set<string>();
  private readonly overrides = new Map<string, VoteState>();
  private listeners: Listener[] = [];

  constructor(private readonly api: BoardApi) {}

  subscribe(listener: Listener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private changed(): void {
    this.listeners.slice().forEach((l) => l());
  }

  get hasMore(): boolean {
    return this.nextCursor !== null;
  }

  isPending(id: string): boolean {
    return this.pending.has(id);
  }

  async reload(params: Partial<{ sort: BoardSort; q: string }> = {}): Promise<void> {
    if (params.sort) this.sort = params.sort;
    if (params.q !== undefined) this.q = params.q;
    this.items = [];
    this.nextCursor = null;
    this.loaded = false;
    for (const id of Array.from(this.overrides.keys())) if (!this.pending.has(id)) this.overrides.delete(id);
    await this.fetch(null);
  }

  async loadMore(): Promise<void> {
    if (this.loading || !this.nextCursor) return;
    await this.fetch(this.nextCursor);
  }

  private async fetch(cursor: string | null): Promise<void> {
    const token = ++this.request;
    this.loading = true;
    this.error = false;
    this.changed();
    try {
      const page = await this.api.list({ sort: this.sort, q: this.q, cursor });
      if (token !== this.request) return;
      const seen = new Set(this.items.map((i) => i.id));
      const fresh = (page.items ?? []).filter((i) => !seen.has(i.id)).map((i) => this.withOverride(i));
      this.items = cursor ? [...this.items, ...fresh] : fresh;
      this.nextCursor = page.nextCursor ?? null;
      this.total = page.total ?? this.items.length;
      this.loaded = true;
    } catch {
      if (token !== this.request) return;
      this.error = true;
    } finally {
      if (token === this.request) {
        this.loading = false;
        this.changed();
      }
    }
  }

  private withOverride<T extends BoardItem>(item: T): T {
    const o = this.overrides.get(item.id);
    return o ? { ...item, voted: o.voted, voteCount: o.voteCount } : item;
  }

  async loadItem(id: string): Promise<BoardItemDetail> {
    return this.merge(await this.api.item(id));
  }

  find(id: string): BoardItem | undefined {
    return this.items.find((i) => i.id === id);
  }

  merge<T extends BoardItem>(item: T): T {
    const merged = this.withOverride(item);
    this.items = this.items.map((i) => (i.id === item.id ? { ...i, ...merged, description: i.description ?? merged.description } : i));
    return merged;
  }

  private apply(id: string, state: VoteState): void {
    this.overrides.set(id, state);
    this.items = this.items.map((i) => (i.id === id ? { ...i, voted: state.voted, voteCount: state.voteCount } : i));
  }

  async toggleVote(item: BoardItem): Promise<VoteState> {
    const current: VoteState = this.overrides.get(item.id) ?? {
      voted: Boolean(item.voted),
      voteCount: item.voteCount,
      mine: Boolean(item.mine),
    };
    const base = { ...current, mine: Boolean(item.mine) };
    if (this.pending.has(item.id) || !canToggleVote(base)) return base;
    const next = optimisticVote(base);
    this.pending.add(item.id);
    this.apply(item.id, next);
    this.changed();
    try {
      const res = await this.api.vote(item.id, next.voted);
      const confirmed = { mine: base.mine, voted: Boolean(res.voted), voteCount: Number(res.voteCount) };
      this.apply(item.id, confirmed);
      return confirmed;
    } catch (e) {
      this.apply(item.id, base);
      throw e;
    } finally {
      this.pending.delete(item.id);
      this.changed();
    }
  }

  voteState(item: BoardItem): VoteState {
    return this.overrides.get(item.id) ?? { voted: Boolean(item.voted), voteCount: item.voteCount, mine: Boolean(item.mine) };
  }
}
