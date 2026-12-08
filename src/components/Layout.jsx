import { Logo } from './SignIn.jsx';

const ROLE_STYLE = {
  student: 'bg-sky-100 text-sky-800',
  mentor: 'bg-violet-100 text-violet-800',
  admin: 'bg-amber-100 text-amber-800',
};

export default function Layout({ profile, email, onSignOut, children }) {
  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Logo />
          <div className="flex items-center gap-3 text-sm">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${ROLE_STYLE[profile.role]}`}>{profile.role}</span>
            <span className="hidden sm:inline text-slate-600">{profile.display_name ?? email}</span>
            <button onClick={onSignOut} className="rounded-lg border border-slate-300 px-3 py-1 text-slate-700 hover:bg-slate-100">Sign out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 text-xs text-slate-400">
        Prototype for MSIT 5910 · all records are synthetic · access is enforced by database policies
      </footer>
    </div>
  );
}

// Small shared pieces used by the three role views.
export function Card({ title, children, className = '', flush = false }) {
  return (
    <section className={`rounded-xl border border-slate-200 bg-white shadow-sm ${flush ? 'overflow-hidden' : 'p-5'} ${className}`}>
      {title && <h2 className={`text-sm font-semibold uppercase tracking-wide text-slate-500 ${flush ? 'px-5 pt-4 pb-3' : 'mb-3'}`}>{title}</h2>}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = 'slate' }) {
  const tones = { slate: 'text-slate-900', rose: 'text-rose-700', teal: 'text-teal-700', amber: 'text-amber-700' };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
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

export const fmtDate = (d) => d ? new Date(d + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';

export function ProgressBar({ value }) {
  return (
    <div className="h-2 w-full rounded-full bg-slate-200" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-2 rounded-full bg-teal-600 transition-all" style={{ width: `${value}%` }} />
    </div>
  );
}
