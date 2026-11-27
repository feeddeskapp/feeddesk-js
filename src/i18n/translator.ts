import type { LocaleLoader, Messages } from './types';

export type Translate = (key: string, params?: Record<string, string | number>) => string;

export class Translator {
  private messages: Messages = {};
  private secondary: Messages = {};
  private listeners: Array<() => void> = [];

  constructor(private readonly fallback: Messages, public code = 'tr') {}

  set(code: string, messages: Messages | null, secondary?: Messages | null): void {
    this.code = code;
    this.messages = messages ?? {};
    this.secondary = secondary ?? {};
    this.listeners.forEach((l) => l());
  }

  onChange(listener: () => void): void {
    this.listeners.push(listener);
  }

  readonly t: Translate = (key, params) => {
    const template = this.messages[key] ?? this.secondary[key] ?? this.fallback[key] ?? key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));
  };
}

export function missingKeys(messages: Messages, reference: Messages): number {
  let n = 0;
  for (const key of Object.keys(reference)) if (!(key in messages)) n++;
  return n;
}

export async function loadLocale(
  code: string,
  available: readonly string[],
  loader: LocaleLoader,
  bundled: Messages,
): Promise<{ code: string; messages: Messages; secondary?: Messages }> {
  if (code === 'tr') return { code: 'tr', messages: bundled };
  const chain = [code, 'en'].filter((c, i, all) => c !== 'tr' && available.includes(c) && all.indexOf(c) === i);
  for (const candidate of chain) {
    let messages: Messages | null = null;
    try {
      messages = await loader(candidate);
    } catch {
      continue;
    }
    if (!messages) continue;
    if (candidate !== 'en' && available.includes('en') && missingKeys(messages, bundled) > 0) {
      const secondary = await loader('en').catch(() => null);
      if (secondary) return { code: candidate, messages, secondary };
    }
    return { code: candidate, messages };
  }
  return { code: 'tr', messages: bundled };
}
