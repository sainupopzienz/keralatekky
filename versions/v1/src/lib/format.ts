const MS_DAY = 86_400_000;

function startOfToday(): number {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** 'YYYY-MM-DD' -> local midnight timestamp, or null */
function dayStamp(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null;
}

/** days from today until `iso` (negative = past), null when unknown */
export function daysUntil(iso: string): number | null {
  const t = dayStamp(iso);
  return t === null ? null : Math.round((t - startOfToday()) / MS_DAY);
}

export function daysSince(iso: string): number | null {
  const n = daysUntil(iso);
  return n === null ? null : -n;
}

export function shortDate(iso: string): string {
  const t = dayStamp(iso);
  return t === null ? '' : new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function postedLabel(iso: string): string {
  const n = daysSince(iso);
  if (n === null) return '';
  if (n <= 0) return 'Posted today';
  if (n === 1) return 'Posted yesterday';
  if (n < 30) return `Posted ${n} days ago`;
  return `Posted ${shortDate(iso)}`;
}

export function closesLabel(iso: string): { text: string; urgent: boolean } {
  const n = daysUntil(iso);
  if (n === null) return { text: 'Rolling', urgent: false };
  if (n < 0) return { text: 'Closed', urgent: false };
  if (n === 0) return { text: 'Closes today', urgent: true };
  if (n === 1) return { text: 'Closes tomorrow', urgent: true };
  if (n <= 7) return { text: `Closes in ${n} days`, urgent: true };
  return { text: `Closes ${shortDate(iso)}`, urgent: false };
}

export function updatedLabel(iso: string): string {
  const t = Date.parse(iso || '');
  if (Number.isNaN(t)) return '';
  const mins = Math.max(0, Math.round((Date.now() - t) / 60_000));
  if (mins < 2) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

/** Only http(s) links from scraped data are ever rendered as hrefs. */
export function safeUrl(u: string): string {
  try {
    const p = new URL(u);
    return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : '';
  } catch {
    return '';
  }
}

export const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}$/;
export const isEmail = (s: string) => EMAIL_RE.test(s.trim());

export const initial = (name: string) => (name.trim()[0] || '?').toUpperCase();
