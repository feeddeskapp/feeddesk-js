import type { ApiClient, AuthProvider } from '../api/client';
import { isSecretKey, REDACTED } from '../capture/mask';
import { hash, uuid } from '../core/ids';
import type { KeyValueStore } from '../core/storage';
import type { RemoteConfig, UserTraits } from '../types';

export const ANON_KEY = 'feeddesk:anon';
export const sessionKey = (publishableKey: string) => `feeddesk:session:${hash(publishableKey)}`;

export interface IdentifyRequest {
  anonymousId: string;
  userId?: string;
  email?: string;
  name?: string;
  traits?: Record<string, unknown>;
  revenueCatAppUserId?: string;
  adaptyProfileId?: string;
  locale: string;
  timezone?: string;
  platform: 'web';
  appVersion?: string;
  marketingOptIn?: boolean;
}

export interface IdentifyResponse {
  endUserId: string;
  token: string;
  expiresAt: string;
  config?: RemoteConfig;
}

export interface SessionRecord {
  token: string;
  expiresAt: string;
  endUserId: string;
  fingerprint: string;
  config?: RemoteConfig;
}

export interface IdentityEnv {
  locale(): string;
  timezone(): string | undefined;
  appVersion?: string;
}

const RESERVED = ['email', 'name', 'revenueCatAppUserId', 'adaptyProfileId'];

function cleanTraits(traits: UserTraits): Record<string, unknown> | undefined {
  const out: Record<string, unknown> = {};
  let n = 0;
  for (const [k, v] of Object.entries(traits)) {
    if (RESERVED.includes(k) || v === undefined) continue;
    if (n++ >= 50) break;
    out[k] = isSecretKey(k) ? REDACTED : v;
  }
  return n ? out : undefined;
}

export class Identity implements AuthProvider {
  private userId: string | null = null;
  private traits: UserTraits = {};
  private marketingOptIn: boolean | undefined;
  private inflight: Promise<SessionRecord> | null = null;
  private inflightFingerprint = '';
  private readonly storageKey: string;
  private configListeners: Array<(c: RemoteConfig) => void> = [];

  constructor(
    private readonly api: ApiClient,
    private readonly store: KeyValueStore,
    publishableKey: string,
    private readonly env: IdentityEnv,
  ) {
    this.storageKey = sessionKey(publishableKey);
  }

  onConfig(listener: (c: RemoteConfig) => void): void {
    this.configListeners.push(listener);
  }

  get anonymousId(): string {
    let id = this.store.get<string>(ANON_KEY);
    if (!id || typeof id !== 'string') {
      id = uuid();
      this.store.set(ANON_KEY, id);
    }
    return id;
  }

  get email(): string | undefined {
    return typeof this.traits.email === 'string' && this.traits.email ? this.traits.email : undefined;
  }

  setUser(userId: string | null, traits: UserTraits = {}): void {
    this.userId = userId == null || userId === '' ? null : String(userId);
    this.traits = { ...traits };
  }

  setMarketingOptIn(value: boolean): void {
    this.marketingOptIn = value;
  }

  reset(): void {
    this.userId = null;
    this.traits = {};
    this.marketingOptIn = undefined;
    this.store.remove(this.storageKey);
    this.store.set(ANON_KEY, uuid());
  }

  payload(): IdentifyRequest {
    const t = this.traits;
    const body: IdentifyRequest = { anonymousId: this.anonymousId, locale: this.env.locale(), platform: 'web' };
    const tz = this.env.timezone();
    if (tz) body.timezone = tz;
    if (this.userId) body.userId = this.userId;
    if (typeof t.email === 'string') body.email = t.email;
    if (typeof t.name === 'string') body.name = t.name;
    if (typeof t.revenueCatAppUserId === 'string') body.revenueCatAppUserId = t.revenueCatAppUserId;
    if (typeof t.adaptyProfileId === 'string' && t.adaptyProfileId) body.adaptyProfileId = t.adaptyProfileId;
    const traits = cleanTraits(t);
    if (traits) body.traits = traits;
    if (this.env.appVersion) body.appVersion = this.env.appVersion;
    if (this.marketingOptIn !== undefined) body.marketingOptIn = this.marketingOptIn;
    return body;
  }

  cachedConfig(): RemoteConfig | undefined {
    return this.store.get<SessionRecord>(this.storageKey)?.config;
  }

  current(): SessionRecord | null {
    const s = this.store.get<SessionRecord>(this.storageKey);
    if (!s || typeof s !== 'object' || !s.token) return null;
    const exp = Date.parse(s.expiresAt);
    if (!Number.isFinite(exp) || exp - 60_000 <= Date.now()) return null;
    return s.fingerprint === hash(JSON.stringify(this.payload())) ? s : null;
  }

  hasSession(): boolean {
    const s = this.store.get<SessionRecord>(this.storageKey);
    return Boolean(s && typeof s === 'object' && s.token);
  }

  get hasUser(): boolean {
    return this.userId !== null;
  }

  isFresh(): boolean {
    return this.current() !== null;
  }

  async ensure(): Promise<SessionRecord> {
    if (this.inflight) await this.inflight.catch(() => undefined);
    return this.current() ?? this.identify();
  }

  identify(): Promise<SessionRecord> {
    const body = this.payload();
    const fingerprint = hash(JSON.stringify(body));
    if (this.inflight && this.inflightFingerprint === fingerprint) return this.inflight;
    this.inflightFingerprint = fingerprint;
    const run = this.api
      .request<IdentifyResponse>('POST', '/sdk/v1/identify', body, false)
      .then((res) => {
        const record: SessionRecord = { token: res.token, expiresAt: res.expiresAt, endUserId: res.endUserId, fingerprint };
        if (res.config) record.config = res.config;
        this.store.set(this.storageKey, record);
        if (res.config) this.publish(res.config);
        return record;
      })
      .finally(() => {
        if (this.inflight === run) this.inflight = null;
      });
    this.inflight = run;
    return run;
  }

  updateConfig(config: RemoteConfig): void {
    const s = this.store.get<SessionRecord>(this.storageKey);
    if (s && typeof s === 'object') this.store.set(this.storageKey, { ...s, config });
    this.publish(config);
  }

  token(): Promise<string> {
    return this.ensure().then((s) => s.token);
  }

  refresh(): Promise<string> {
    this.store.remove(this.storageKey);
    return this.identify().then((s) => s.token);
  }

  private publish(config: RemoteConfig): void {
    this.configListeners.forEach((l) => l(config));
  }
}
