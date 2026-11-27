import type { OfferPayload, PendingSurvey } from '../types';
import type { View } from '../ui/view';
import type { SurveyViewDeps } from '../ui/views/survey';
import type { OfferTracker } from './offer-tracker';
import type { RetentionApi } from './retention-service';

export interface RetentionModule {
  surveyView(api: RetentionApi, survey: PendingSurvey, deps: SurveyViewDeps): View;
  offerView(offer: OfferPayload, tracker: OfferTracker): View;
}

export type RetentionLoader = () => Promise<RetentionModule>;

export const RETENTION_GLOBAL = '__feeddeskRetention';
