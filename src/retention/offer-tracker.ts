import type { OfferEventType, OfferPayload, OfferResult } from '../types';

export type OfferState = 'open' | 'tapped' | 'unavailable' | 'dismissed';

export interface OfferEvents {
  offerEvent(impressionId: string, type: OfferEventType): Promise<void>;
}

export type OfferTapHandler = (offeringId: string, offer: OfferPayload) => void | Promise<OfferResult | void>;

export type OfferResultHandler = (offer: OfferPayload, result: OfferResult) => void;

const OFFER_RESULTS: readonly OfferResult[] = ['purchased', 'cancelled', 'unavailable'];

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return !!value && typeof (value as PromiseLike<unknown>).then === 'function';
}

export class OfferTracker {
  private readonly states = new Map<string, OfferState>();
  private readonly sent = new Set<string>();

  constructor(
    private readonly api: OfferEvents,
    private readonly handler: () => OfferTapHandler | undefined,
    private readonly listener: () => OfferResultHandler | undefined = () => undefined,
  ) {}

  state(offer: OfferPayload): OfferState {
    return this.states.get(offer.impressionId) ?? 'open';
  }

  private send(offer: OfferPayload, type: OfferEventType): void {
    const key = `${offer.impressionId}:${type}`;
    if (this.sent.has(key)) return;
    this.sent.add(key);
    void this.api.offerEvent(offer.impressionId, type).catch(() => this.sent.delete(key));
  }

  shown(offer: OfferPayload): void {
    this.send(offer, 'shown');
  }

  tap(offer: OfferPayload): OfferState {
    this.send(offer, 'tapped');
    const handler = this.handler();
    let next: OfferState = 'unavailable';
    if (handler) {
      try {
        const returned = handler(offer.offeringId, offer);
        next = 'tapped';
        if (isThenable(returned)) returned.then((value) => this.settle(offer, value), () => undefined);
      } catch {
        next = 'unavailable';
      }
    } else {
      this.notify(offer, 'unavailable');
    }
    this.states.set(offer.impressionId, next);
    return next;
  }

  private settle(offer: OfferPayload, value: unknown): void {
    if (!OFFER_RESULTS.includes(value as OfferResult)) return;
    const result = value as OfferResult;
    if (result === 'purchased') this.send(offer, 'purchased');
    this.notify(offer, result);
  }

  private notify(offer: OfferPayload, result: OfferResult): void {
    const listener = this.listener();
    if (!listener) return;
    try {
      listener(offer, result);
    } catch {
      void 0;
    }
  }

  dismiss(offer: OfferPayload): void {
    this.send(offer, 'dismissed');
    this.states.set(offer.impressionId, 'dismissed');
  }
}

export function asOffer(payload: unknown): OfferPayload | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.impressionId !== 'string' || typeof p.offeringId !== 'string') return null;
  return {
    impressionId: p.impressionId,
    offeringId: p.offeringId,
    offerId: typeof p.offerId === 'string' ? p.offerId : '',
    title: typeof p.title === 'string' ? p.title : '',
    message: typeof p.message === 'string' ? p.message : '',
    purchaseMode: p.purchaseMode === 'direct' ? 'direct' : 'paywall',
    packageId: typeof p.packageId === 'string' && p.packageId ? p.packageId : null,
  };
}
