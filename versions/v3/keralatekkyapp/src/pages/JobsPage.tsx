import { useDeferredValue, useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Mail, RefreshCw, Search, Sparkles, X } from 'lucide-react';
import type { Job, Payload } from '@/types';
import type { Sync } from '@/lib/useJobs';
import { CATEGORIES } from '@/lib/categories';
import { daysSince, daysUntil, updatedLabel } from '@/lib/format';
import { href } from '@/lib/route';
import JobCard from '@/components/JobCard';

const PAGE = 24;
type Sort = 'newest' | 'closing' | 'company';

interface Props {
  payload: Payload | null;
  loading: boolean;
  sample: boolean;
  error: string;
  sync: Sync;
  params: URLSearchParams;
  onRefresh: () => void;
  onRetry: () => void;
}

interface Indexed {
  job: Job;
  hay: string;
}

const LABEL: Record<string, string> = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label.toLowerCase()]));

export default function JobsPage({ payload, loading, sample, error, sync, params, onRefresh, onRetry }: Props) {
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [cat, setCat] = useState(params.get('cat') ?? 'all');
  const [source, setSource] = useState(params.get('source') ?? 'all');
  const [sort, setSort] = useState<Sort>('newest');
  const [shown, setShown] = useState(PAGE);
  const deferred = useDeferredValue(query);

  const jobs = payload?.jobs;
  const indexed = useMemo<Indexed[]>(
    () => (jobs ?? []).map((job) => ({
      job,
      hay: `${job.title} ${job.company} ${job.location} ${job.source} ${job.cats.map((c) => LABEL[c] ?? '').join(' ')}`.toLowerCase(),
    })),
    [jobs],
  );

  const sources = useMemo(() => [...new Set((jobs ?? []).map((j) => j.source))].sort(), [jobs]);

  // everything except the category: those counts feed the chips
  const base = useMemo(() => {
    const tokens = deferred.toLowerCase().split(/\s+/).filter(Boolean);
    return indexed.filter((x) => (source === 'all' || x.job.source === source) && tokens.every((t) => x.hay.includes(t)));
  }, [indexed, deferred, source]);

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const { job } of base) for (const id of job.cats) c[id] = (c[id] ?? 0) + 1;
    return c;
  }, [base]);

  const list = useMemo(() => {
    const rows = (cat === 'all' ? base : base.filter((x) => x.job.cats.includes(cat))).map((x) => x.job);
    const far = '9999-12-31';
    if (sort === 'newest') rows.sort((a, b) => (b.posted_iso || '').localeCompare(a.posted_iso || ''));
    if (sort === 'closing') rows.sort((a, b) => (a.closes_iso || far).localeCompare(b.closes_iso || far));
    if (sort === 'company') rows.sort((a, b) => a.company.localeCompare(b.company));
    return rows;
  }, [base, cat, sort]);

  const stats = useMemo(() => {
    const all = jobs ?? [];
    return {
      open: all.length,
      companies: new Set(all.map((j) => j.company.trim().toLowerCase())).size,
      fresh: all.filter((j) => (daysSince(j.posted_iso) ?? 99) <= 7).length,
      closing: all.filter((j) => { const n = daysUntil(j.closes_iso); return n !== null && n >= 0 && n <= 7; }).length,
    };
  }, [jobs]);

  const failing = Object.entries(payload?.sources ?? {}).filter(([, m]) => !m.ok);
  const reset = () => { setQuery(''); setCat('all'); setSource('all'); setShown(PAGE); };
  const pick = (id: string) => { setCat(id); setShown(PAGE); };
  const heading = cat === 'all' ? 'All open roles' : `${CATEGORIES.find((c) => c.id === cat)?.label ?? ''} roles`;

  return (
    <>
      <section className="relative overflow-hidden border-b border-line">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_0%_0%,#fbeee3_0%,transparent_60%)]" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-5 pb-14 pt-14 sm:px-8 sm:pt-20">
          <p className="text-xs font-medium tracking-[0.16em] text-ink-soft">KERALA · TECHNOPARK · INFOPARK · PRODUCT COMPANIES</p>
          <h1 className="mt-6 max-w-3xl text-5xl font-normal leading-[1.04] tracking-tight text-balance sm:text-7xl">
            The quiet way to find your next{' '}
            <em className="font-normal italic text-forest-800">tech role.</em>
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-ink-soft">
            Every open role from Kerala's tech parks and leading MNC career pages, organised by the work you actually do,
            with the HR email already found so you can apply in one click.
          </p>

          <div className="mt-10 max-w-3xl">
            <label className="relative block">
              <span className="sr-only">Search role, company, skill or location</span>
              <Search size={20} className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-ink-mute" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }}
                placeholder="Search role, company, skill or location…"
                className="w-full rounded-2xl border border-line bg-white py-4 pl-14 pr-32 text-[16px] shadow-sm placeholder:text-ink-mute focus:border-forest-600 focus:outline-none focus:ring-2 focus:ring-forest-600/20"
              />
              <span className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-xl bg-forest-800 px-4 py-2 text-center text-sm font-semibold leading-tight text-white" aria-live="polite">
                {base.length}<br />roles
              </span>
            </label>

            <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter by role family">
              <button className="chip" aria-pressed={cat === 'all'} onClick={() => pick('all')}>All roles</button>
              {CATEGORIES.map(({ id, label, icon: Icon }) => (
                <button key={id} className="chip" aria-pressed={cat === id} onClick={() => pick(id)}>
                  <Icon size={15} aria-hidden />
                  {label}
                  {!loading && <span className="text-xs opacity-60">{counts[id] ?? 0}</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="border-b border-line bg-white/50">
        <dl className="mx-auto grid max-w-6xl grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x">
          {[
            ['Open roles', stats.open],
            ['Companies hiring', stats.companies],
            ['New this week', stats.fresh],
            ['Closing soon', stats.closing],
          ].map(([label, value]) => (
            <div key={label} className="px-5 py-7 text-center sm:px-8">
              <dd className="font-display text-4xl tracking-tight">{loading && !payload ? '–' : value}</dd>
              <dt className="mt-1 text-sm text-ink-soft">{label}</dt>
            </div>
          ))}
        </dl>
      </section>

      <div className="mx-auto grid max-w-6xl gap-8 px-5 pt-12 sm:px-8 lg:grid-cols-[17rem_1fr]">
        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-2xl border border-line bg-card p-5">
            <h2 className="mb-4 font-sans text-base font-semibold">Refine</h2>
            <label className="label" htmlFor="source">Source</label>
            <select id="source" className="field mb-4" value={source} onChange={(e) => { setSource(e.target.value); setShown(PAGE); }}>
              <option value="all">All sources</option>
              {sources.map((s) => <option key={s}>{s}</option>)}
            </select>
            <label className="label" htmlFor="sort">Sort by</label>
            <select id="sort" className="field" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="newest">Newest first</option>
              <option value="closing">Closing soonest</option>
              <option value="company">Company A–Z</option>
            </select>
            <div className="mt-5 rounded-xl bg-paper p-4 text-sm leading-relaxed text-ink-soft">
              <p className="mb-1 flex items-center gap-2 font-medium text-ink"><Mail size={15} aria-hidden /> HR emails included</p>
              Where a company publishes a hiring email, we attach it so you can apply directly.
            </div>
          </div>
          <a href={href('apply')} className="block rounded-2xl border border-line bg-forest-50 p-5 transition-colors hover:bg-forest-100/60">
            <p className="flex items-center gap-2 font-medium text-forest-900"><Sparkles size={16} aria-hidden /> Save your details once</p>
            <p className="mt-2 text-sm leading-relaxed text-ink-soft">Your name and phone are remembered in this browser, then you can email any HR in seconds.</p>
            <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-forest-800">Set up profile <ArrowRight size={15} aria-hidden /></span>
          </a>
        </aside>

        <main id="roles" aria-busy={loading}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl tracking-tight">{heading}</h2>
              <p className="mt-1 text-sm text-ink-soft">
                {list.length} {list.length === 1 ? 'role' : 'roles'}
                {payload && !sample && payload.generated ? ` · updated ${updatedLabel(payload.generated)}` : ''}
              </p>
            </div>
            <button className="btn-quiet px-4 py-2.5 text-sm" onClick={onRefresh} disabled={sync.busy} aria-busy={sync.busy}>
              <RefreshCw size={15} className={sync.busy ? 'animate-spin' : ''} aria-hidden />
              {sync.busy ? 'Refreshing…' : 'Refresh jobs'}
            </button>
          </div>

          <div aria-live="polite" className="mt-3 space-y-3 empty:hidden">
            {sync.message && <p className="rounded-xl bg-forest-50 px-4 py-3 text-sm text-forest-900">{sync.message}</p>}
            {sample && (
              <p className="flex gap-3 rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber-ink">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
                <span>
                  Showing sample roles because the job server could not be reached{error ? ` (${error})` : ''}.{' '}
                  <button className="font-medium underline underline-offset-2" onClick={onRetry}>Try again</button>
                </span>
              </p>
            )}
            {!sample && error && payload && (
              <p className="rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber-ink">
                Couldn't check for updates ({error}). Showing the last roles saved on this device.
              </p>
            )}
            {failing.map(([name, m]) => (
              <p key={name} className="flex gap-3 rounded-xl bg-amber-soft px-4 py-3 text-sm text-amber-ink">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
                <span>
                  {name.toLowerCase() === 'rakuten'
                    ? 'Rakuten listings are temporarily unavailable. They will return after a successful sync.'
                    : `${name} could not be read on the last sync${m.error ? ` (${m.error})` : ''}. Showing what was saved earlier.`}
                </span>
              </p>
            ))}
          </div>

          {loading && !payload ? (
            <div className="mt-6 grid gap-5 md:grid-cols-2">
              {Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-56" />)}
            </div>
          ) : list.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-line bg-white/60 px-6 py-16 text-center">
              <p className="font-display text-2xl">No roles match that.</p>
              <p className="mx-auto mt-2 max-w-sm text-ink-soft">Try a broader search, another role family, or all sources.</p>
              <button className="btn-quiet mt-6" onClick={reset}><X size={16} aria-hidden /> Clear filters</button>
            </div>
          ) : (
            <>
              <div className="mt-6 grid gap-5 md:grid-cols-2">
                {list.slice(0, shown).map((job) => <JobCard key={job.id} job={job} />)}
              </div>
              {shown < list.length && (
                <div className="mt-8 text-center">
                  <button className="btn-quiet" onClick={() => setShown((n) => n + PAGE)}>
                    Show more ({list.length - shown} left)
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </>
  );
}
