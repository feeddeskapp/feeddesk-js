import type { ApiClient } from '../api/client';
import type { MyFeedbackDetail, MyFeedbackItem } from '../types';

export interface MyFeedbackApi {
  list(): Promise<MyFeedbackItem[]>;
  item(id: string): Promise<MyFeedbackDetail>;
}

export class MyFeedbackService implements MyFeedbackApi {
  constructor(private readonly api: ApiClient) {}

  async list(): Promise<MyFeedbackItem[]> {
    const res = await this.api.request<{ items?: MyFeedbackItem[] }>('GET', '/sdk/v1/feedback');
    return res?.items ?? [];
  }

  item(id: string): Promise<MyFeedbackDetail> {
    return this.api.request<MyFeedbackDetail>('GET', `/sdk/v1/feedback/${encodeURIComponent(id)}`);
  }
}
