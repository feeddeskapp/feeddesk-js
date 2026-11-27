import type { ApiClient } from '../api/client';
import type { OfferEventType, PendingSurvey, SurveyAnswer, SurveyReason } from '../types';

export const SURVEY_REASONS: SurveyReason[] = ['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other'];

export interface RetentionApi {
  pending(): Promise<PendingSurvey | null>;
  open(surveyId: string): Promise<SurveyReason[] | null>;
  answer(surveyId: string, reason: SurveyReason, text?: string): Promise<SurveyAnswer>;
  offerEvent(impressionId: string, type: OfferEventType): Promise<void>;
}

const path = (id: string) => encodeURIComponent(id);

export class RetentionService implements RetentionApi {
  constructor(private readonly api: ApiClient) {}

  async pending(): Promise<PendingSurvey | null> {
    const res = await this.api.request<{ survey?: PendingSurvey | null }>('GET', '/sdk/v1/surveys/pending');
    return res?.survey ?? null;
  }

  async open(surveyId: string): Promise<SurveyReason[] | null> {
    const res = await this.api.request<{ reasons?: SurveyReason[] }>('POST', `/sdk/v1/surveys/${path(surveyId)}/open`);
    return Array.isArray(res?.reasons) ? res.reasons : null;
  }

  answer(surveyId: string, reason: SurveyReason, text?: string): Promise<SurveyAnswer> {
    const body: { reason: SurveyReason; text?: string } = { reason };
    const clean = text?.trim();
    if (clean) body.text = clean.slice(0, 2000);
    return this.api.request<SurveyAnswer>('POST', `/sdk/v1/surveys/${path(surveyId)}/answer`, body);
  }

  async offerEvent(impressionId: string, type: OfferEventType): Promise<void> {
    await this.api.request('POST', `/sdk/v1/offers/${path(impressionId)}/event`, { type });
  }
}
