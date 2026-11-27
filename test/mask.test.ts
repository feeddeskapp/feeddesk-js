import { describe, expect, it } from 'vitest';
import { maskCards, maskSecrets, maskText, maskUrl, maskValue, REDACTED } from '../src/capture/mask';

describe('maskText', () => {
  it('redacts emails', () => {
    expect(maskText('contact ali.veli+test@example.com.tr now')).toBe(`contact ${REDACTED} now`);
  });

  it('redacts phone numbers in common formats', () => {
    expect(maskText('call +90 532 123 45 67')).toBe(`call ${REDACTED}`);
    expect(maskText('call 05321234567 today')).toBe(`call ${REDACTED} today`);
    expect(maskText('(555) 123-4567')).toBe(REDACTED);
  });

  it('keeps dates, versions, IPs, plain ids and short numbers', () => {
    const s = 'at 2026-11-24 10:30:00 v1.2.3 ip 192.168.100.200 id 1700000000000 code 123456';
    expect(maskText(s)).toBe(s);
  });

  it('redacts Luhn-valid card numbers and keeps invalid runs', () => {
    expect(maskText('card 4111 1111 1111 1111 ok')).toBe(`card ${REDACTED} ok`);
    expect(maskText('card 4111-1111-1111-1111')).toBe(`card ${REDACTED}`);
    expect(maskCards('order 1234567812345678')).toBe('order 1234567812345678');
  });

  it('redacts password-like key/value pairs and bearer tokens', () => {
    expect(maskText('password=hunter2&user=ali')).toBe(`password=${REDACTED}&user=ali`);
    expect(maskText('{"newPassword":"s3cret!"}')).toBe(`{"newPassword":"${REDACTED}"}`);
    expect(maskText('Authorization: Bearer abc.def.ghi')).not.toContain('abc.def.ghi');
    expect(maskText('header Bearer abc.def.ghi')).toBe(`header Bearer ${REDACTED}`);
    expect(maskText('api_key: XYZ123')).toBe(`api_key: ${REDACTED}`);
  });
});

describe('maskCards', () => {
  it('only touches card-like patterns', () => {
    expect(maskCards('mail me a@b.co, card 5555555555554444')).toBe(`mail me a@b.co, card ${REDACTED}`);
  });
});

describe('maskValue', () => {
  it('redacts secret keys recursively and masks strings', () => {
    const out = maskValue({ password: 'x', nested: { token: 'y', note: 'mail a@b.co' }, list: ['+90 532 123 45 67'] }, true);
    expect(out).toEqual({ password: REDACTED, nested: { token: REDACTED, note: `mail ${REDACTED}` }, list: [REDACTED] });
  });

  it('keeps PII but still strips secrets when PII masking is off', () => {
    expect(maskValue({ pwd: '1', email: 'a@b.co' }, false)).toEqual({ pwd: REDACTED, email: 'a@b.co' });
  });
});

describe('maskUrl', () => {
  it('masks every query value', () => {
    expect(maskUrl('https://x.io/a?b=1&c=two', true)).toBe(`https://x.io/a?b=${REDACTED}&c=${REDACTED}`);
  });

  it('masks emails in path and resolves relative urls', () => {
    expect(maskUrl('/users/ali@x.io/profile?q=1', true, 'https://app.io/')).toBe(`https://app.io/users/${REDACTED}/profile?q=${REDACTED}`);
  });

  it('masks query values even with PII masking off', () => {
    expect(maskUrl('https://x.io/u/ali@x.io?token=abc', false)).toBe(`https://x.io/u/ali@x.io?token=${REDACTED}`);
  });
});

describe('maskUrl edge cases', () => {
  it('masks query values of unparseable relative urls', () => {
    expect(maskUrl('/a/b?session=xyz&x=1', true)).toBe(`/a/b?session=${REDACTED}&x=${REDACTED}`);
  });
});

describe('embedded URLs in free text', () => {
  it('masks query values of URLs inside stack traces and keeps line numbers', () => {
    const stack = 'Error: x\n    at fn (http://localhost:5180/page?key=pk_live_abc&email=a@b.co:111:21)';
    const out = maskSecrets(stack);
    expect(out).toContain('http://localhost:5180/page?key=[redacted]&email=[redacted]:111:21)');
    expect(out).not.toContain('pk_live_abc');
  });
});
