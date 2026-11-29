import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHAT_STYLES } from '../src/chat/styles';
import { FeedDeskClient, type Platform } from '../src/core/client';
import { sessionKey } from '../src/identity/identity';
import { BUNDLED_MESSAGES } from '../src/i18n/bundled';
import { Translator } from '../src/i18n/translator';
import { supportModule } from '../src/support/module';
import type { WidgetAppearance } from '../src/types';
import { parseAppearance, supportVars, themeTokens, widgetVars } from '../src/ui/appearance';
import { STYLES } from '../src/ui/styles';
import { SupportSection } from '../src/ui/support';
import { Widget, type WidgetSettings } from '../src/ui/widget';
import { future, memoryStore, mockFetch } from './helpers';

const EMPTY = parseAppearance(undefined);

const full: WidgetAppearance = parseAppearance({
  fontFamily: 'Inter',
  cornerRadius: 24,
  colors: {
    light: { primary: '#0055FF', onPrimary: '#FFFFFF', accent: '#FFD60A', background: '#FAFAFA', surface: '#F0F0F0', text: '#101010', mutedText: '#606060', border: '#DDDDDD' },
    dark: { primary: '#000000', accent: '#22C55E', background: '#0B0B0B', text: '#F5F5F5' },
  },
});

const settings = (over: Partial<WidgetSettings> = {}): WidgetSettings => ({
  theme: 'light',
  color: '#14213D',
  position: 'bottom-right',
  showLauncher: true,
  dir: 'ltr',
  localColor: false,
  appearance: EMPTY,
  ...over,
});

const translator = () => new Translator(BUNDLED_MESSAGES, 'tr');

const widget = (s: WidgetSettings) =>
  new Widget(s, { translator: translator(), entries: () => [], prepare: async () => undefined, onOpen: () => undefined, onClose: () => undefined });

const shellOf = (w: Widget) => w.host.shadowRoot!.querySelector<HTMLElement>('.fd')!;

const inlineVars = (el: HTMLElement) => {
  const out: Record<string, string> = {};
  for (let i = 0; i < el.style.length; i++) {
    const name = el.style.item(i);
    out[name] = el.style.getPropertyValue(name);
  }
  return out;
};

function fakeMedia(initial: boolean) {
  const listeners: Array<() => void> = [];
  const media = {
    matches: initial,
    addEventListener: (_: string, l: () => void) => listeners.push(l),
    removeEventListener: () => undefined,
  };
  vi.stubGlobal('matchMedia', () => media);
  return {
    set(dark: boolean) {
      media.matches = dark;
      listeners.forEach((l) => l());
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
});

describe('parseAppearance', () => {
  it('returns an empty appearance for missing or malformed input', () => {
    const empty = { fontFamily: null, cornerRadius: null, colors: { light: {}, dark: {} } };
    expect(parseAppearance(undefined)).toEqual(empty);
    expect(parseAppearance(null)).toEqual(empty);
    expect(parseAppearance('x')).toEqual(empty);
    expect(parseAppearance({ colors: 'red', fontFamily: 3, cornerRadius: '12' })).toEqual(empty);
  });

  it('keeps valid values', () => {
    expect(full.fontFamily).toBe('Inter');
    expect(full.cornerRadius).toBe(24);
    expect(full.colors.light.primary).toBe('#0055FF');
    expect(Object.keys(full.colors.light)).toHaveLength(8);
    expect(parseAppearance({ fontFamily: '  Open Sans  ' }).fontFamily).toBe('Open Sans');
    expect(parseAppearance({ fontFamily: 'IBM_Plex-Sans 2' }).fontFamily).toBe('IBM_Plex-Sans 2');
    expect(parseAppearance({ cornerRadius: 0 }).cornerRadius).toBe(0);
    expect(parseAppearance({ cornerRadius: 28 }).cornerRadius).toBe(28);
  });

  it('drops invalid colors, fonts and radii, including CSS injection attempts', () => {
    const parsed = parseAppearance({
      fontFamily: 'x";}body{display:none}',
      cornerRadius: 12.5,
      colors: {
        light: { primary: 'red;}', accent: '#12345', background: '#FFFFFF;color:red', text: 'rgb(0,0,0)', border: ' #FFFFFF', surface: 7, mutedText: '#abc', foo: '#000000' },
        dark: { primary: 'var(--x)', onPrimary: '#ZZZZZZ' },
      },
    });
    expect(parsed).toEqual({ fontFamily: null, cornerRadius: null, colors: { light: { mutedText: '#abc' }, dark: {} } });
    for (const font of ['', ' ', '-x', "Inter'", 'Inter,serif', 'Inter;', 'In\\ter', 'Inter)', 'Ïnter']) expect(parseAppearance({ fontFamily: font }).fontFamily).toBeNull();
    for (const r of [-1, 29, NaN, Infinity, '8', null]) expect(parseAppearance({ cornerRadius: r }).cornerRadius).toBeNull();
  });
});

describe('themeTokens', () => {
  it('matches the current brand behaviour for an empty appearance', () => {
    const t = themeTokens(settings(), 'dark');
    expect(widgetVars(t)).toEqual({
      '--fd-brand': 'rgb(20,33,61)',
      '--fd-on-brand': '#ffffff',
      '--fd-accent': undefined,
      '--fd-ac-rgb': undefined,
      '--fd-on-accent': undefined,
      '--fd-accent-fg': undefined,
      '--fd-bg': undefined,
      '--fd-surface': undefined,
      '--fd-fg': undefined,
      '--fd-muted': undefined,
      '--fd-border': undefined,
      '--fd-sh': undefined,
      '--fd-rs': undefined,
      '--fd-ff': undefined,
    });
    expect(t.brandDark).toBe(true);
    expect(themeTokens(settings({ color: '#FF6B4A' }), 'light').brandDark).toBe(false);
    expect(themeTokens(settings({ color: 'nope' }), 'light')).toMatchObject({ brand: undefined, onBrand: undefined, brandDark: null });
  });

  it('applies the palette for the resolved mode only', () => {
    const light = widgetVars(themeTokens(settings({ appearance: full }), 'light'));
    expect(light).toMatchObject({
      '--fd-brand': 'rgb(0,85,255)',
      '--fd-on-brand': '#FFFFFF',
      '--fd-accent': '#FFD60A',
      '--fd-ac-rgb': '255,214,10',
      '--fd-on-accent': '#14213D',
      '--fd-accent-fg': '#14213D',
      '--fd-bg': '#FAFAFA',
      '--fd-surface': '#F0F0F0',
      '--fd-fg': '#101010',
      '--fd-muted': '#606060',
      '--fd-border': '#DDDDDD',
      '--fd-sh': '16,16,16',
      '--fd-rs': '2',
      '--fd-ff': '"Inter",',
    });
    const dark = widgetVars(themeTokens(settings({ appearance: full }), 'dark'));
    expect(dark).toMatchObject({ '--fd-brand': 'rgb(0,0,0)', '--fd-on-brand': '#ffffff', '--fd-accent': '#22C55E', '--fd-on-accent': '#14213D', '--fd-bg': '#0B0B0B', '--fd-fg': '#F5F5F5', '--fd-surface': undefined, '--fd-sh': undefined });
  });

  it('gives the init color precedence over the palette primary and its onPrimary', () => {
    const t = themeTokens(settings({ appearance: full, color: '#FF6B4A', localColor: true }), 'light');
    expect(t.brand).toBe('rgb(255,107,74)');
    expect(t.onBrand).toBe('#ffffff');
    expect(t.palette.accent).toBe('#FFD60A');
  });

  it('falls back to the project color and keeps onPrimary when no palette primary is set', () => {
    const appearance = parseAppearance({ colors: { light: { onPrimary: '#000000' } } });
    const t = themeTokens(settings({ appearance, color: '#123456' }), 'light');
    expect(t.brand).toBe('rgb(18,52,86)');
    expect(t.onBrand).toBe('#000000');
    expect(themeTokens(settings({ appearance, color: '#123456' }), 'dark').onBrand).toBe('#ffffff');
  });

  it('keeps the dark-brand accent fallback only without a dark palette primary', () => {
    expect(themeTokens(settings({ appearance: full }), 'dark').brandDark).toBe(false);
    expect(themeTokens(settings({ appearance: full, localColor: true }), 'dark').brandDark).toBe(true);
    const lightOnly = parseAppearance({ colors: { light: { primary: '#000000' } } });
    expect(themeTokens(settings({ appearance: lightOnly }), 'light').brandDark).toBe(true);
    expect(themeTokens(settings({ appearance: lightOnly }), 'dark').brandDark).toBe(true);
  });

  it('computes readable text on custom accents', () => {
    const on = (accent: string) => themeTokens(settings({ appearance: parseAppearance({ colors: { light: { accent } } }) }), 'light').onAccent;
    expect(on('#FFFFFF')).toBe('#14213D');
    expect(on('#1D4ED8')).toBe('#ffffff');
    expect(on('#000000')).toBe('#ffffff');
  });

  it('scales radius from 12px', () => {
    const rs = (cornerRadius: number) => themeTokens(settings({ appearance: parseAppearance({ cornerRadius }) }), 'light').radiusScale;
    expect(rs(0)).toBe('0');
    expect(rs(12)).toBe('1');
    expect(rs(6)).toBe('0.5');
  });

  it('maps the support section variables', () => {
    expect(supportVars(themeTokens(settings(), 'light'))).toEqual({
      '--br': undefined,
      '--ac': undefined,
      '--acf': undefined,
      '--bg': undefined,
      '--fg': undefined,
      '--mu': undefined,
      '--b': undefined,
      '--rs': undefined,
      '--ff': undefined,
    });
    expect(supportVars(themeTokens(settings({ color: '#0055FF' }), 'light'))['--br']).toBe('rgb(0,85,255)');
    expect(supportVars(themeTokens(settings({ appearance: full }), 'dark'))).toMatchObject({ '--br': 'rgb(0,0,0)', '--ac': '#22C55E', '--bg': '#0B0B0B', '--fg': '#F5F5F5', '--rs': '2', '--ff': '"Inter",' });
  });
});

describe('styles', () => {
  const all = STYLES + CHAT_STYLES;

  it('routes accent tints, text on accent and shadows through variables', () => {
    expect(all).not.toMatch(/rgba\(255,107,74/);
    expect(all).not.toMatch(/rgba\(20,33,61/);
    expect(all).not.toMatch(/background:var\(--fd-accent\);color:#/);
    expect(STYLES).toContain('--fd-ac-rgb:255,107,74;--fd-on-accent:#14213D;--fd-accent-fg:#fff;--fd-sh:20,33,61;--fd-rs:1;');
    expect(STYLES).toContain('font:14px/1.45 var(--fd-ff,) system-ui,');
  });

  it('scales every non-round radius', () => {
    const values = Array.from(all.matchAll(/radius:([^;}]+)/g), (m) => m[1]!);
    const fixed = values.filter((v) => /\d+px/.test(v.replace(/calc\(\d+(?:\.\d+)?px\*var\(--fd-rs\)\)/g, '')));
    expect(fixed.every((v) => v === '999px' || v === '0')).toBe(true);
    expect(values).toContain('calc(18px*var(--fd-rs))');
  });
});

describe('widget', () => {
  it('sets only the brand variables when no appearance is configured', () => {
    const s = shellOf(widget(settings()));
    expect(inlineVars(s)).toEqual({ '--fd-brand': 'rgb(20,33,61)', '--fd-on-brand': '#ffffff' });
    expect(s.getAttribute('data-brand')).toBe('dark');
    expect(s.getAttribute('data-theme')).toBe('light');
  });

  it('applies and clears the appearance on update', () => {
    const w = widget(settings({ appearance: full }));
    const s = shellOf(w);
    expect(inlineVars(s)).toMatchObject({ '--fd-brand': 'rgb(0,85,255)', '--fd-bg': '#FAFAFA', '--fd-rs': '2', '--fd-ff': '"Inter",' });
    expect(s.getAttribute('data-brand')).toBe('light');
    w.update({ appearance: EMPTY });
    expect(inlineVars(s)).toEqual({ '--fd-brand': 'rgb(20,33,61)', '--fd-on-brand': '#ffffff' });
    expect(s.getAttribute('data-brand')).toBe('dark');
  });

  it('switches palettes live when the system color scheme changes in auto mode', () => {
    const media = fakeMedia(false);
    const s = shellOf(widget(settings({ theme: 'auto', appearance: full })));
    expect(s.getAttribute('data-theme')).toBe('light');
    expect(inlineVars(s)['--fd-surface']).toBe('#F0F0F0');
    media.set(true);
    expect(s.getAttribute('data-theme')).toBe('dark');
    expect(inlineVars(s)).toMatchObject({ '--fd-brand': 'rgb(0,0,0)', '--fd-bg': '#0B0B0B', '--fd-accent': '#22C55E' });
    expect(inlineVars(s)['--fd-surface']).toBeUndefined();
    expect(inlineVars(s)['--fd-sh']).toBeUndefined();
    expect(s.getAttribute('data-brand')).toBe('light');
  });
});

describe('support section', () => {
  it('applies the palette and re-renders on scheme change', () => {
    const media = fakeMedia(false);
    let current = settings({ theme: 'auto', appearance: full });
    const target = document.createElement('div');
    document.body.append(target);
    const section = new SupportSection(target, {}, { translator: translator(), settings: () => current, rows: () => ['feedback'], unread: () => 0, open: () => undefined });
    const shell = section.host.shadowRoot!.querySelector<HTMLElement>('.fs')!;
    expect(inlineVars(shell)).toMatchObject({ '--br': 'rgb(0,85,255)', '--ac': '#FFD60A', '--acf': '#14213D', '--rs': '2', '--ff': '"Inter",' });
    media.set(true);
    expect(inlineVars(shell)).toMatchObject({ '--br': 'rgb(0,0,0)', '--bg': '#0B0B0B' });
    current = settings({ theme: 'auto' });
    section.render();
    expect(inlineVars(shell)).toEqual({});
  });
});

describe('client', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('applies the remote appearance and lets the init color win', async () => {
    const appearance = { fontFamily: 'Inter', cornerRadius: 0, colors: { light: { primary: '#0055FF', background: '#FAFAFA' }, dark: {} } };
    const config = { project: { brandColor: '#123456' }, widget: { theme: 'light', appearance } };
    const net = mockFetch(async () => ({ status: 200, body: config }));
    vi.stubGlobal('fetch', net.fn);
    const make = (init: Record<string, unknown>) => {
      const store = memoryStore();
      store.set(sessionKey('pk_test'), { token: 'tok', expiresAt: future(), endUserId: 'eu', fingerprint: 'x', config });
      const platform: Platform = {
        availableLocales: ['tr'],
        loadLocale: async () => null,
        loadScreenshot: () => Promise.reject(new Error('no')),
        loadChat: () => Promise.reject(new Error('no')),
        loadRetention: () => Promise.reject(new Error('no')),
        loadSupport: async () => supportModule,
      };
      const client = new FeedDeskClient(platform, store);
      client.init({ key: 'pk_test', apiUrl: 'https://api.test', inbox: false, ...init });
      return client;
    };
    const vars = () => inlineVars(document.querySelector('feeddesk-widget')!.shadowRoot!.querySelector<HTMLElement>('.fd')!);

    const remote = make({});
    expect(vars()).toMatchObject({ '--fd-brand': 'rgb(0,85,255)', '--fd-bg': '#FAFAFA', '--fd-rs': '0', '--fd-ff': '"Inter",' });
    remote.destroy();

    const local = make({ color: '#FF6B4A' });
    expect(vars()).toMatchObject({ '--fd-brand': 'rgb(255,107,74)', '--fd-bg': '#FAFAFA' });
    local.destroy();
  });
});
