import { SDK_FEATURES } from '../version';
import type { ChatAuth } from './types';

export interface SocketLike {
  readonly connected: boolean;
  readonly active?: boolean;
  on(event: string, handler: (...args: any[]) => void): unknown;
  emit(event: string, ...args: unknown[]): unknown;
  connect(): unknown;
  disconnect(): unknown;
}

export interface SocketAuth {
  key: string;
  token: string;
  features: string[];
}

export interface SocketOptions {
  auth: (cb: (data: SocketAuth) => void) => void;
  transports: string[];
  reconnection: boolean;
  reconnectionDelay: number;
  reconnectionDelayMax: number;
  randomizationFactor: number;
  timeout: number;
  autoConnect: boolean;
}

export type SocketFactory = (url: string, options: SocketOptions) => SocketLike;

export interface RealtimeHandlers {
  onEvent(event: string, payload: any): void;
  onConnect(resumed: boolean): void;
  onDisconnect(): void;
}

export interface Scheduler {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
  random(): number;
}

const EVENTS = ['ready', 'message', 'conversation', 'typing', 'read'];

export function backoffDelay(attempt: number, random: number, base = 1000, max = 30_000): number {
  const raw = Math.min(max, base * Math.pow(2, Math.max(0, attempt)));
  return Math.round(raw * (0.5 + random));
}

export class RealtimeConnection {
  private socket: SocketLike | null = null;
  private attempts = 0;
  private timer: unknown = null;
  private everConnected = false;
  private stopped = false;
  private fatal = false;

  constructor(
    private readonly factory: SocketFactory,
    private readonly url: string,
    private readonly key: string,
    private readonly auth: ChatAuth,
    private readonly handlers: RealtimeHandlers,
    private readonly scheduler: Scheduler = {
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      random: Math.random,
    },
  ) {}

  get connected(): boolean {
    return this.socket?.connected === true;
  }

  start(): void {
    if (this.socket || this.stopped) return;
    const socket = this.factory(this.url, {
      auth: (cb) => {
        this.auth
          .token()
          .then((token) => cb({ key: this.key, token, features: [...SDK_FEATURES] }))
          .catch(() => cb({ key: this.key, token: '', features: [...SDK_FEATURES] }));
      },
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15_000,
      randomizationFactor: 0.5,
      timeout: 10_000,
      autoConnect: false,
    });
    this.socket = socket;
    socket.on('connect', () => {
      this.attempts = 0;
      const resumed = this.everConnected;
      this.everConnected = true;
      this.handlers.onConnect(resumed);
    });
    socket.on('disconnect', () => this.handlers.onDisconnect());
    socket.on('connect_error', (err: { message?: string } | undefined) => this.onConnectError(err?.message ?? ''));
    for (const event of EVENTS) socket.on(event, (payload: unknown) => this.handlers.onEvent(event, payload));
    socket.connect();
  }

  private onConnectError(message: string): void {
    if (this.stopped) return;
    if (message === 'INVALID_KEY') {
      this.fatal = true;
      this.socket?.disconnect();
      return;
    }
    if (message === 'SDK_SESSION_EXPIRED') {
      this.socket?.disconnect();
      this.auth
        .refresh()
        .catch(() => undefined)
        .then(() => this.schedule());
      return;
    }
    if (this.socket && this.socket.active === false) this.schedule();
  }

  private schedule(): void {
    if (this.stopped || this.fatal || this.timer) return;
    const delay = backoffDelay(this.attempts++, this.scheduler.random());
    this.timer = this.scheduler.setTimeout(() => {
      this.timer = null;
      if (!this.stopped && !this.connected) this.socket?.connect();
    }, delay);
  }

  nudge(): void {
    if (this.stopped || this.fatal || this.connected || !this.socket) return;
    if (this.timer) {
      this.scheduler.clearTimeout(this.timer);
      this.timer = null;
    }
    this.socket.connect();
  }

  emit(event: string, payload: unknown): void {
    if (this.connected) this.socket?.emit(event, payload);
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) this.scheduler.clearTimeout(this.timer);
    this.timer = null;
    this.socket?.disconnect();
    this.socket = null;
  }
}
