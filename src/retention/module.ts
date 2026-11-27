import { OfferView, SurveyView } from '../ui/views/survey';
import { SurveyFlow } from './survey-flow';
import type { RetentionModule } from './types';

export const retentionModule: RetentionModule = {
  surveyView: (api, survey, deps) => new SurveyView(new SurveyFlow(api, survey), deps),
  offerView: (offer, tracker) => new OfferView(offer, tracker),
};
