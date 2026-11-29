import { describe, expect, it, vi } from 'vitest';
import { renderOfferCard } from '../src/retention/offer-card';
import { asOffer, OfferTracker } from '../src/retention/offer-tracker';
import type { RetentionApi } from '../src/retention/retention-service';
import { SurveyFlow } from '../src/retention/survey-flow';
import type { OfferPayload, OfferResult, SurveyAnswer } from '../src/types';

const offer: OfferPayload = { offerId: 'o1', offeringId: 'winback', title: 'Size özel %50', message: '3 ay yarı fiyat', impressionId: 'imp1', purchaseMode: 'paywall', packageId: null };

function api(answer: Partial<SurveyAnswer> | Error = { next: 'thanks', offer: null, feedbackId: 'f1' }): RetentionApi & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    pending: vi.fn(async () => null),
    open: vi.fn(async (id: string) => (calls.push(`open:${id}`), ['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other'] as const).slice()),
    answer: vi.fn(async (id: string, reason: string, text?: string) => {
      calls.push(`answer:${id}:${reason}:${text ?? ''}`);
      if (answer instanceof Error) throw answer;
      return { next: 'thanks', offer: null, feedbackId: null, ...answer } as SurveyAnswer;
    }),
    offerEvent: vi.fn(async (id: string, type: string) => void calls.push(`event:${id}:${type}`)),
  };
}

const survey = { id: 's1', reasons: [] };

describe('SurveyFlow', () => {
  it('opens once, requires a reason, and only sends text for "other"', async () => {
    const a = api();
    const flow = new SurveyFlow(a, survey);
    expect(flow.reasons).toEqual(['too_expensive', 'not_using', 'missing_feature', 'technical_issue', 'other']);
    await Promise.all([flow.open(), flow.open()]);
    expect(a.calls).toEqual(['open:s1']);
    expect(flow.canSubmit).toBe(false);
    expect(await flow.submit()).toBe('question');
    flow.select('not_using');
    flow.setText('ignored');
    await flow.submit();
    expect(a.calls[1]).toBe('answer:s1:not_using:');
    const other = new SurveyFlow(a, survey);
    other.select('other');
    other.setText('çok karmaşık');
    await other.submit();
    expect(a.calls[a.calls.length - 1]).toBe('answer:s1:other:çok karmaşık');
  });

  it.each([
    [{ next: 'offer', offer }, 'offer'],
    [{ next: 'offer', offer: null }, 'thanks'],
    [{ next: 'bug_report' }, 'bug_report'],
    [{ next: 'feature_request' }, 'feature_request'],
    [{ next: 'thanks' }, 'thanks'],
  ] as const)('branches on next=%o', async (answer, step) => {
    const flow = new SurveyFlow(api(answer as Partial<SurveyAnswer>), survey);
    flow.select('too_expensive');
    expect(await flow.submit()).toBe(step);
    expect(flow.offer).toEqual(step === 'offer' ? offer : null);
  });

  it('goes to error on failure and can retry; finish ends at thanks', async () => {
    const a = api(new Error('boom'));
    const flow = new SurveyFlow(a, survey);
    const steps: string[] = [];
    flow.onChange(() => steps.push(flow.step));
    flow.select('technical_issue');
    await flow.submit();
    expect(flow.step).toBe('error');
    expect(flow.canSubmit).toBe(true);
    (a.answer as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ next: 'offer', offer, feedbackId: 'f' });
    await flow.submit();
    expect(steps).toEqual(['question', 'submitting', 'error', 'submitting', 'offer']);
    flow.select('other');
    expect(flow.reason).toBe('technical_issue');
    flow.finish();
    expect(flow.step).toBe('thanks');
  });
});

describe('OfferTracker and card', () => {
  it('sends shown once, tapped calls onOfferTapped with the offering id', async () => {
    const a = api();
    const onTap = vi.fn();
    const tracker = new OfferTracker(a, () => onTap);
    const t = (k: string) => k;
    const card = renderOfferCard(offer, t, tracker);
    renderOfferCard(offer, t, tracker);
    expect(card.querySelector('.obadge')!.textContent).toBe('offer.badge');
    expect(card.querySelector('strong')!.textContent).toBe('Size özel %50');
    card.querySelector<HTMLButtonElement>('[data-k="offer-cta"]')!.click();
    await Promise.resolve();
    expect(onTap).toHaveBeenCalledWith('winback', offer);
    expect(a.calls).toEqual(['event:imp1:shown', 'event:imp1:tapped']);
    expect(tracker.state(offer)).toBe('tapped');
    expect(card.classList.contains('done')).toBe(true);
    expect(card.querySelector('[data-k="offer-cta"]')).toBeNull();
  });

  it('shows offer.unavailable when the host has no callback, and dismisses once', async () => {
    const a = api();
    const tracker = new OfferTracker(a, () => undefined);
    const announce = vi.fn();
    const dismissed = vi.fn();
    const card = renderOfferCard(offer, (k) => k, tracker, { announce, onDismissed: dismissed });
    card.querySelector<HTMLButtonElement>('[data-k="offer-cta"]')!.click();
    expect(card.querySelector('.onote')!.textContent).toBe('offer.unavailable');
    expect(announce).toHaveBeenCalledWith('offer.unavailable');
    card.querySelector<HTMLButtonElement>('[data-k="offer-dismiss"]')!.click();
    expect(dismissed).toHaveBeenCalledTimes(1);
    expect(tracker.state(offer)).toBe('dismissed');
    tracker.dismiss(offer);
    await Promise.resolve();
    expect(a.calls).toEqual(['event:imp1:shown', 'event:imp1:tapped', 'event:imp1:dismissed']);
  });

  it('parses offer payloads from chat messages', () => {
    expect(asOffer({ ...offer, extra: 1 })).toEqual(offer);
    expect(asOffer({ offeringId: 'x' })).toBeNull();
    expect(asOffer(null)).toBeNull();
  });

  it('treats a missing or unknown purchase mode as paywall and keeps direct offers', () => {
    const { purchaseMode: _m, packageId: _p, ...legacy } = offer;
    expect(asOffer(legacy)).toEqual(offer);
    expect(asOffer({ ...legacy, purchaseMode: 'other', packageId: '' })).toEqual(offer);
    expect(asOffer({ ...legacy, purchaseMode: 'direct', packageId: 'credit_1' })).toEqual({ ...offer, purchaseMode: 'direct', packageId: 'credit_1' });
  });

  it('hands a direct offer to onOfferTapped, or shows unavailable without one', () => {
    const direct: OfferPayload = { ...offer, impressionId: 'imp2', purchaseMode: 'direct', packageId: 'credit_1' };
    const onTap = vi.fn();
    const card = renderOfferCard(direct, (k) => k, new OfferTracker(api(), () => onTap));
    card.querySelector<HTMLButtonElement>('[data-k="offer-cta"]')!.click();
    expect(onTap).toHaveBeenCalledWith('winback', direct);
    const bare = renderOfferCard(direct, (k) => k, new OfferTracker(api(), () => undefined));
    bare.querySelector<HTMLButtonElement>('[data-k="offer-cta"]')!.click();
    expect(bare.querySelector('.onote')!.textContent).toBe('offer.unavailable');
  });
});

describe('onOfferResult', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));

  it('forwards a purchase returned by onOfferTapped with the offer and reports purchased', async () => {
    const a = api();
    const onResult = vi.fn();
    const tracker = new OfferTracker(a, () => async () => 'purchased' as OfferResult, () => onResult);
    expect(tracker.tap(offer)).toBe('tapped');
    await flush();
    expect(onResult).toHaveBeenCalledWith(offer, 'purchased');
    expect(a.calls).toEqual(['event:imp1:tapped', 'event:imp1:purchased']);
  });

  it('forwards cancelled without a purchased event', async () => {
    const a = api();
    const onResult = vi.fn();
    const tracker = new OfferTracker(a, () => () => Promise.resolve<OfferResult>('cancelled'), () => onResult);
    tracker.tap(offer);
    await flush();
    expect(onResult).toHaveBeenCalledWith(offer, 'cancelled');
    expect(a.calls).toEqual(['event:imp1:tapped']);
  });

  it('stays silent for handlers that return nothing or reject', async () => {
    const onResult = vi.fn();
    new OfferTracker(api(), () => () => undefined, () => onResult).tap(offer);
    new OfferTracker(api(), () => () => Promise.resolve(), () => onResult).tap(offer);
    new OfferTracker(api(), () => () => Promise.reject(new Error('x')), () => onResult).tap(offer);
    await flush();
    expect(onResult).not.toHaveBeenCalled();
  });

  it('reports unavailable when nothing handles the tap', () => {
    const onResult = vi.fn();
    const tracker = new OfferTracker(api(), () => undefined, () => onResult);
    expect(tracker.tap(offer)).toBe('unavailable');
    expect(onResult).toHaveBeenCalledWith(offer, 'unavailable');
  });

  it('ignores a throwing listener', async () => {
    const a = api();
    const boom = () => {
      throw new Error('boom');
    };
    const tracker = new OfferTracker(a, () => async () => 'purchased' as OfferResult, () => boom);
    expect(tracker.tap(offer)).toBe('tapped');
    await flush();
    expect(a.calls).toEqual(['event:imp1:tapped', 'event:imp1:purchased']);
    expect(new OfferTracker(api(), () => undefined, () => boom).tap(offer)).toBe('unavailable');
  });
});
