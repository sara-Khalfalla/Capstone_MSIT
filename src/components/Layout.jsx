import { Logo } from './SignIn.jsx';
import { fmtDate } from '../lib/format.js';
import { avatarUrl } from '../lib/avatar.js';

export { fmtDate };

const ROLE_STYLE = {
  student: 'bg-sky-100 text-sky-800',
  mentor: 'bg-violet-100 text-violet-800',
  admin: 'bg-amber-100 text-amber-800',
};

export const img = (name) => `${import.meta.env.BASE_URL}images/${name}.webp`;

export default function Layout({ profile, email, onSignOut, children }) {
  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Logo />
          <div className="flex items-center gap-3 text-sm">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${ROLE_STYLE[profile.role]}`}>{profile.role}</span>
            <span className="hidden items-center gap-2 text-slate-600 sm:flex">
              {profile.avatar_path
                ? <img src={avatarUrl(profile.avatar_path)} alt="" className="h-7 w-7 rounded-full object-cover ring-2 ring-white shadow" />
                : <span className="grid h-7 w-7 place-items-center rounded-full bg-slate-200 text-[11px] font-semibold text-slate-700">{(profile.display_name ?? email).split(' ').map(x => x[0]).join('').slice(0, 2)}</span>}
              {profile.display_name ?? email}
            </span>
            <button onClick={onSignOut} className="rounded-lg border border-slate-300 px-3 py-1 text-slate-700 transition hover:bg-slate-100 active:scale-95">Sign out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-400">
        Prototype for MSIT 5910 · all records are synthetic · access is enforced by database policies · photos from Pexels
      </footer>
    </div>
  );
}

// Photo banner: the photo sits on the right and fades into a solid teal panel,
// so faces stay visible and white text always has strong contrast (WCAG AA).
export function Hero({ image, src, position = 'center', eyebrow, title, subtitle, children, photoAction }) {
  return (
    <section className="animate-fade relative mb-6 overflow-hidden rounded-2xl bg-teal-950 text-white shadow-sm">
      <img key={src ?? image} src={src ?? img(image)} alt="" aria-hidden="true" loading="eager"
        className="animate-fade absolute inset-y-0 right-0 h-full w-full object-cover opacity-90 md:w-3/5"
        style={{ objectPosition: position }} />
      <div className="absolute inset-0 bg-gradient-to-r from-teal-950 from-40% via-teal-950/60 via-65% to-teal-950/0" />
      <div className="relative flex min-h-[11rem] flex-col items-start gap-4 p-6 sm:p-8">
        <div className="max-w-xl animate-in">
          {eyebrow && <p className="text-xs font-semibold uppercase tracking-widest text-teal-200">{eyebrow}</p>}
          <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-teal-50/90">{subtitle}</p>}
        </div>
        {children && <div className="animate-in w-full max-w-md" style={{ animationDelay: '.1s' }}>{children}</div>}
      </div>
      {photoAction && <div className="absolute right-3 top-3">{photoAction}</div>}
    </section>
  );
}

// Tab bar: keeps each view to one task at a time instead of one long page.
export function Tabs({ tabs, active, onChange }) {
  return (
    <div role="tablist" className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 shadow-sm">
      {tabs.map(t => (
        <button key={t.id} role="tab" aria-selected={active === t.id} onClick={() => onChange(t.id)}
          className={`relative flex items-center gap-2 whitespace-nowrap rounded-lg px-4 py-2 text-sm font-medium transition
            ${active === t.id ? 'bg-teal-700 text-white shadow' : 'text-slate-600 hover:bg-slate-100'}`}>
          {t.label}
          {t.badge ? (
            <span className={`rounded-full px-1.5 text-xs ${active === t.id ? 'bg-white text-teal-800' : t.urgent ? 'bg-rose-600 text-white' : 'bg-teal-100 text-teal-800'}`}>{t.badge}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function Card({ title, action, children, className = '', flush = false }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white shadow-sm transition-shadow hover:shadow-md ${flush ? 'overflow-hidden' : 'p-5'} ${className}`}>
      {(title || action) && (
        <div className={`flex items-center justify-between gap-2 ${flush ? 'px-5 pt-4 pb-3' : 'mb-3'}`}>
          {title && <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = 'slate', glass = false }) {
  const tones = { slate: 'text-slate-900', rose: 'text-rose-700', teal: 'text-teal-700', amber: 'text-amber-700', violet: 'text-violet-700' };
  if (glass) {
    return (
      <div className="rounded-xl bg-white/15 px-4 py-3 ring-1 ring-white/20 backdrop-blur-sm">
        <p className="text-[11px] font-medium uppercase tracking-wide text-teal-100">{label}</p>
        <p className="text-xl font-semibold text-white">{value}</p>
        {hint && <p className="text-xs text-teal-100/90">{hint}</p>}
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-semibold ${tones[tone]}`}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

export const STATUS_STYLE = {
  completed: 'bg-teal-100 text-teal-800',
  pending: 'bg-slate-100 text-slate-700',
  missed: 'bg-rose-100 text-rose-800',
};

export function StatusPill({ status }) {
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLE[status]}`}>{status}</span>;
}

export function Pill({ tone = 'slate', children }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700', teal: 'bg-teal-100 text-teal-800', rose: 'bg-rose-100 text-rose-800',
    amber: 'bg-amber-100 text-amber-800', violet: 'bg-violet-100 text-violet-800', sky: 'bg-sky-100 text-sky-800',
  };
  return <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export function ProgressBar({ value, light = false, label = 'Roadmap progress' }) {
  return (
    <div className={`h-2 w-full rounded-full ${light ? 'bg-white/25' : 'bg-slate-200'}`} role="progressbar" aria-label={label}
      aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-2 rounded-full transition-[width] duration-700 ease-out ${light ? 'bg-white' : 'bg-teal-600'}`} style={{ width: `${value}%` }} />
    </div>
  );
}

export function Skeleton({ rows = 3 }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-40" />
      <div className="grid gap-3 sm:grid-cols-4">{[0, 1, 2, 3].map(i => <div key={i} className="skeleton h-20" />)}</div>
      {Array.from({ length: rows }).map((_, i) => <div key={i} className="skeleton h-12" />)}
    </div>
  );
}

export function Toast({ message }) {
  if (!message) return null;
  return (
    <div role="status" className="animate-pop fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
      {message}
    </div>
  );
}
