import type { NetworkEntry } from '../types';
import type { RingBuffer } from './ring-buffer';

export type SkipPredicate = (url: string) => boolean;

const now = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());

function errorMessage(e: unknown): string {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

export function patchFetch(buffer: RingBuffer<NetworkEntry>, skip: SkipPredicate, win: Window & typeof globalThis): () => void {
  const original = win.fetch;
  if (typeof original !== 'function') return () => undefined;
  const wrapped = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    let url = '';
    let method = 'GET';
    try {
      if (typeof input === 'string') url = input;
      else if (input instanceof URL) url = input.href;
      else {
        url = input.url;
        method = input.method;
      }
      if (init?.method) method = init.method;
    } catch {
      url = '';
    }
    const promise = original.call(this ?? win, input, init);
    if (!url || skip(url)) return promise;
    const start = now();
    const timestamp = new Date().toISOString();
    method = method.toUpperCase();
    return promise.then(
      (res) => {
        buffer.push({ method, url, status: res.status, durationMs: Math.round(now() - start), timestamp });
        return res;
      },
      (err: unknown) => {
        buffer.push({ method, url, status: 0, durationMs: Math.round(now() - start), timestamp, error: errorMessage(err) });
        throw err;
      },
    );
  };
  win.fetch = wrapped as typeof fetch;
  return () => {
    if (win.fetch === wrapped) win.fetch = original;
  };
}

export function patchXhr(buffer: RingBuffer<NetworkEntry>, skip: SkipPredicate, win: Window & typeof globalThis): () => void {
  const Xhr = win.XMLHttpRequest;
  if (typeof Xhr !== 'function') return () => undefined;
  const proto = Xhr.prototype;
  const open = proto.open;
  const send = proto.send;
  const meta = new WeakMap<XMLHttpRequest, { method: string; url: string }>();

  proto.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    meta.set(this, { method: String(method).toUpperCase(), url: String(url) });
    return (open as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof proto.open;

  proto.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const info = meta.get(this);
    if (info && !skip(info.url)) {
      const start = now();
      const timestamp = new Date().toISOString();
      let error: string | undefined;
      const fail = (kind: string) => () => {
        error = kind;
      };
      this.addEventListener('error', fail('Network error'));
      this.addEventListener('timeout', fail('Timeout'));
      this.addEventListener('abort', fail('Aborted'));
      this.addEventListener('loadend', () => {
        const entry: NetworkEntry = { method: info.method, url: info.url, status: this.status, durationMs: Math.round(now() - start), timestamp };
        if (error) entry.error = error;
        buffer.push(entry);
      });
    }
    return send.call(this, body);
  };

  return () => {
    proto.open = open;
    proto.send = send;
  };
}
