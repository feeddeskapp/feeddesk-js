import { query, type ApiClient } from '../api/client';
import type { BoardItemDetail, BoardPage, BoardSort, VoteResult } from '../types';

export interface BoardQuery {
  sort: BoardSort;
  q?: string;
  cursor?: string | null;
}

export interface BoardApi {
  list(params: BoardQuery): Promise<BoardPage>;
  item(id: string): Promise<BoardItemDetail>;
  vote(id: string, value: boolean): Promise<VoteResult>;
}

export class BoardService implements BoardApi {
  constructor(private readonly api: ApiClient) {}

  list(params: BoardQuery): Promise<BoardPage> {
    return this.api.request<BoardPage>('GET', `/sdk/v1/board${query({ sort: params.sort, q: params.q?.trim(), cursor: params.cursor, limit: 20 })}`);
  }

  item(id: string): Promise<BoardItemDetail> {
    return this.api.request<BoardItemDetail>('GET', `/sdk/v1/board/${encodeURIComponent(id)}`);
  }

  vote(id: string, value: boolean): Promise<VoteResult> {
    return this.api.request<VoteResult>(value ? 'POST' : 'DELETE', `/sdk/v1/board/${encodeURIComponent(id)}/vote`);
  }
}
