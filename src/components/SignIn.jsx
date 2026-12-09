import { useState } from 'react';
import { supabase } from '../lib/supabase.js';

const DEMO = [
  ['Student', 'student.demo@example.edu'],
  ['Mentor', 'mentor.demo@example.edu'],
  ['Administrator', 'admin.demo@example.edu'],
];

// M1 Authentication: email and password through Supabase Auth (FR-01).
export default function SignIn() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (err) setError(err.message === 'Invalid login credentials' ? 'That email and password do not match.' : err.message);
    setBusy(false);
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-teal-900 p-12 text-teal-50 lg:flex lg:flex-col lg:justify-between">
        <img src={`${import.meta.env.BASE_URL}images/signin.webp`} alt="" aria-hidden="true"
          className="absolute inset-0 h-full w-full object-cover opacity-60 animate-fade" style={{ objectPosition: '70% center' }} />
        <div className="absolute inset-0 bg-gradient-to-t from-teal-950 via-teal-900/70 to-teal-900/30" />
        <div className="relative"><Logo light /></div>
        <div className="relative animate-in">
          <h1 className="text-4xl font-semibold leading-tight">Every step of the Match,<br />in one place.</h1>
          <p className="mt-4 max-w-md text-teal-100">
            A nine-phase roadmap for applicants, a priority view for residency mentors, and a cohort
            overview for program staff.
          </p>
        </div>
        <p className="relative text-xs text-teal-200">Prototype · synthetic data only · MSIT 5910 Capstone</p>
      </section>

      <section className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="animate-in w-full max-w-sm space-y-5">
          <div className="lg:hidden"><Logo /></div>
          <div>
            <h2 className="text-2xl font-semibold text-slate-900">Sign in</h2>
            <p className="text-sm text-slate-500">Use the account your program set up for you.</p>
          </div>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Email</span>
            <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 outline-none" />
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Password</span>
            <input type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 outline-none" />
          </label>
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
          <button disabled={busy} className="w-full rounded-lg bg-teal-700 py-2.5 font-medium text-white transition hover:bg-teal-800 active:scale-[.98] disabled:opacity-60">
            {busy ? 'Signing in…' : 'Sign in'}
          </button>

          <div className="rounded-lg border border-dashed border-slate-300 p-3 text-xs text-slate-500">
            <p className="mb-1 font-medium text-slate-600">Demo accounts (synthetic)</p>
            {DEMO.map(([role, addr]) => (
              <button type="button" key={addr} onClick={() => setEmail(addr)}
                className="flex w-full justify-between rounded px-1 py-0.5 text-left hover:bg-slate-100">
                <span>{role}</span><span className="font-mono">{addr}</span>
              </button>
            ))}
          </div>
        </form>
      </section>
    </div>
  );
}

export function Logo({ light = false }) {
  return (
    <div className="flex items-center gap-2">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden="true">
        <rect width="32" height="32" rx="7" fill={light ? '#ccfbf1' : '#0f766e'} />
        <path d="M8 23 L14 15 L18 19 L24 9" stroke={light ? '#115e59' : '#fff'} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="24" cy="9" r="2.5" fill={light ? '#115e59' : '#fff'} />
      </svg>
      <span className={`font-semibold ${light ? 'text-white' : 'text-slate-900'}`}>RPO <span className="font-normal opacity-70">Residency Path Organizer</span></span>
    </div>
  );
}
