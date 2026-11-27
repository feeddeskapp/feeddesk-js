import type { OfferEventType, OfferPayload } from '../types';

export type OfferState = 'open' | 'tapped' | 'unavailable' | 'dismissed';

export interface OfferEvents {
  offerEvent(impressionId: string, type: OfferEventType): Promise<void>;
}

export type OfferTapHandler = (offeringId: string, offer: OfferPayload) => void;

export class OfferTracker {
  private readonly states = new Map<string, OfferState>();
  private readonly sent = new Set<string>();

  constructor(
    private readonly api: OfferEvents,
    private readonly handler: () => OfferTapHandler | undefined,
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
        handler(offer.offeringId, offer);
        next = 'tapped';
      } catch {
        next = 'unavailable';
      }
    }
    this.states.set(offer.impressionId, next);
    return next;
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
  };
}
