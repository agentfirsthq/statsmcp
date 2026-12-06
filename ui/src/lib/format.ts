const int = new Intl.NumberFormat('en-US');
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const rel = new Intl.RelativeTimeFormat('en-US', { numeric: 'auto' });

export const num = (n: number) => (Math.abs(n) >= 100_000 ? compact.format(n) : int.format(n));

/** Change from previous to value in percent; null when there is nothing to compare with. */
export const change = (value: number, previous: number) =>
  previous ? Math.round(((value - previous) / previous) * 100) : null;

export const pct = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? '—' : `${n.toFixed(digits)}%`;

export const share = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);

export function ago(iso: string | null, now = Date.now()) {
  if (!iso) return 'never';
  const s = (new Date(iso).getTime() - now) / 1000;
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31_536_000],
    ['month', 2_592_000],
    ['week', 604_800],
    ['day', 86_400],
    ['hour', 3_600],
    ['minute', 60],
  ];
  for (const [unit, size] of units)
    if (Math.abs(s) >= size) return rel.format(Math.round(s / size), unit);
  return 'just now';
}

const dayFmt = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
export const day = (iso: string) =>
  dayFmt.format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso));

const timeFmt = new Intl.DateTimeFormat('en-US', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
export const time = (iso: string) => timeFmt.format(new Date(iso));

const fullFmt = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' });
export const dateTime = (iso: string) => fullFmt.format(new Date(iso));

/** How a raw event reads in lists: screens and pages by name, or as all screens without props. */
export function label(event: string, props?: Record<string, unknown> | null) {
  if (event === '$screen') return props ? `Screen: ${props.$screen_name ?? '?'}` : 'Screen views';
  if (event === '$pageview') return props ? `Page: ${props.$pathname ?? '?'}` : 'Page views';
  return event;
}

export const valueLabel = (v: unknown) =>
  v === null || v === undefined || v === '' ? '(none)' : String(v);
