import { memo } from 'react';
import { ArrowUpRight, CalendarClock, Mail, MapPin } from 'lucide-react';
import type { Job } from '@/types';
import { CATEGORY_BY_ID } from '@/lib/categories';
import { closesLabel, initial, postedLabel, safeUrl } from '@/lib/format';
import { href } from '@/lib/route';

const SOURCE_TINT: Record<string, string> = {
  Technopark: 'bg-sky-50 text-sky-800 border-sky-100',
  Infopark: 'bg-violet-50 text-violet-800 border-violet-100',
  Rakuten: 'bg-rose-50 text-rose-800 border-rose-100',
};

function JobCard({ job }: { job: Job }) {
  const url = safeUrl(job.url);
  const closes = closesLabel(job.closes_iso);
  const posted = postedLabel(job.posted_iso);
  const cat = CATEGORY_BY_ID[job.cats[0]];
  const email = job.emails[0];

  return (
    <article className="flex flex-col rounded-2xl border border-line bg-card p-6 transition-shadow hover:shadow-lift">
      <div className="flex gap-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#f6e7d9] font-display text-lg font-semibold text-[#8a4a1c]" aria-hidden>
          {initial(job.company)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-[19px] font-medium leading-snug tracking-tight text-balance">{job.title}</h3>
          <p className="mt-1 truncate text-[15px] text-ink-soft">{job.company}</p>
        </div>
        {url && (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-ink-mute hover:bg-forest-50 hover:text-forest-800"
            aria-label={`Open the ${job.title} posting at ${job.company} in a new tab`}
          >
            <ArrowUpRight size={18} aria-hidden />
          </a>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {cat && <span className="tag border-forest-100 bg-forest-50 text-forest-800">{cat.label}</span>}
        <span className={`tag ${SOURCE_TINT[job.source] ?? ''}`}>{job.source}</span>
        {job.exp && <span className="tag">{job.exp}</span>}
      </div>

      <p className="mt-4 flex items-center gap-2 text-sm text-ink-soft">
        <MapPin size={15} className="shrink-0 text-ink-mute" aria-hidden />
        <span className="truncate">{job.location || 'Kerala'}</span>
      </p>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
        <div className="text-sm">
          <p className={`flex items-center gap-1.5 ${closes.urgent ? 'font-medium text-[#a2481b]' : 'text-ink-soft'}`}>
            <CalendarClock size={15} aria-hidden />
            {closes.text}
          </p>
          {posted && <p className="mt-0.5 text-xs text-ink-mute">{posted}</p>}
        </div>
        {email && (
          <a
            href={href('apply', { company: job.company, role: job.title, email })}
            className="inline-flex items-center gap-2 rounded-full bg-forest-800 px-4 py-2 text-sm font-medium text-white hover:bg-forest-900"
          >
            <Mail size={15} aria-hidden /> Apply by email
          </a>
        )}
      </div>
    </article>
  );
}

export default memo(JobCard);
