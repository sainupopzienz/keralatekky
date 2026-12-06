import { Radar } from 'lucide-react';
import { href, type Page } from '@/lib/route';

const NAV: { page: Page; label: string }[] = [
  { page: 'jobs', label: 'Jobs' },
  { page: 'companies', label: 'Companies' },
  { page: 'apply', label: 'Apply' },
  { page: 'founder', label: 'Founder' },
];

interface Props {
  page: Page;
  status: string;
  sample: boolean;
}

export default function Header({ page, status, sample }: Props) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-5 py-3 sm:px-8">
        <a href={href('jobs')} className="flex items-center gap-3" aria-label="Kerala Tech Jobs home">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-forest-800 text-white">
            <Radar size={22} aria-hidden />
          </span>
          <span className="leading-tight">
            <span className="block font-display text-lg font-semibold tracking-tight">Kerala Tech Jobs</span>
            <span className="block text-[11px] tracking-[0.14em] text-ink-mute">TECHNOPARK · INFOPARK · MNCS</span>
          </span>
        </a>

        <nav aria-label="Main" className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:mx-0 sm:w-auto sm:flex-1 sm:justify-center">
          {NAV.map((n) => (
            <a
              key={n.page}
              href={href(n.page)}
              aria-current={page === n.page ? 'page' : undefined}
              className={`rounded-full px-4 py-2 text-[15px] font-medium transition-colors ${
                page === n.page ? 'bg-forest-100/70 text-forest-900' : 'text-ink-soft hover:bg-forest-50 hover:text-ink'
              }`}
            >
              {n.label}
            </a>
          ))}
        </nav>

        <p className="ml-auto flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1.5 text-xs text-ink-soft" role="status">
          <span className={`h-2 w-2 rounded-full ${sample ? 'bg-amber-500' : 'bg-forest-500'}`} aria-hidden />
          {status}
        </p>
      </div>
    </header>
  );
}
