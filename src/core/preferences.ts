import type { ApiClient } from '../api/client';
import type { MarketingPreferences } from '../types';

export interface PreferencesApi {
  get(): Promise<MarketingPreferences>;
  setMarketingOptIn(value: boolean): Promise<MarketingPreferences>;
}

export class PreferencesService implements PreferencesApi {
  private cached: MarketingPreferences | null = null;

  constructor(private readonly api: ApiClient) {}

  get current(): MarketingPreferences | null {
    return this.cached;
  }

  async get(): Promise<MarketingPreferences> {
    const res = await this.api.request<MarketingPreferences>('GET', '/sdk/v1/preferences');
    this.cached = { marketingOptIn: Boolean(res?.marketingOptIn), marketingOptInAt: res?.marketingOptInAt ?? null };
    return this.cached;
  }

  async setMarketingOptIn(value: boolean): Promise<MarketingPreferences> {
    const res = await this.api.request<MarketingPreferences>('PATCH', '/sdk/v1/preferences', { marketingOptIn: value });
    this.cached = { marketingOptIn: Boolean(res?.marketingOptIn ?? value), marketingOptInAt: res?.marketingOptInAt ?? null };
    return this.cached;
  }

  clear(): void {
    this.cached = null;
  }
}
