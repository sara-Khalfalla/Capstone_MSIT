import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { fmtDate, timeAgo, todayISO, daysBetween } from '../lib/format.js';
import { exportCaseloadCsv, exportStudentPdf } from '../lib/exports.js';
import { Card, Skeleton, Pill, ProgressBar } from './Layout.jsx';
import MessageThread from './MessageThread.jsx';
import NotesPanel from './NotesPanel.jsx';
import { MatchBadge } from './MatchOutcome.jsx';
import { GUIDANCE_ENABLED } from '../lib/config.js';
import { TIERS, latestScores, byNeed, explain } from '../lib/guidance.js';

// Status from completion of the steps that were due by today.
export function studentStatus(doneDue, dueCount) {
  if (!dueCount) return { id: 'on_track', label: 'On track', tone: 'teal' };
  const r = doneDue / dueCount;
  if (r >= 0.7) return { id: 'on_track', label: 'On track', tone: 'teal' };
  if (r >= 0.5) return { id: 'attention', label: 'Needs attention', tone: 'amber' };
  return { id: 'overdue', label: 'Overdue', tone: 'rose' };
}

const Icon = {
  users: <path d="M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm13 9v-1a4 4 0 0 0-3-3.9M16 4.1a3 3 0 0 1 0 5.8" />,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>,
  alert: <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />,
  calendar: <><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18m-11 4 4 4m0-4-4 4" /></>,
  message: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M12 18v-6m-3 3 3 3 3-3" /></>,
  download: <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></>,
};
const Svg = ({ name, className = 'h-4 w-4' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{Icon[name]}</svg>
);

function StatCard({ icon, tone, value, label, active, onClick }) {
  const tones = { slate: 'bg-slate-100 text-slate-700', teal: 'bg-teal-100 text-teal-700', amber: 'bg-amber-100 text-amber-700', rose: 'bg-rose-100 text-rose-700' };
  return (
    <button onClick={onClick} className={`rounded-2xl border bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${active ? 'border-teal-500 ring-2 ring-teal-500/20' : 'border-slate-200'}`}>
      <span className={`grid h-10 w-10 place-items-center rounded-xl ${tones[tone]}`}><Svg name={icon} className="h-5 w-5" /></span>
      <p className="mt-3 text-3xl font-semibold text-slate-900">{value}</p>
      <p className="text-sm text-slate-500">{label}</p>
    </button>
  );
}

// M4 Mentor dashboard (FR-07, FR-10): one screen with the whole caseload; select a
// student to see their journey and message them in the same place.
export default function MentorDashboard({ profile }) {
  const [mine, setMine] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [students, setStudents] = useState([]);
  const [steps, setSteps] = useState([]);
  const [progress, setProgress] = useState([]);
  const [matches, setMatches] = useState({});
  const [msgs, setMsgs] = useState([]);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [openPhase, setOpenPhase] = useState(null);
  const [notes, setNotes] = useState([]);
  const [scores, setScores] = useState({ runId: null, byStudent: {} });
  const [run, setRun] = useState(null);
  const chatRef = useRef(null);

  const loadMessages = useCallback(async () => {
    const { data } = await supabase.from('messages').select('id, student_id, sender_role, kind, body, created_at, read_at, meeting_at, meeting_status').order('created_at');
    setMsgs(data ?? []);
  }, []);

  useEffect(() => {
    (async () => {
      const [{ data: m }, { data: c }, { data: s }, { data: st }, { data: mo }] = await Promise.all([
        supabase.from('mentors').select('*').eq('profile_id', profile.id).maybeSingle(),
        supabase.rpc('my_caseload_contacts'),
        supabase.from('students').select('student_id, name, email, applicant_type, needs_visa_sponsorship, first_choice_specialty, second_choice_specialty'),
        supabase.from('roadmap_steps').select('*').order('step_id'),
        supabase.from('match_outcomes').select('*'),
      ]);
      setMine(m); setContacts(c ?? []); setStudents(s ?? []); setSteps(st ?? []);
      setMatches(Object.fromEntries((mo ?? []).map(x => [x.student_id, x])));
      if (s?.length) {
        const { data: p } = await supabase.from('progress').select('student_id, step_id, status, completed_on, note').in('student_id', s.map(x => x.student_id));
        setProgress(p ?? []);
      }
      loadMessages();
      if (GUIDANCE_ENABLED) {
        // Guidance engine output (M3): readiness scores of the students this mentor can see.
        const [{ data: rs }, { data: runs }] = await Promise.all([
          supabase.from('readiness_scores').select('run_id, student_id, score, tier, factors'),
          supabase.from('assignment_runs').select('run_id, method, status, as_of'),
        ]);
        const latest = latestScores(rs);
        setScores(latest);
        setRun((runs ?? []).find(r => r.run_id === latest.runId) ?? null);
      }
    })();
  }, [profile.id, loadMessages]);

  const today = todayISO();
  const stepById = useMemo(() => Object.fromEntries(steps.map(s => [s.step_id, s])), [steps]);
  const dueCount = useMemo(() => steps.filter(s => s.due_date < today).length, [steps, today]);
  const phaseNames = useMemo(() => Object.fromEntries(steps.map(s => [s.phase, s.phase_name])), [steps]);

  const msgInfo = useMemo(() => {
    const map = {};
    for (const m of msgs) {
      const x = (map[m.student_id] ??= { last: null, lastStudent: null, unread: 0, urgent: false });
      x.last = m.created_at;
      if (m.sender_role === 'student') {
        x.lastStudent = m.created_at;
        if (!m.read_at) { x.unread += 1; if (m.kind === 'urgent') x.urgent = true; }
      }
    }
    return map;
  }, [msgs]);

  // One row per assigned student. Students who do not share progress appear with
  // their name only, so the mentor can still message them.
  const rows = useMemo(() => {
    const visible = Object.fromEntries(students.map(s => [s.student_id, s]));
    return contacts.map(c => {
      const s = visible[c.student_id];
      const info = msgInfo[c.student_id] ?? {};
      if (!s) return { student_id: c.student_id, name: c.name, private: true, info, lastActivity: info.lastStudent };
      const p = progress.filter(x => x.student_id === s.student_id);
      const completed = p.filter(x => x.status === 'completed');
      const doneDue = completed.filter(x => stepById[x.step_id]?.due_date < today).length;
      const pending = p.filter(x => x.status === 'pending').map(x => stepById[x.step_id]).filter(Boolean).sort((a, b) => a.due_date.localeCompare(b.due_date));
      const missed = p.filter(x => x.status === 'missed').length;
      const lastDone = completed.map(x => x.completed_on).filter(Boolean).sort().pop();
      const lastActivity = [lastDone, info.lastStudent?.slice(0, 10)].filter(Boolean).sort().pop();
      return {
        ...s, info, missed, completed: completed.length, total: p.length,
        pct: p.length ? Math.round((completed.length / p.length) * 100) : 0,
        // Current stage: the phase of the next step still to do (overdue steps are followed up separately).
        stage: (() => { const c = pending.find(x => x.due_date >= today) ?? pending[0]; return c ? `Phase ${c.phase} · ${c.phase_name}` : 'Roadmap complete'; })(),
        next: pending.find(x => x.due_date >= today), overdue: pending.filter(x => x.due_date < today),
        status: studentStatus(doneDue, dueCount), match: matches[s.student_id], lastActivity,
        readiness: scores.byStudent[s.student_id],
      };
    });
  }, [contacts, students, progress, msgInfo, stepById, steps, today, dueCount, matches, scores]);

  // With guidance on, the engine's tier replaces the simple completion rule.
  const useEngine = GUIDANCE_ENABLED && scores.runId !== null;
  const tierOf = (r) => (useEngine && r.readiness ? TIERS[r.readiness.tier] : r.status);
  const CARDS = useEngine
    ? [['on_track', 'check', 'teal', 'On track'], ['check_in', 'alert', 'amber', 'Check in'], ['priority', 'calendar', 'rose', 'Priority']]
    : [['on_track', 'check', 'teal', 'On track'], ['attention', 'alert', 'amber', 'Needs attention'], ['overdue', 'calendar', 'rose', 'Overdue']];

  const counts = { all: rows.length };
  for (const [id] of CARDS) counts[id] = rows.filter(r => tierOf(r)?.id === id).length;

  const order = { overdue: 0, priority: 0, attention: 1, check_in: 1, on_track: 2 };
  const shown = rows
    .filter(r => filter === 'all' || tierOf(r)?.id === filter)
    .filter(r => !query.trim() || `${r.name} ${r.email ?? ''} ${r.first_choice_specialty ?? ''}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (b.info.urgent - a.info.urgent) || (b.info.unread - a.info.unread)
      || (useEngine && a.readiness && b.readiness ? byNeed(a.readiness, b.readiness)
        : (order[tierOf(a)?.id] ?? 3) - (order[tierOf(b)?.id] ?? 3)) || a.name.localeCompare(b.name));

  const inbox = rows.filter(r => r.info.unread).sort((a, b) => b.info.urgent - a.info.urgent);

  function open(id, opts = {}) {
    setSelected(id);
    setOpenPhase(null);
    setDraft(opts.body || opts.meeting ? { body: opts.body ?? '', meeting: !!opts.meeting, t: Date.now() } : null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (opts.focusChat) setTimeout(() => chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350);
  }

  async function pdf(r) {
    setBusy(true);
    try {
      await exportStudentPdf(mine, r, steps, progress.filter(p => p.student_id === r.student_id), r.match, msgs.filter(m => m.student_id === r.student_id), notes);
    } finally { setBusy(false); }
  }

  if (!mine) return <Skeleton rows={5} />;

  const sel = selected ? rows.find(r => r.student_id === selected) : null;

  // ---------------- Student detail ----------------
  if (sel) {
    const first = sel.name.split(' ')[0];
    const byStep = Object.fromEntries(progress.filter(p => p.student_id === sel.student_id).map(p => [p.step_id, p]));
    const phases = [...new Set(steps.map(s => s.phase))];
    return (
      <div key={sel.student_id} className="animate-in space-y-5">
        <button onClick={() => setSelected(null)} className="inline-flex items-center gap-1 text-sm font-medium text-teal-700 transition hover:-translate-x-0.5">← All students</button>

        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">{sel.name}</h1>
              {sel.private ? (
                <p className="mt-1 text-sm text-slate-500">{sel.student_id} · has not shared roadmap progress with you. You can still message them.</p>
              ) : (
                <>
                  <p className="mt-1 text-sm text-slate-500">{sel.email} · {sel.applicant_type}{sel.needs_visa_sponsorship ? ' · needs visa sponsorship' : ''} · first choice {sel.first_choice_specialty}, second {sel.second_choice_specialty}</p>
                  <p className="mt-1 text-sm text-slate-700">{sel.stage} · {sel.completed}/{sel.total} steps · <span className="font-semibold">{sel.pct}%</span> · last activity {sel.lastActivity ? fmtDate(sel.lastActivity) : '—'}</p>
                  <div className="mt-2 flex flex-wrap gap-2"><Pill tone={tierOf(sel).tone}>{tierOf(sel).label}{useEngine && sel.readiness ? ` · ${sel.readiness.score.toFixed(0)}` : ''}</Pill><MatchBadge outcome={sel.match} />{sel.missed > 0 && <Pill tone="rose">{sel.missed} missed</Pill>}</div>
                </>
              )}
            </div>
            <div className="flex gap-2">
              <button onClick={() => chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-200 active:scale-95"><Svg name="message" /> Message</button>
              {!sel.private && (
                <button onClick={() => pdf(sel)} disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-4 py-2 text-sm font-medium text-slate-800 transition hover:bg-slate-200 active:scale-95 disabled:opacity-60"><Svg name="file" /> {busy ? 'Preparing…' : 'PDF report'}</button>
              )}
            </div>
          </div>
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-5">
            {useEngine && sel.readiness && (
              <Card title="Readiness" action={<span className="text-xs text-slate-500">Guidance run {scores.runId}{run?.as_of ? ` · as of ${fmtDate(run.as_of)}` : ''}</span>}>
                <div className="flex items-center gap-4">
                  <div className={`grid h-16 w-16 shrink-0 place-items-center rounded-2xl text-2xl font-semibold ${{ rose: 'bg-rose-100 text-rose-800', amber: 'bg-amber-100 text-amber-800', teal: 'bg-teal-100 text-teal-800' }[TIERS[sel.readiness.tier].tone]}`}>
                    {sel.readiness.score.toFixed(0)}
                  </div>
                  <ul className="space-y-1 text-sm text-slate-700">
                    {explain(sel.readiness.factors).map(line => <li key={line}>{line}</li>)}
                  </ul>
                </div>
                {sel.needs_visa_sponsorship && (
                  <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900">Guidance flag: needs visa sponsorship. Plan programs that sponsor visas; this never lowers the score.</p>
                )}
                <p className="mt-3 text-xs text-slate-500">Score = 75% steps done (recent deadlines count more) + 25% done on time. Priority under 50, check in 50–69, on track 70 and above.</p>
              </Card>
            )}

            {!sel.private && (sel.next || sel.overdue.length > 0) && (
              <Card title="Deadlines to follow up">
                <ul className="space-y-2">
                  {[...sel.overdue.slice(0, 3), ...(sel.next ? [sel.next] : [])].map(s => {
                    const d = daysBetween(today, s.due_date);
                    return (
                      <li key={s.step_id} className="flex items-center gap-3 rounded-lg bg-slate-50 p-2.5">
                        <span className={`w-20 shrink-0 rounded-md px-2 py-1 text-center text-xs font-medium ${d < 0 ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'}`}>{d < 0 ? `${-d} day${d === -1 ? '' : 's'} late` : d === 0 ? 'due today' : `in ${d} day${d === 1 ? '' : 's'}`}</span>
                        <span className="flex-1 text-sm text-slate-800">{s.title}<span className="block text-xs text-slate-500">due {fmtDate(s.due_date)}</span></span>
                        <button onClick={() => open(sel.student_id, { body: `Hi ${first}, a reminder that "${s.title}" ${d < 0 ? 'was due' : 'is due'} on ${fmtDate(s.due_date)}. Let's meet to plan it.`, meeting: true, focusChat: true })}
                          className="rounded-full bg-violet-700 px-3 py-1 text-xs font-medium text-white transition hover:bg-violet-800 active:scale-95">Remind & meet</button>
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}

            {!sel.private && (
              <Card title="Journey progress">
                <div className="space-y-2">
                  {phases.map(ph => {
                    const ps = steps.filter(s => s.phase === ph);
                    const done = ps.filter(s => byStep[s.step_id]?.status === 'completed').length;
                    const missed = ps.some(s => byStep[s.step_id]?.status === 'missed');
                    const isOpen = openPhase === ph;
                    return (
                      <div key={ph} className={`rounded-xl border transition ${isOpen ? 'border-teal-300' : 'border-slate-200'}`}>
                        <button onClick={() => setOpenPhase(isOpen ? null : ph)} aria-expanded={isOpen} className="flex w-full items-center gap-3 px-3 py-2.5 text-left">
                          <span className={`grid h-7 w-7 place-items-center rounded-md text-xs font-semibold ${done === ps.length ? 'bg-teal-600 text-white' : missed ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}`}>{ph}</span>
                          <span className="flex-1 text-sm font-medium text-slate-900">{phaseNames[ph]}</span>
                          <span className="text-xs text-slate-500">{done}/{ps.length}</span>
                          <span className={`text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}>▾</span>
                        </button>
                        <div className={`collapsible ${isOpen ? 'open' : ''}`}>
                          <div>
                            <ul className="space-y-1.5 border-t border-slate-100 px-4 py-3">
                              {ps.map(s => {
                                const st = byStep[s.step_id]?.status ?? 'pending';
                                return (
                                  <li key={s.step_id} className="flex items-start gap-2 text-sm">
                                    <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full border text-[10px] ${st === 'completed' ? 'border-teal-600 text-teal-700' : st === 'missed' ? 'border-rose-500 text-rose-600' : 'border-slate-300'}`}>{st === 'completed' ? '✓' : st === 'missed' ? '!' : ''}</span>
                                    <span className={st === 'completed' ? 'text-slate-400 line-through' : st === 'missed' ? 'text-rose-700' : 'text-slate-700'}>
                                      {s.title} <span className="text-xs text-slate-400 no-underline">· {fmtDate(s.due_date)}</span>
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}
          </div>

          <div className="space-y-5">
          <Card title="Mentor / admin notes">
            <NotesPanel studentId={sel.student_id} userId={profile.id} onChange={setNotes}
              studentNotes={steps.filter(s => byStep[s.step_id]?.note).map(s => ({ ...s, note: byStep[s.step_id].note }))} />
          </Card>
          <div ref={chatRef} className="scroll-mt-20">
            <Card title={`Messages with ${first}`}>
              <MessageThread studentId={sel.student_id} mentorId={mine.mentor_id} viewer="mentor" otherName={first}
                draft={draft} onChange={loadMessages} />
            </Card>
          </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- Caseload dashboard ----------------
  return (
    <div className="space-y-6">
      <div className="animate-in flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Mentor console</h1>
          <p className="text-sm text-slate-500">{mine.name} · {mine.specialty} · caseload cap {mine.caseload_cap}</p>
        </div>
      </div>

      <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon="users" tone="slate" value={counts.all} label="Assigned students" active={filter === 'all'} onClick={() => setFilter('all')} />
        {CARDS.map(([id, icon, tone, label]) => (
          <StatCard key={id} icon={icon} tone={tone} value={counts[id]} label={label} active={filter === id} onClick={() => setFilter(id)} />
        ))}
      </div>

      {inbox.length > 0 && (
        <div className="animate-in flex flex-wrap items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm">
          <Svg name="message" className="h-5 w-5 text-rose-700" />
          <span className="font-medium text-rose-900">New messages:</span>
          {inbox.map(r => (
            <button key={r.student_id} onClick={() => open(r.student_id, { focusChat: true })}
              className={`rounded-full px-3 py-1 text-xs font-medium transition active:scale-95 ${r.info.urgent ? 'bg-rose-600 text-white hover:bg-rose-700' : 'bg-white text-rose-800 ring-1 ring-rose-200 hover:bg-rose-100'}`}>
              {r.name}{r.info.urgent ? ' · urgent' : ` · ${r.info.unread}`}
            </button>
          ))}
        </div>
      )}

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Your students</h2>
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-500 focus-within:border-teal-600">
              <Svg name="search" />
              <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search students…" className="w-44 bg-transparent text-slate-800 outline-none" />
            </label>
            <button onClick={() => exportCaseloadCsv(mine, rows.filter(r => !r.private))}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-4 py-1.5 text-sm font-medium text-slate-800 transition hover:bg-slate-200 active:scale-95"><Svg name="download" /> CSV</button>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3">Student</th><th className="hidden px-3 py-3 md:table-cell">Specialty</th>
                <th className="px-3 py-3">Current stage</th><th className="px-3 py-3">Progress</th><th className="px-3 py-3">{useEngine ? 'Readiness' : 'Status'}</th>
                <th className="hidden px-3 py-3 sm:table-cell">Last activity</th><th className="w-8"><span className="sr-only">Open</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map(r => (
                <tr key={r.student_id} onClick={() => open(r.student_id)} className="cursor-pointer transition hover:bg-teal-50/50">
                  <td className="px-5 py-3">
                    <p className="flex items-center gap-2 font-medium text-slate-900">{r.name}
                      {r.info.unread > 0 && <span title="Unread messages" className={`inline-flex items-center gap-1 rounded-full px-1.5 text-[11px] ${r.info.urgent ? 'bg-rose-600 text-white' : 'bg-teal-100 text-teal-800'}`}><Svg name="message" className="h-3 w-3" />{r.info.unread}</span>}
                    </p>
                    <p className="text-xs text-slate-500">{r.email ?? r.student_id}</p>
                  </td>
                  <td className="hidden whitespace-nowrap px-3 py-3 text-slate-600 md:table-cell">{r.first_choice_specialty ?? '—'}</td>
                  <td className="px-3 py-3 text-slate-700">{r.private ? <span className="text-slate-500">Not sharing progress</span> : r.stage}</td>
                  <td className="w-36 px-3 py-3">{r.private ? <span className="text-slate-500">—</span> : (
                    <div className="flex items-center gap-2"><div className="flex-1"><ProgressBar value={r.pct} label={`${r.name}: roadmap progress`} /></div><span className="w-9 text-right text-xs font-medium text-slate-600">{r.pct}%</span></div>
                  )}</td>
                  <td className="px-3 py-3">{r.private ? <Pill>Private</Pill> : (
                    <span className="flex items-center gap-2"><Pill tone={tierOf(r).tone}>{tierOf(r).label}</Pill>
                      {useEngine && r.readiness && <span className="text-xs font-medium tabular-nums text-slate-600">{r.readiness.score.toFixed(0)}</span>}</span>
                  )}</td>
                  <td className="hidden px-3 py-3 text-xs text-slate-500 sm:table-cell">{r.lastActivity ? fmtDate(r.lastActivity) : '—'}</td>
                  <td className="pr-4 text-slate-400">›</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={7} className="px-5 py-8 text-center text-slate-500">No students match this view.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {useEngine
            ? `Readiness from guidance run ${scores.runId}${run?.as_of ? `, as of ${fmtDate(run.as_of)}` : ''}: students most in need are listed first. Priority under 50, check in 50–69, on track 70 and above.`
            : 'Status compares steps completed with steps due so far: on track 70% or more, needs attention 50–69%, overdue under 50%.'}
          {' '}Last contact with any student: {timeAgo(msgs.at(-1)?.created_at)}.
        </p>
      </section>
    </div>
  );
}
