import { describe, expect, it, vi } from 'vitest';
import type { BoardApi } from '../src/board/board-service';
import { BoardState, canToggleVote, optimisticVote } from '../src/board/board-state';
import type { BoardItem } from '../src/types';

const item = (id: string, extra: Partial<BoardItem> = {}): BoardItem => ({
  id,
  number: 1,
  title: id,
  status: 'new',
  voteCount: 3,
  createdAt: '2026-11-01T00:00:00Z',
  commentCount: 0,
  voted: false,
  mine: false,
  ...extra,
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
}

function api(overrides: Partial<BoardApi> = {}): BoardApi {
  return {
    list: vi.fn(async () => ({ items: [item('a'), item('b', { mine: true, voted: true })], nextCursor: null, total: 2 })),
    item: vi.fn(async (id: string) => ({ ...item(id), comments: [] })),
    vote: vi.fn(async (id: string, value: boolean) => ({ id, voteCount: value ? 4 : 2, voted: value })),
    ...overrides,
  };
}

describe('vote rules', () => {
  it('author cannot remove their vote', () => {
    expect(canToggleVote({ mine: true, voted: true, voteCount: 1 })).toBe(false);
    expect(optimisticVote({ mine: true, voted: true, voteCount: 1 })).toEqual({ mine: true, voted: true, voteCount: 1 });
    expect(optimisticVote({ mine: false, voted: false, voteCount: 1 })).toEqual({ mine: false, voted: true, voteCount: 2 });
    expect(optimisticVote({ mine: false, voted: true, voteCount: 0 })).toEqual({ mine: false, voted: false, voteCount: 0 });
  });
});

describe('BoardState', () => {
  it('applies the vote optimistically, then reconciles with the server', async () => {
    const d = deferred<{ id: string; voteCount: number; voted: boolean }>();
    const a = api({ vote: vi.fn(() => d.promise) });
    const state = new BoardState(a);
    await state.reload();
    const run = state.toggleVote(state.items[0]!);
    expect(state.items[0]).toMatchObject({ voted: true, voteCount: 4 });
    expect(state.isPending('a')).toBe(true);
    await state.toggleVote(state.items[0]!);
    expect(a.vote).toHaveBeenCalledTimes(1);
    d.resolve({ id: 'a', voteCount: 10, voted: true });
    await run;
    expect(state.items[0]).toMatchObject({ voted: true, voteCount: 10 });
    expect(a.vote).toHaveBeenCalledWith('a', true);
  });

  it('rolls back on failure', async () => {
    const a = api({ vote: vi.fn(async () => Promise.reject(new Error('x'))) });
    const state = new BoardState(a);
    await state.reload();
    const changes: boolean[] = [];
    state.subscribe(() => changes.push(Boolean(state.items[0]!.voted)));
    await expect(state.toggleVote(state.items[0]!)).rejects.toThrow('x');
    expect(state.items[0]).toMatchObject({ voted: false, voteCount: 3 });
    expect(changes).toEqual([true, false]);
  });

  it('never calls the API to unvote the author', async () => {
    const a = api();
    const state = new BoardState(a);
    await state.reload();
    const res = await state.toggleVote(state.items[1]!);
    expect(res).toMatchObject({ voted: true, mine: true });
    expect(a.vote).not.toHaveBeenCalled();
  });

  it('unvotes with DELETE semantics and keeps the vote across item detail loads', async () => {
    const a = api({
      list: vi.fn(async () => ({ items: [item('a', { voted: true, voteCount: 5 })], nextCursor: null, total: 1 })),
      item: vi.fn(async () => ({ ...item('a', { voted: true, voteCount: 5 }), comments: [] })),
      vote: vi.fn(async (id: string, value: boolean) => ({ id, voteCount: 4, voted: value })),
    });
    const state = new BoardState(a);
    await state.reload();
    await state.toggleVote(state.items[0]!);
    expect(a.vote).toHaveBeenCalledWith('a', false);
    const detail = await state.loadItem('a');
    expect(detail).toMatchObject({ voted: false, voteCount: 4 });
  });

  it('paginates with the cursor and dedupes items', async () => {
    const list = vi
      .fn()
      .mockResolvedValueOnce({ items: [item('a'), item('b')], nextCursor: 'Mg', total: 3 })
      .mockResolvedValueOnce({ items: [item('b'), item('c')], nextCursor: null, total: 3 });
    const state = new BoardState(api({ list }));
    await state.reload({ sort: 'newest', q: 'dark' });
    expect(state.hasMore).toBe(true);
    await state.loadMore();
    expect(state.items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(list.mock.calls[0]![0]).toEqual({ sort: 'newest', q: 'dark', cursor: null });
    expect(list.mock.calls[1]![0]).toEqual({ sort: 'newest', q: 'dark', cursor: 'Mg' });
    await state.loadMore();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('ignores stale responses when the query changes', async () => {
    const first = deferred<{ items: BoardItem[]; nextCursor: null; total: number }>();
    const list = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ items: [item('z')], nextCursor: null, total: 1 });
    const state = new BoardState(api({ list }));
    const a = state.reload({ q: 'a' });
    await state.reload({ q: 'ab' });
    first.resolve({ items: [item('old')], nextCursor: null, total: 1 });
    await a;
    expect(state.items.map((i) => i.id)).toEqual(['z']);
  });
});
