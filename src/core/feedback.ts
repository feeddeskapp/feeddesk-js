import type { ApiClient } from '../api/client';
import type { Collector } from '../capture/collector';
import { maskCards, maskValue } from '../capture/mask';
import type { FeedbackContext, FeedbackLogs, FeedbackType } from '../types';

export type ImageKind = 'screenshot' | 'image';

export interface FeedbackDraft {
  type: FeedbackType;
  message: string;
  title?: string;
  rating?: number;
  email?: string;
  image?: Blob;
  imageKind?: ImageKind;
}

export interface FeedbackRequest {
  type: FeedbackType;
  message: string;
  title?: string;
  rating?: number;
  email?: string;
  attachmentIds: string[];
  context: FeedbackContext;
  logs: FeedbackLogs;
}

export interface FeedbackCreated {
  id: string;
  number: number;
}

export interface AttachmentCreated {
  id: string;
  url: string;
  width: number;
  height: number;
}

export interface FeedbackEnvironment {
  maskPII(): boolean;
  context(pii: boolean): FeedbackContext;
}

export class FeedbackService {
  constructor(
    private readonly api: ApiClient,
    private readonly collector: Collector,
    private readonly env: FeedbackEnvironment,
  ) {}

  async uploadImage(image: Blob, kind: ImageKind = 'screenshot'): Promise<AttachmentCreated> {
    const form = new FormData();
    const ext = image.type === 'image/webp' ? 'webp' : image.type === 'image/png' ? 'png' : 'jpg';
    form.append('file', image, `${kind}.${ext}`);
    form.append('kind', kind);
    return this.api.request<AttachmentCreated>('POST', '/sdk/v1/attachments', form);
  }

  build(draft: FeedbackDraft, attachmentIds: string[]): FeedbackRequest {
    const pii = this.env.maskPII();
    const clean = (s: string) => (pii ? maskCards(s) : s);
    const body: FeedbackRequest = {
      type: draft.type,
      message: clean(draft.message.trim()).slice(0, 5000),
      attachmentIds,
      context: maskValue(this.env.context(pii), false) as FeedbackContext,
      logs: this.collector.snapshot(pii),
    };
    const title = draft.title?.trim();
    if (title) body.title = clean(title).slice(0, 200);
    if (draft.type === 'general' && draft.rating && draft.rating >= 1 && draft.rating <= 5) body.rating = Math.round(draft.rating);
    const email = draft.email?.trim();
    if (email) body.email = email;
    return body;
  }

  async submit(draft: FeedbackDraft): Promise<FeedbackCreated> {
    const attachmentIds: string[] = [];
    if (draft.image) attachmentIds.push((await this.uploadImage(draft.image, draft.imageKind)).id);
    return this.api.request<FeedbackCreated>('POST', '/sdk/v1/feedback', this.build(draft, attachmentIds));
  }
}
