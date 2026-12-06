import { useMemo, useState } from 'react';
import { ArrowRight, Building2, ExternalLink, MapPin, RefreshCw, Search, Sparkles } from 'lucide-react';
import type { Payload } from '@/types';
import type { Sync } from '@/lib/useJobs';
import { CATEGORIES, CATEGORY_BY_ID } from '@/lib/categories';
import { EMPLOYERS, searchUrl, type Employer } from '@/lib/employers';
import { initial } from '@/lib/format';
import { href } from '@/lib/route';

interface Props {
  payload: Payload | null;
  sync: Sync;
  onRefresh: () => void;
}

interface Role {
  label: string;
  query: string;
}

const PARKS = [
  { name: 'Technopark', city: 'Trivandrum, Kerala', blurb: "India's first technology park, home to 500+ companies across Trivandrum." },
  { name: 'Infopark', city: 'Kochi, Kerala', blurb: "Kerala's largest IT campus, spread across Kochi, Cherthala and Thrissur." },
];

const GREEN_TINTS = ['bg-[#e6efe9] text-[#1f5b48]', 'bg-[#f6e7d9] text-[#8a4a1c]', 'bg-[#e8eaf5] text-[#3b4a8a]', 'bg-[#f3e6ee] text-[#7b2f5c]'];

function EmployerCard({ e, role, jobCount }: { e: Employer; role: Role | null; jobCount: number }) {
  const tint = GREEN_TINTS[e.name.charCodeAt(0) % GREEN_TINTS.length];
  const canSearch = !!e.search;
  return (
    <article className="flex flex-col rounded-2xl border border-line bg-card p-6 transition-shadow hover:shadow-lift">
      <div className="flex items-start justify-between gap-3">
        <span className={`grid h-12 w-12 place-items-center rounded-xl font-display text-lg font-semibold ${tint}`} aria-hidden>{initial(e.name)}</span>
        <span className={`tag ${e.synced ? 'border-forest-100 bg-forest-50 text-forest-800' : ''}`}>
          {e.synced && <Sparkles size={12} className="mr-1" aria-hidden />}
          {e.synced ? 'Auto-synced' : e.kind}
        </span>
      </div>
      <h3 className="mt-5 text-2xl tracking-tight">{e.name}</h3>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft"><MapPin size={14} aria-hidden /> {e.places}</p>
      <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{e.blurb}</p>

      <div className="mt-auto pt-5">
        {e.synced && (
          <a href={href('jobs', { source: e.synced })} className="btn-primary mb-3 w-full">
            View {jobCount || ''} open roles here <ArrowRight size={16} aria-hidden />
          </a>
        )}
        {role && canSearch && (
          <a href={searchUrl(e, role.query)} target="_blank" rel="noopener noreferrer" className="btn-primary mb-3 w-full">
            <Search size={16} aria-hidden /> {role.label} roles at {e.name}
          </a>
        )}
        {!e.synced && (
          <>
            <p className="mb-2 text-sm font-medium text-ink-soft">Search their careers</p>
            {canSearch ? (
              <div className="flex flex-wrap gap-2">
                {e.roles.map((id) => (
                  <a key={id} href={searchUrl(e, CATEGORY_BY_ID[id].query)} target="_blank" rel="noopener noreferrer" className="chip px-3 py-1.5 text-[13px]">
                    {CATEGORY_BY_ID[id].label}
                  </a>
                ))}
              </div>
            ) : (
              <p className="text-sm text-ink-mute">Open the careers site to search</p>
            )}
          </>
        )}
        <a href={e.careers} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-forest-800 hover:underline">
          Careers site <ExternalLink size={14} aria-hidden />
        </a>
      </div>
    </article>
  );
}

export default function CompaniesPage({ payload, sync, onRefresh }: Props) {
  const [role, setRole] = useState<Role | null>(null);
  const [custom, setCustom] = useState('');
  const [kind, setKind] = useState<'all' | 'MNC' | 'Product'>('all');

  const bySource = useMemo(() => {
    const c: Record<string, number> = {};
    for (const j of payload?.jobs ?? []) c[j.source] = (c[j.source] ?? 0) + 1;
    return c;
  }, [payload]);

  const employers = EMPLOYERS.filter((e) => kind === 'all' || e.kind === kind);
  const searchable = employers.filter((e) => e.search).length;
  const applyCustom = () => {
    const q = custom.trim().slice(0, 60);
    if (q) setRole({ label: q, query: q });
  };

  return (
    <div className="mx-auto max-w-6xl px-5 pb-4 pt-14 sm:px-8 sm:pt-20">
      <h1 className="max-w-3xl text-5xl leading-[1.06] tracking-tight text-balance sm:text-6xl">Parks, MNCs and product teams, all in one place.</h1>
      <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-soft">
        Technopark, Infopark and Rakuten listings are collected automatically. For other large employers, pick a role below and
        jump straight into their own careers search for it.
      </p>
      <div className="mt-6 flex flex-wrap items-center gap-3" aria-live="polite">
        <button className="btn-quiet px-4 py-2.5 text-sm" onClick={onRefresh} disabled={sync.busy}>
          <RefreshCw size={15} className={sync.busy ? 'animate-spin' : ''} aria-hidden /> {sync.busy ? 'Refreshing…' : 'Refresh jobs'}
        </button>
        {sync.message && <span className="text-sm text-ink-soft">{sync.message}</span>}
      </div>

      <section className="mt-14" aria-labelledby="parks">
        <h2 id="parks" className="flex items-center gap-3 text-3xl tracking-tight"><Building2 size={24} className="text-forest-800" aria-hidden /> Kerala tech parks</h2>
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          {PARKS.map((p) => {
            const meta = payload?.sources[p.name];
            const n = bySource[p.name] ?? 0;
            return (
              <article key={p.name} className="rounded-2xl border border-line bg-card p-6">
                <div className="flex items-start justify-between">
                  <span className="grid h-12 w-12 place-items-center rounded-xl bg-forest-50 font-display text-lg font-semibold text-forest-800" aria-hidden>{p.name[0]}</span>
                  <span className={`tag ${meta && !meta.ok ? 'border-amber-200 bg-amber-soft text-amber-ink' : 'border-forest-100 bg-forest-50 text-forest-800'}`}>
                    <Sparkles size={12} className="mr-1" aria-hidden /> {meta && !meta.ok ? 'Sync issue' : 'Auto-synced'}
                  </span>
                </div>
                <h3 className="mt-5 text-2xl tracking-tight">{p.name}</h3>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-soft"><MapPin size={14} aria-hidden /> {p.city}</p>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{p.blurb}</p>
                <a href={href('jobs', { source: p.name })} className="mt-5 inline-flex items-center gap-2 font-medium text-forest-800 hover:underline">
                  Browse {n} open roles <ArrowRight size={16} aria-hidden />
                </a>
              </article>
            );
          })}
        </div>
      </section>

      <section className="mt-16" aria-labelledby="mncs">
        <h2 id="mncs" className="text-3xl tracking-tight">MNCs &amp; product companies</h2>
        <p className="mt-2 text-ink-soft">{EMPLOYERS.length} employers with public career pages</p>

        <div className="mt-6 rounded-2xl border border-line bg-card p-5 sm:p-6">
          <p className="mb-3 text-sm font-medium">Which role are you after?</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Role to search at each company">
            <button className="chip" aria-pressed={role === null} onClick={() => setRole(null)}>Any</button>
            {CATEGORIES.map(({ id, label, icon: Icon, query }) => (
              <button key={id} className="chip" aria-pressed={role?.query === query} onClick={() => setRole({ label, query })}>
                <Icon size={15} aria-hidden /> {label}
              </button>
            ))}
          </div>
          <form className="mt-4 flex max-w-md gap-2" onSubmit={(ev) => { ev.preventDefault(); applyCustom(); }}>
            <label className="sr-only" htmlFor="custom-role">Another role</label>
            <input id="custom-role" className="field py-2.5" value={custom} maxLength={60} onChange={(e) => setCustom(e.target.value)} placeholder="Another role, e.g. cloud architect" />
            <button type="submit" className="btn-quiet shrink-0 px-4 py-2.5 text-sm">Use</button>
          </form>
          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4 text-sm text-ink-soft" aria-live="polite">
            <span>Show</span>
            {(['all', 'MNC', 'Product'] as const).map((k) => (
              <button key={k} className="chip px-3 py-1 text-[13px]" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'Everyone' : k}</button>
            ))}
            {role && <span className="ml-auto">Search links for <strong className="text-ink">{role.label}</strong> on {searchable} careers sites</span>}
          </div>
        </div>

        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {employers.map((e) => <EmployerCard key={e.id} e={e} role={role} jobCount={e.synced ? bySource[e.synced] ?? 0 : 0} />)}
        </div>
      </section>
    </div>
  );
}
