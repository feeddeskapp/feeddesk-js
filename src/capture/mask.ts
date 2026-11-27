export const REDACTED = '[redacted]';

const SECRET_KEY = /^pass$|passw|passwd|pwd|secret|token|api[-_]?key|^auth$|authorization|cookie|cvv|cvc|card.?num/i;
const SECRET_PAIR =
  /([\w-]*(?:passw|passwd|pwd|secret|token|api[-_]?key|authorization|cvv|cvc)[\w-]*)(["']?\s*[:=]\s*["']?)([^"'&\s,;}]+)/gi;
const BEARER = /\b(Bearer|Basic)\s+[\w.~+/-]+=*/gi;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi;
const CARD = /\b(?:\d[ -]?){12,18}\d\b/g;
const PHONE = /(?:\+|\()?\d[\d\s().-]{6,}\d/g;
const DATE_LIKE = /\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4}/;
const WORD_CHAR = /[\w.]/;
const EMBEDDED_URL_QUERY = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s?#'"<>()]+)\?([^\s#'"<>()]*)/gi;

function luhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

export function isSecretKey(key: string): boolean {
  return SECRET_KEY.test(key);
}

function maskEmbeddedQueries(input: string): string {
  return input.replace(EMBEDDED_URL_QUERY, (_match, head: string, query: string) => {
    const location = /(:\d+:\d+)$/.exec(query)?.[1] ?? '';
    const params = query
      .slice(0, query.length - location.length)
      .split('&')
      .map((pair) => (pair.includes('=') ? `${pair.split('=')[0]}=${REDACTED}` : pair))
      .join('&');
    return `${head}?${params}${location}`;
  });
}

export function maskSecrets(input: string): string {
  return maskEmbeddedQueries(input).replace(BEARER, `$1 ${REDACTED}`).replace(SECRET_PAIR, `$1$2${REDACTED}`);
}

export function maskCards(input: string): string {
  return input.replace(CARD, (match) => {
    const digits = match.replace(/\D/g, '');
    return digits.length >= 13 && digits.length <= 19 && luhn(digits) ? REDACTED : match;
  });
}

function maskPhones(input: string): string {
  return input.replace(PHONE, (match, offset: number, whole: string) => {
    const prev = offset > 0 ? whole.charAt(offset - 1) : '';
    if (prev && WORD_CHAR.test(prev)) return match;
    const trimmed = match.trim();
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) return match;
    if (DATE_LIKE.test(trimmed)) return match;
    const separators = trimmed.replace(/[\d+]/g, '');
    if (separators && /^\.+$/.test(separators)) return match;
    const plausible = trimmed.startsWith('+') || trimmed.startsWith('(') || separators.length > 0 || digits.startsWith('0');
    return plausible ? REDACTED : match;
  });
}

export function maskText(input: string): string {
  return maskPhones(maskCards(maskSecrets(input).replace(EMAIL, REDACTED)));
}

export function maskValue(value: unknown, pii: boolean, depth = 0): unknown {
  if (typeof value === 'string') return pii ? maskText(value) : maskSecrets(value);
  if (value === null || typeof value !== 'object') return value;
  if (depth > 6) return '[depth]';
  if (Array.isArray(value)) return value.map((v) => maskValue(v, pii, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = isSecretKey(k) ? REDACTED : maskValue(v, pii, depth + 1);
  }
  return out;
}

export function maskUrl(raw: string, pii: boolean, base?: string): string {
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    const [head = '', ...rest] = raw.split('?');
    const query = rest.length ? '?' + rest.join('?').replace(/=([^&#]*)/g, `=${REDACTED}`) : '';
    return (pii ? maskText(head) : maskSecrets(head)) + query;
  }
  const keys = Array.from(new Set(Array.from(url.searchParams.keys())));
  const query = keys.length
    ? '?' + keys.map((k) => `${encodeURIComponent(k)}=${REDACTED}`).join('&')
    : '';
  const hash = url.hash ? (pii ? maskText(url.hash) : maskSecrets(url.hash)) : '';
  const path = pii ? maskText(decodeSafe(url.pathname)) : url.pathname;
  const origin = url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : `${url.protocol}`;
  return `${origin}${path}${query}${hash}`;
}

function decodeSafe(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}
