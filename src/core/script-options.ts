import type { InitOptions, Position, Theme } from '../types';

const THEMES: Theme[] = ['light', 'dark', 'auto'];
const POSITIONS: Position[] = ['bottom-right', 'bottom-left'];

export function optionsFromDataset(data: DOMStringMap): InitOptions | null {
  const key = data.key?.trim();
  if (!key) return null;
  const opts: InitOptions = { key };
  if (data.api) opts.apiUrl = data.api;
  if (data.language) opts.language = data.language;
  if (data.color) opts.color = data.color;
  if (data.appVersion) opts.appVersion = data.appVersion;
  if (data.theme && (THEMES as string[]).includes(data.theme)) opts.theme = data.theme as Theme;
  if (data.position && (POSITIONS as string[]).includes(data.position)) opts.position = data.position as Position;
  if (data.launcher !== undefined) opts.showLauncher = !/^(false|0|no|off)$/i.test(data.launcher);
  if (data.maskPii !== undefined) opts.privacy = { maskPII: !/^(false|0|no|off)$/i.test(data.maskPii) };
  if (data.captureClicks !== undefined) opts.capture = { clicks: !/^(false|0|no|off)$/i.test(data.captureClicks) };
  return opts;
}

export function scriptBaseUrl(src: string | undefined, fallback: string): string {
  if (!src) return fallback;
  try {
    return new URL('.', src).href;
  } catch {
    return fallback;
  }
}
