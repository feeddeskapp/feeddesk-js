import type { OfferPayload, PendingSurvey, SurveyReason } from '../types';
import { asOffer } from './offer-tracker';
import { SURVEY_REASONS, type RetentionApi } from './retention-service';

export type SurveyStep = 'question' | 'submitting' | 'error' | 'offer' | 'bug_report' | 'feature_request' | 'thanks';

export class SurveyFlow {
  step: SurveyStep = 'question';
  reason: SurveyReason | null = null;
  text = '';
  offer: OfferPayload | null = null;
  feedbackId: string | null = null;
  reasons: SurveyReason[];
  private opened: Promise<void> | null = null;
  private listeners: Array<() => void> = [];

  constructor(
    private readonly api: RetentionApi,
    readonly survey: PendingSurvey,
  ) {
    this.reasons = survey.reasons?.length ? survey.reasons.filter((r) => SURVEY_REASONS.includes(r)) : SURVEY_REASONS.slice();
  }

  onChange(listener: () => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private changed(): void {
    this.listeners.slice().forEach((l) => l());
  }

  open(): Promise<void> {
    this.opened ??= this.api
      .open(this.survey.id)
      .then((reasons) => {
        const valid = reasons?.filter((r) => SURVEY_REASONS.includes(r));
        if (valid?.length && this.step === 'question') {
          this.reasons = valid;
          this.changed();
        }
      })
      .catch(() => undefined);
    return this.opened;
  }

  select(reason: SurveyReason): void {
    if (this.step !== 'question' && this.step !== 'error') return;
    if (!this.reasons.includes(reason)) return;
    this.reason = reason;
    this.changed();
  }

  setText(text: string): void {
    this.text = text;
  }

  get canSubmit(): boolean {
    return this.reason !== null && (this.step === 'question' || this.step === 'error');
  }

  async submit(): Promise<SurveyStep> {
    if (!this.canSubmit || !this.reason) return this.step;
    this.step = 'submitting';
    this.changed();
    try {
      const res = await this.api.answer(this.survey.id, this.reason, this.reason === 'other' ? this.text : undefined);
      this.feedbackId = res?.feedbackId ?? null;
      this.offer = res?.next === 'offer' ? asOffer(res.offer) : null;
      this.step = this.offer ? 'offer' : res?.next === 'bug_report' || res?.next === 'feature_request' ? res.next : 'thanks';
    } catch {
      this.step = 'error';
    }
    this.changed();
    return this.step;
  }

  finish(): void {
    if (this.step === 'thanks') return;
    this.step = 'thanks';
    this.changed();
  }
}
