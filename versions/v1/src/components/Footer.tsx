import { href } from '@/lib/route';

export default function Footer() {
  return (
    <footer className="mt-24 border-t border-line">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-5 py-8 text-sm text-ink-mute sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p>Kerala Tech Jobs. Listings are collected from public career pages; always confirm details on the employer's site.</p>
        <p>
          Built by <a className="underline underline-offset-2 hover:text-ink" href={href('founder')}>Sainudeen Safar</a>
        </p>
      </div>
    </footer>
  );
}
