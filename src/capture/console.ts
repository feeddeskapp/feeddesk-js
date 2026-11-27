import type { ConsoleEntry, LogLevel } from '../types';
import { formatArgs, stringify, truncate } from './format';
import type { RingBuffer } from './ring-buffer';

const LEVELS: LogLevel[] = ['log', 'info', 'warn', 'error', 'debug'];

export function patchConsole(buffer: RingBuffer<ConsoleEntry>, target: Console = console, win?: Window): () => void {
  const originals = new Map<LogLevel, (...args: unknown[]) => void>();
  let busy = false;
  const record = (level: LogLevel, message: string) => {
    buffer.push({ level, message: truncate(message), timestamp: new Date().toISOString() });
  };

  for (const level of LEVELS) {
    const original = target[level] as ((...args: unknown[]) => void) | undefined;
    if (typeof original !== 'function') continue;
    originals.set(level, original);
    target[level] = function (this: unknown, ...args: unknown[]) {
      if (!busy) {
        busy = true;
        try {
          record(level, formatArgs(args));
        } catch {
          busy = false;
        }
        busy = false;
      }
      return original.apply(this ?? target, args);
    } as Console[LogLevel];
  }

  const onError = (e: ErrorEvent) => record('error', e.error ? stringify(e.error) : `${e.message} (${e.filename}:${e.lineno}:${e.colno})`);
  const onRejection = (e: PromiseRejectionEvent) => record('error', `Unhandled rejection: ${stringify(e.reason)}`);
  win?.addEventListener('error', onError);
  win?.addEventListener('unhandledrejection', onRejection);

  return () => {
    originals.forEach((fn, level) => {
      target[level] = fn as Console[LogLevel];
    });
    win?.removeEventListener('error', onError);
    win?.removeEventListener('unhandledrejection', onRejection);
  };
}
