import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, ExternalLink, FileText, Mail, Share2, Trash2, Upload } from 'lucide-react';
import type { HrCompany, Payload } from '@/types';
import { EMPLOYERS } from '@/lib/employers';
import { isEmail } from '@/lib/format';
import {
  clearResume, downloadResume, loadProfile, loadResume, prettySize, resumeToFile, saveProfile, storeResume,
  type Profile, type Resume,
} from '@/lib/profile';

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
  lines.push('', 'My resume is attached. Thank you for your time.', '', 'Regards,', p.name.trim());
  return { subject, body: lines.join('\n').trim() };
}

export default function ApplyPage({ payload, params }: Props) {
  const [profile, setProfile] = useState<Profile>(() => {
    const p = loadProfile();
    return { ...p, role: params.get('role') || p.role };
  });
  const [resume, setResume] = useState<Resume | null>(loadResume);
  const [company, setCompany] = useState(params.get('company') ?? '');
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [fileMsg, setFileMsg] = useState('');
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => saveProfile(profile), [profile]);

  const set = (k: keyof Profile) => (e: { target: { value: string } }) => setProfile((p) => ({ ...p, [k]: e.target.value }));
  const choose = (value: string) => {
    setCompany(value);
    setEmail(hr.find((c) => c.name === value)?.emails[0] ?? '');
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

  const canShareFile = useMemo(() => {
    if (!resume || typeof navigator === 'undefined' || !navigator.canShare) return false;
    try {
      return navigator.canShare({ files: [resumeToFile(resume)] });
    } catch {
      return false;
    }
  }, [resume]);

  async function onFile(f: File | undefined) {
    if (!f) return;
    const r = await storeResume(f);
    setFileMsg(r.error);
    if (r.resume) setResume(r.resume);
    if (fileRef.current) fileRef.current.value = '';
  }

  async function share() {
    if (!resume || !validEmail) return;
    try {
      await navigator.share({ files: [resumeToFile(resume)], title: subject, text: `To: ${email.trim()}\n\n${body}` });
    } catch {
      /* cancelled */
    }
  }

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
        Pick an employer, add your details and resume, then open your mail app with the hiring address, subject and message already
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
              <label className="label" htmlFor="role">Role you want</label>
              <input id="role" className="field" list="role-ideas" value={profile.role} onChange={set('role')} placeholder="DevOps engineer" maxLength={90} />
              <datalist id="role-ideas">
                {['DevOps Engineer', 'Site Reliability Engineer', 'Full Stack Developer', 'QA Engineer', 'Cloud Engineer', 'Data Engineer'].map((r) => <option key={r} value={r} />)}
              </datalist>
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

          <div className="mt-6 rounded-xl border border-dashed border-line bg-paper p-5">
            <p className="label !mb-3">Resume</p>
            {resume ? (
              <div className="flex flex-wrap items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-lg bg-forest-100 text-forest-800"><FileText size={20} aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{resume.name}</p>
                  <p className="text-sm text-ink-soft">{prettySize(resume.size)} · saved in this browser only</p>
                </div>
                <button className="btn-quiet px-3 py-2 text-sm" onClick={() => fileRef.current?.click()}>Replace</button>
                <button className="btn-quiet px-3 py-2 text-sm" onClick={() => { clearResume(); setResume(null); setFileMsg(''); }} aria-label="Remove saved resume"><Trash2 size={15} aria-hidden /></button>
              </div>
            ) : (
              <button className="btn-quiet w-full py-6" onClick={() => fileRef.current?.click()}>
                <Upload size={18} aria-hidden /> Upload resume (PDF or Word, up to 2 MB)
              </button>
            )}
            <input ref={fileRef} type="file" accept=".pdf,.doc,.docx,.rtf" className="sr-only" tabIndex={-1} aria-label="Upload resume" onChange={(e) => void onFile(e.target.files?.[0])} />
            {fileMsg && <p role="alert" className="mt-3 text-sm text-[#a2481b]">{fileMsg}</p>}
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
              {canShareFile && <button className="btn-quiet" onClick={() => void share()} disabled={!validEmail}><Share2 size={16} aria-hidden /> Share with resume attached</button>}
              <button className="btn-quiet" onClick={() => resume && downloadResume(resume)} disabled={!resume}><Download size={16} aria-hidden /> Download resume to attach</button>
            </div>
            <p className="mt-5 text-sm leading-relaxed text-ink-soft">
              Mail links can't attach files by themselves, so download the resume here and attach it in your mail app
              {canShareFile ? ', or use the share button to hand the file straight to it.' : '.'}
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
