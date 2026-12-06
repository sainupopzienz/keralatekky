import { Linkedin } from 'lucide-react';
import { href } from '@/lib/route';

const LINKEDIN = 'https://www.linkedin.com/in/sainudeensafar';

export default function FounderPage() {
  return (
    <div className="mx-auto max-w-6xl px-5 pt-14 sm:px-8 sm:pt-20">
      <div className="grid gap-12 lg:grid-cols-[1.2fr_1fr] lg:items-start">
        <div>
          <h1 className="text-5xl leading-[1.06] tracking-tight text-balance sm:text-6xl">
            Built in Kerala, for the people building <em className="italic text-forest-800">Kerala's tech.</em>
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-ink-soft">
            Kerala Tech Jobs started with a simple frustration: the roles are there, but they are scattered across park portals,
            company career sites and inboxes. This board puts them in one calm place, sorted by the work you actually do.
          </p>
        </div>
        <div className="rounded-3xl border border-line bg-card p-8 shadow-lift">
          <span className="grid h-20 w-20 place-items-center rounded-2xl bg-forest-800 font-display text-2xl font-medium text-white" aria-hidden>SS</span>
          <h2 className="mt-6 text-3xl tracking-tight">Sainudeen Safar</h2>
          <p className="mt-1 text-ink-soft">Founder &amp; maintainer</p>
          <p className="mt-4 leading-relaxed text-ink-soft">Curating Kerala's tech openings so candidates spend less time searching and more time preparing.</p>
          <a className="btn-primary mt-6 w-full" href={LINKEDIN} target="_blank" rel="noopener noreferrer"><Linkedin size={18} aria-hidden /> Connect on LinkedIn</a>
        </div>
      </div>

      <section className="mt-20 grid gap-10 border-t border-line pt-12 lg:grid-cols-3" aria-labelledby="how">
        <h2 id="how" className="text-3xl tracking-tight lg:col-span-3">How it works</h2>
        {[
          ['Collected, not copied', 'Technopark, Infopark and Rakuten are read from their public listings every few hours. Large employers are linked straight into their own careers search.'],
          ['Sorted by the work you do', 'Titles are grouped into role families such as DevOps, SRE, Data, QA and Finance / HR, so one search covers every park at once.'],
          ['Private by design', 'Your resume and details are kept only in this browser. Nothing is uploaded; when you apply, your own mail app sends the message.'],
        ].map(([title, text]) => (
          <div key={title}>
            <h3 className="text-xl tracking-tight">{title}</h3>
            <p className="mt-2 leading-relaxed text-ink-soft">{text}</p>
          </div>
        ))}
      </section>

      <section className="mt-16 rounded-2xl border border-line bg-white/70 p-6 sm:p-8">
        <h2 className="text-2xl tracking-tight">Say hello</h2>
        <p className="mt-2 max-w-xl text-ink-soft">Found a role that should be here, or a listing that looks wrong? The fastest way to reach out is LinkedIn.</p>
        <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-forest-800">
          <a className="underline underline-offset-2" href={LINKEDIN} target="_blank" rel="noopener noreferrer">linkedin.com/in/sainudeensafar</a>
          <a className="underline underline-offset-2" href={href('jobs')}>Back to jobs</a>
        </p>
      </section>
    </div>
  );
}
