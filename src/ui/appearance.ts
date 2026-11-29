import type { AppearancePalette, WidgetAppearance } from '../types';
import { brandTokens, contrastOn, parseHex } from './color';

export type ThemeMode = 'light' | 'dark';

export interface ThemeSource {
  color: string;
  localColor: boolean;
  appearance: WidgetAppearance;
}

export interface ThemeTokens {
  brand?: string;
  onBrand?: string;
  brandDark: boolean | null;
  ownPrimary: boolean;
  palette: AppearancePalette;
  accentRgb?: string;
  onAccent?: string;
  shadowRgb?: string;
  font?: string;
  radiusScale?: string;
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const FONT = /^[A-Za-z0-9][A-Za-z0-9 _-]*$/;
const KEYS: Array<keyof AppearancePalette> = ['primary', 'onPrimary', 'accent', 'background', 'surface', 'text', 'mutedText', 'border'];

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});

function parsePalette(raw: unknown): AppearancePalette {
  const src = record(raw);
  const out: AppearancePalette = {};
  for (const key of KEYS) {
    const value = src[key];
    if (typeof value === 'string' && HEX.test(value)) out[key] = value;
  }
  return out;
}

export function parseAppearance(raw: unknown): WidgetAppearance {
  const src = record(raw);
  const font = typeof src.fontFamily === 'string' ? src.fontFamily.trim() : '';
  const radius = src.cornerRadius;
  const colors = record(src.colors);
  return {
    fontFamily: FONT.test(font) ? font : null,
    cornerRadius: typeof radius === 'number' && Number.isInteger(radius) && radius >= 0 && radius <= 28 ? radius : null,
    colors: { light: parsePalette(colors.light), dark: parsePalette(colors.dark) },
  };
}

export function themeTokens(src: ThemeSource, mode: ThemeMode): ThemeTokens {
  const { fontFamily, cornerRadius, colors } = src.appearance;
  const palette = colors[mode];
  const ownPrimary = !src.localColor && palette.primary !== undefined;
  const base = brandTokens(ownPrimary ? palette.primary! : src.color);
  const accent = palette.accent ? parseHex(palette.accent)! : null;
  return {
    brand: base?.brand,
    onBrand: base ? (!src.localColor && palette.onPrimary) || base.onBrand : undefined,
    brandDark: base ? base.dark && !(ownPrimary && mode === 'dark') : null,
    ownPrimary,
    palette,
    accentRgb: accent?.join(','),
    onAccent: accent ? contrastOn(accent) : undefined,
    shadowRgb: mode === 'light' && palette.text ? parseHex(palette.text)!.join(',') : undefined,
    font: fontFamily ? `"${fontFamily}",` : undefined,
    radiusScale: cornerRadius === null ? undefined : String(cornerRadius / 12),
  };
}

export type StyleVars = Record<string, string | undefined>;

export function widgetVars(t: ThemeTokens): StyleVars {
  const p = t.palette;
  return {
    '--fd-brand': t.brand,
    '--fd-on-brand': t.onBrand,
    '--fd-accent': p.accent,
    '--fd-ac-rgb': t.accentRgb,
    '--fd-on-accent': t.onAccent,
    '--fd-accent-fg': t.onAccent,
    '--fd-bg': p.background,
    '--fd-surface': p.surface,
    '--fd-fg': p.text,
    '--fd-muted': p.mutedText,
    '--fd-border': p.border,
    '--fd-sh': t.shadowRgb,
    '--fd-rs': t.radiusScale,
    '--fd-ff': t.font,
  };
}

export function supportVars(t: ThemeTokens): StyleVars {
  const p = t.palette;
  return {
    '--br': t.brand && (!t.brandDark || t.ownPrimary) ? t.brand : undefined,
    '--ac': p.accent,
    '--acf': t.onAccent,
    '--bg': p.background,
    '--fg': p.text,
    '--mu': p.mutedText,
    '--b': p.border,
    '--rs': t.radiusScale,
    '--ff': t.font,
  };
}

export function applyStyleVars(el: HTMLElement, vars: StyleVars): void {
  for (const [name, value] of Object.entries(vars)) {
    if (value === undefined) el.style.removeProperty(name);
    else el.style.setProperty(name, value);
  }
}
