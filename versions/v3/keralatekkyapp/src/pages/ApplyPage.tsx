import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Mail } from 'lucide-react';
import type { HrCompany, Payload } from '@/types';
import { CATEGORIES, CATEGORY_BY_ID } from '@/lib/categories';
import { EMPLOYERS } from '@/lib/employers';
import { isEmail } from '@/lib/format';
import { loadProfile, saveProfile, type Profile } from '@/lib/profile';

interface Props {
  payload: Payload | null;
  params: URLSearchParams;
}

const MAX_MAILTO = 1800; // some mail apps drop longer mailto: links

function buildMail(company: string, p: Profile) {
  const role = p.role.trim();
  const subject = role ? `Application for ${role} at ${company}` : `Application for a role at ${company}`;
  const lines = [
    'Hello Hiring Team,',
    '',
    role ? `I'm writing to apply for the ${role} position at ${company}.` : `I'm writing to enquire about open roles at ${company}.`,
  ];
  if (p.note.trim()) lines.push('', p.note.trim());
  const contact = [p.name.trim() && `Name: ${p.name.trim()}`, p.phone.trim() && `Phone: ${p.phone.trim()}`].filter(Boolean);
  if (contact.length) lines.push('', ...(contact as string[]));
  lines.push('', 'I would be glad to share my resume and any other details you need. Thank you for your time.', '', 'Regards,', p.name.trim());
  return { subject, body: lines.join('\n').trim() };
}

interface RoleOption {
  title: string;
  email?: string;
}

function optionsFor(company: string, payload: Payload | null, roles?: string[]): { label: string; items: RoleOption[] } {
  if (!company) return { label: '', items: [] };
  const seen = new Map<string, RoleOption>();
  for (const j of payload?.jobs ?? []) {
    if (j.company.trim() !== company || !j.title.trim() || seen.has(j.title.trim())) continue;
    seen.set(j.title.trim(), { title: j.title.trim(), email: j.emails.find(isEmail) });
  }
  if (seen.size) {
    const items = [...seen.values()].sort((a, b) => a.title.localeCompare(b.title));
    return { label: `Open at ${company} (${items.length})`, items };
  }
  const ids = roles && roles.length ? roles : CATEGORIES.map((c) => c.id);
  return { label: 'Role families', items: ids.map((id) => ({ title: CATEGORY_BY_ID[id].label })) };
}

export default function ApplyPage({ payload, params }: Props) {
  const [profile, setProfile] = useState<Profile>(() => {
    const p = loadProfile();
    return { ...p, role: params.get('role') || p.role };
  });
  const [company, setCompany] = useState(params.get('company') ?? '');
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [typing, setTyping] = useState(false); // 'Other (type my own)' chosen
  const [copied, setCopied] = useState(false);

  const hr = useMemo<HrCompany[]>(() => {
    const m = new Map<string, HrCompany>();
    for (const j of payload?.jobs ?? []) {
      const emails = j.emails.filter(isEmail);
      if (!emails.length || !j.company.trim()) continue;
      const c = m.get(j.company.trim()) ?? { name: j.company.trim(), emails: [], jobs: 0 };
      c.jobs += 1;
      for (const e of emails) if (!c.emails.includes(e)) c.emails.push(e);
      m.set(c.name, c);
    }
    // a company linked from a job card must be selectable even if its job just closed
    const want = params.get('company');
    const mail = params.get('email');
    if (want && mail && isEmail(mail) && !m.has(want)) m.set(want, { name: want, emails: [mail], jobs: 0 });
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [payload, params]);

  const selectedHr = hr.find((c) => c.name === company);
  const employer = EMPLOYERS.find((e) => e.name === company);

  /** Roles to pick from: the company's real open roles, else the role families it hires for. */
  const roleOptions = useMemo(() => optionsFor(company, payload, employer?.roles), [company, payload, employer]);
  const OTHER = '__other';
  const inList = roleOptions.items.some((o) => o.title === profile.role);
  const roleChoice = typing ? OTHER : inList ? profile.role : profile.role ? OTHER : '';
  const showRoleText = roleChoice === OTHER || roleOptions.items.length === 0;

  useEffect(() => saveProfile(profile), [profile]);

  const set = (k: keyof Profile) => (e: { target: { value: string } }) => setProfile((p) => ({ ...p, [k]: e.target.value }));
  const choose = (value: string) => {
    setCompany(value);
    setEmail(hr.find((c) => c.name === value)?.emails[0] ?? '');
    // a role picked from the previous company's list does not carry over; a role you typed yourself does
    if (roleOptions.items.some((o) => o.title === profile.role)) setProfile((p) => ({ ...p, role: '' }));
    if (!profile.role) setTyping(false);
  };
  const pickRole = (value: string) => {
    if (value === OTHER) {
      setTyping(true);
      return setProfile((p) => ({ ...p, role: '' }));
    }
    setTyping(false);
    setProfile((p) => ({ ...p, role: value }));
    const e = roleOptions.items.find((o) => o.title === value)?.email;
    if (e && isEmail(e)) setEmail(e);                      // that job's own hiring address
  };

  const validEmail = isEmail(email);
  const name = company || 'the company';
  const { subject, body } = buildMail(name, profile);
  const clip = (s: string) => (s.length > MAX_MAILTO ? s.slice(0, MAX_MAILTO) : s);
  const enc = encodeURIComponent;
  const mailto = validEmail ? `mailto:${email.trim()}?subject=${enc(subject)}&body=${enc(clip(body))}` : undefined;
  const gmail = validEmail
    ? `https://mail.google.com/mail/?view=cm&fs=1&to=${enc(email.trim())}&su=${enc(subject)}&body=${enc(clip(body))}`
    : undefined;

  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(email.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-5 pt-14 sm:px-8 sm:pt-20">
      <h1 className="text-5xl tracking-tight sm:text-6xl">Apply to a company</h1>
      <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-soft">
        Pick an employer and a role, add your details, then open your mail app with the hiring address, subject and message already
        filled in.
      </p>

      <div className="mt-10 grid gap-6 lg:grid-cols-[1fr_24rem]">
        <section className="rounded-2xl border border-line bg-card p-6 sm:p-8" aria-label="Application details">
          <label className="label" htmlFor="company">Company</label>
          <select id="company" className="field" value={company} onChange={(e) => choose(e.target.value)}>
            <option value="">Choose a company…</option>
            <optgroup label={`With a published HR email (${hr.length})`}>
              {hr.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
            </optgroup>
            <optgroup label="Large employers (apply on their careers site)">
              {EMPLOYERS.filter((e) => !hr.some((c) => c.name === e.name)).map((e) => <option key={e.id} value={e.name}>{e.name}</option>)}
            </optgroup>
          </select>

          <div className="mt-6">
            <label className="label" htmlFor="hr-email">Hiring email</label>
            {selectedHr && selectedHr.emails.length > 1 && (
              <select aria-label="Choose one of the published hiring emails" className="field mb-2" value={email} onChange={(e) => setEmail(e.target.value)}>
                {selectedHr.emails.map((m) => <option key={m}>{m}</option>)}
              </select>
            )}
            <div className="relative">
              <input id="hr-email" type="email" inputMode="email" autoComplete="off" className="field pr-24" value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="hr@company.com"
                aria-invalid={email !== '' && !validEmail} />
              <button type="button" onClick={copyEmail} disabled={!validEmail}
                className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-ink-soft hover:bg-forest-50 disabled:opacity-40">
                {copied ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />} {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            {company && !selectedHr && (
              <p className="mt-2 text-sm text-ink-soft">
                {employer ? `${employer.name} doesn't publish a public HR address. ` : 'No hiring email is on file for this company. '}
                {employer ? <a className="font-medium text-forest-800 underline underline-offset-2" href={employer.careers} target="_blank" rel="noopener noreferrer">Apply on their careers site</a> : 'Paste one above if you have it.'}
              </p>
            )}
            {email !== '' && !validEmail && <p className="mt-2 text-sm text-[#a2481b]">That doesn't look like a valid email address.</p>}
          </div>

          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="role-select">Role you want</label>
              <select id="role-select" className="field" value={roleChoice} onChange={(e) => pickRole(e.target.value)} disabled={!company}>
                <option value="">{company ? 'Choose a role…' : 'Choose a company first'}</option>
                {roleOptions.items.length > 0 && (
                  <optgroup label={roleOptions.label}>
                    {roleOptions.items.map((o) => <option key={o.title} value={o.title}>{o.title}</option>)}
                  </optgroup>
                )}
                {company && <option value={OTHER}>Other (type my own)…</option>}
              </select>
              {(showRoleText || (!company && profile.role)) && (
                <input id="role" aria-label="Type the role you want" className="field mt-2" value={profile.role} onChange={set('role')}
                  placeholder="e.g. DevOps engineer" maxLength={90} />
              )}
            </div>
            <div>
              <label className="label" htmlFor="fullname">Full name</label>
              <input id="fullname" className="field" autoComplete="name" value={profile.name} onChange={set('name')} maxLength={80} />
            </div>
            <div>
              <label className="label" htmlFor="phone">Phone</label>
              <input id="phone" className="field" type="tel" autoComplete="tel" value={profile.phone} onChange={set('phone')} placeholder="+91" maxLength={20} />
            </div>
          </div>

          <div className="mt-6">
            <label className="label" htmlFor="note">Short note (optional)</label>
            <textarea id="note" rows={5} className="field resize-y" value={profile.note} onChange={set('note')} maxLength={700} placeholder="A few lines about your experience." />
          </div>
        </section>

        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start" aria-label="Send">
          <div className="rounded-2xl border border-line bg-card p-6">
            <h2 className="font-sans text-lg font-semibold">Send to {company || 'a company'}</h2>
            <p className="mt-1 break-all text-sm text-ink-soft">{validEmail ? email.trim() : 'Choose a company to fill the address'}</p>
            <p className="mt-5 text-xs font-medium text-ink-mute">Subject</p>
            <p className="mt-1 text-[15px]">{subject}</p>

            <div className="mt-5 grid gap-3">
              {mailto ? (
                <a className="btn-primary" href={mailto}><Mail size={17} aria-hidden /> Open my mail app</a>
              ) : (
                <button className="btn-primary" disabled><Mail size={17} aria-hidden /> Open my mail app</button>
              )}
              {gmail ? (
                <a className="btn-quiet" href={gmail} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden /> Compose in Gmail</a>
              ) : (
                <button className="btn-quiet" disabled><ExternalLink size={16} aria-hidden /> Compose in Gmail</button>
              )}
            </div>
            <p className="mt-5 text-sm leading-relaxed text-ink-soft">
              A mail link can't attach files, so attach your resume in your mail app before you press Send.
            </p>
          </div>

          <details className="rounded-2xl border border-line bg-card p-5 text-sm">
            <summary className="cursor-pointer font-medium">Preview the message</summary>
            <pre className="mt-3 whitespace-pre-wrap font-sans leading-relaxed text-ink-soft">{body}</pre>
          </details>
        </aside>
      </div>
    </div>
  );
}
