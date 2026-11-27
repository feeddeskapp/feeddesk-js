export type ApiErrorCode =
  | 'INVALID_KEY'
  | 'SDK_SESSION_EXPIRED'
  | 'PLAN_LIMIT_REACHED'
  | 'VALIDATION_ERROR'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

export class FeedDeskApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode | string,
    message: string,
  ) {
    super(message);
    this.name = 'FeedDeskApiError';
  }

  get isSessionExpired(): boolean {
    return this.status === 401 && this.code !== 'INVALID_KEY';
  }

  get isUnavailable(): boolean {
    return this.status === 402 || this.code === 'PLAN_LIMIT_REACHED';
  }

  get isNetwork(): boolean {
    return this.status === 0;
  }
}
