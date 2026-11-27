function fmt(locale: string, options: Intl.DateTimeFormatOptions, date: Date): string {
  try {
    return new Intl.DateTimeFormat(locale, options).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatDate(iso: string | null | undefined, locale: string): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return fmt(locale, { year: 'numeric', month: 'short', day: 'numeric' }, d);
}

export function formatStamp(iso: string | null | undefined, locale: string, now: Date = new Date()): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? fmt(locale, { hour: '2-digit', minute: '2-digit' }, d)
    : fmt(locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }, d);
}
