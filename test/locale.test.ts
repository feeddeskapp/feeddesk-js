import { describe, expect, it, vi } from 'vitest';
import { isRtl, mapLocale, resolveLocale, SUPPORTED_LOCALES } from '../src/i18n/locale';
import { loadLocale, Translator } from '../src/i18n/translator';

describe('mapLocale', () => {
  it.each([
    ['tr-TR', 'tr'],
    ['en_US', 'en'],
    ['pt-BR', 'pt'],
    ['no', 'nb'],
    ['nn-NO', 'nb'],
    ['nb', 'nb'],
    ['iw', 'he'],
    ['zh-TW', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'],
    ['zh-Hant-TW', 'zh-Hant'],
    ['zh-CN', 'zh-Hans'],
    ['zh', 'zh-Hans'],
    ['xx-YY', null],
    ['', null],
  ])('%s -> %s', (input, expected) => {
    expect(mapLocale(input)).toBe(expected);
  });

  it('supports 35 locales', () => {
    expect(SUPPORTED_LOCALES).toHaveLength(35);
  });

  it('knows RTL languages', () => {
    expect(['ar', 'ur', 'he'].every(isRtl)).toBe(true);
    expect(isRtl('tr')).toBe(false);
  });
});

describe('resolveLocale', () => {
  it('picks the first available requested locale', () => {
    expect(resolveLocale(['xx', 'de-DE', 'fr'], ['tr', 'en', 'de', 'fr'])).toBe('de');
  });

  it('falls back to en, then tr', () => {
    expect(resolveLocale(['ja'], ['tr', 'en'])).toBe('en');
    expect(resolveLocale(['ja'], ['tr'])).toBe('tr');
    expect(resolveLocale([undefined, null], ['tr'])).toBe('tr');
  });
});

describe('loadLocale', () => {
  const bundled = { a: 'TR' };

  it('loads the requested locale', async () => {
    const loader = vi.fn(async (c: string) => ({ a: c.toUpperCase() }));
    await expect(loadLocale('de', ['tr', 'en', 'de'], loader, bundled)).resolves.toEqual({ code: 'de', messages: { a: 'DE' } });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('falls back to en when the requested file fails, then to bundled tr', async () => {
    const loader = vi.fn(async (c: string) => {
      if (c === 'de') throw new Error('404');
      return c === 'en' ? { a: 'EN' } : null;
    });
    await expect(loadLocale('de', ['tr', 'en', 'de'], loader, bundled)).resolves.toEqual({ code: 'en', messages: { a: 'EN' } });
    const failing = vi.fn(async () => null);
    await expect(loadLocale('de', ['tr', 'en', 'de'], failing, bundled)).resolves.toEqual({ code: 'tr', messages: bundled });
  });

  it('never fetches tr or unavailable locales', async () => {
    const loader = vi.fn(async () => ({}));
    await loadLocale('tr', ['tr', 'en'], loader, bundled);
    await loadLocale('ja', ['tr'], loader, bundled);
    expect(loader).not.toHaveBeenCalled();
  });
});

describe('Translator', () => {
  it('interpolates and falls back per key to bundled strings', () => {
    const t = new Translator({ 'form.rating.value': '{rating}/5', only: 'tr-only' });
    t.set('en', { 'form.rating.value': '{rating} of 5' });
    expect(t.t('form.rating.value', { rating: 4 })).toBe('4 of 5');
    expect(t.t('only')).toBe('tr-only');
    expect(t.t('missing.key')).toBe('missing.key');
  });
});
