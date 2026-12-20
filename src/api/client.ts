import { SDK_FEATURES } from '../version';
import { FeedDeskApiError } from './errors';

export interface AuthProvider {
  token(): Promise<string>;
  refresh(): Promise<string>;
}

export interface ApiClientOptions {
  baseUrl: string;
  key: string;
  fetch: typeof fetch;
  language: () => string;
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export function query(params: Record<string, string | number | null | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

export class ApiClient {
  private auth: AuthProvider | null = null;
  readonly baseUrl: string;

  constructor(private readonly opts: ApiClientOptions) {
    this.baseUrl = opts.baseUrl.replace(/\/+$/, '');
  }

  setAuth(auth: AuthProvider): void {
    this.auth = auth;
  }

  isOwnUrl(url: string): boolean {
    return url.startsWith(this.baseUrl + '/sdk/') || url.startsWith(this.baseUrl + '/widget/');
  }

  async request<T>(method: HttpMethod, path: string, body?: unknown, authenticated = true): Promise<T> {
    if (!authenticated || !this.auth) return this.send<T>(method, path, body);
    const token = await this.auth.token();
    try {
      return await this.send<T>(method, path, body, token);
    } catch (e) {
      if (e instanceof FeedDeskApiError && e.isSessionExpired) {
        const fresh = await this.auth.refresh();
        return this.send<T>(method, path, body, fresh);
      }
      throw e;
    }
  }

  private async send<T>(method: HttpMethod, path: string, body?: unknown, token?: string): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-FeedDesk-Key': this.opts.key,
      'Accept-Language': this.opts.language(),
      'X-FeedDesk-Features': SDK_FEATURES.join(','),
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    let payload: BodyInit | undefined;
    if (typeof FormData !== 'undefined' && body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    let res: Response;
    try {
      res = await this.opts.fetch.call(globalThis, `${this.baseUrl}${path}`, { method, headers, body: payload, credentials: 'omit' });
    } catch (e) {
      throw new FeedDeskApiError(0, 'NETWORK_ERROR', e instanceof Error ? e.message : 'Network error');
    }
    const text = await res.text().catch(() => '');
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!res.ok) {
      const err = (data ?? {}) as { code?: string; message?: string | string[] };
      const message = Array.isArray(err.message) ? err.message.join('; ') : err.message;
      throw new FeedDeskApiError(res.status, err.code ?? 'UNKNOWN', message ?? res.statusText ?? 'Request failed');
    }
    return data as T;
  }
}
