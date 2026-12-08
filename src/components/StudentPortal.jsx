import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { Card, Stat, StatusPill, ProgressBar, fmtDate } from './Layout.jsx';

const today = () => new Date().toISOString().slice(0, 10);

// M2 Student portal: roadmap with autosaved progress (FR-02, FR-03) and the
// consent switch that controls whether the mentor can see it (FR-04).
export default function StudentPortal() {
  const [me, setMe] = useState(null);
  const [steps, setSteps] = useState([]);
  const [progress, setProgress] = useState({});
  const [consent, setConsent] = useState(null);
  const [mentor, setMentor] = useState(null);
  const [saving, setSaving] = useState('');
  const [error, setError] = useState('');
  const [openPhase, setOpenPhase] = useState(null);

  useEffect(() => {
    (async () => {
      const { data: student, error: e1 } = await supabase.from('students').select('*').single();
      if (e1) { setError('No student record is linked to this account.'); return; }
      const [{ data: s }, { data: p }, { data: c }, { data: a }] = await Promise.all([
        supabase.from('roadmap_steps').select('*').order('step_id'),
        supabase.from('progress').select('step_id, status, completed_on, note').eq('student_id', student.student_id),
        supabase.from('consents').select('share_with_mentor').eq('student_id', student.student_id).single(),
        supabase.from('assignments').select('run_id, specialty_fit, mentors(name, specialty)')
          .eq('student_id', student.student_id).order('run_id', { ascending: false }).limit(1),
      ]);
      setMe(student);
      setSteps(s ?? []);
      setProgress(Object.fromEntries((p ?? []).map(r => [r.step_id, r])));
      setConsent(c?.share_with_mentor ?? false);
      setMentor(a?.[0]?.mentors ?? null);
      const firstOpen = (s ?? []).find(st => (p ?? []).find(r => r.step_id === st.step_id)?.status !== 'completed');
      setOpenPhase(firstOpen?.phase ?? 1);
    })();
  }, []);

  const phases = useMemo(() => {
    const map = new Map();
    for (const s of steps) {
      if (!map.has(s.phase)) map.set(s.phase, { phase: s.phase, name: s.phase_name, steps: [] });
      map.get(s.phase).steps.push(s);
    }
    return [...map.values()];
  }, [steps]);

  const counts = useMemo(() => {
    const c = { completed: 0, missed: 0, pending: 0 };
    Object.values(progress).forEach(r => { c[r.status] += 1; });
    return c;
  }, [progress]);

  const nextStep = steps.find(s => progress[s.step_id]?.status === 'pending' && s.due_date >= today());

  async function save(stepId, patch) {
    const before = progress[stepId];
    setProgress(p => ({ ...p, [stepId]: { ...p[stepId], ...patch } }));
    setSaving('Saving…');
    const { error: e } = await supabase.from('progress').update(patch).eq('student_id', me.student_id).eq('step_id', stepId);
    if (e) { setProgress(p => ({ ...p, [stepId]: before })); setSaving('Could not save. Try again.'); return; }
    setSaving('All changes saved');
  }

  function toggle(step) {
    const done = progress[step.step_id]?.status === 'completed';
    if (done) save(step.step_id, { status: step.due_date < today() ? 'missed' : 'pending', completed_on: null });
    else save(step.step_id, { status: 'completed', completed_on: today() });
  }

  async function toggleConsent() {
    const next = !consent;
    setConsent(next);
    const { error: e } = await supabase.from('consents')
      .update({ share_with_mentor: next, updated_at: new Date().toISOString() }).eq('student_id', me.student_id);
    if (e) setConsent(!next);
  }

  if (error) return <Card><p className="text-slate-600">{error}</p></Card>;
  if (!me) return <p className="text-slate-500">Loading your roadmap…</p>;

  const pct = steps.length ? (counts.completed / steps.length) * 100 : 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Welcome back, {me.name.split(' ')[0]}</h1>
        <p className="text-slate-500">{me.applicant_type} · first choice {me.first_choice_specialty}, second choice {me.second_choice_specialty}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Steps completed" value={`${counts.completed} / ${steps.length}`} hint={`${Math.round(pct)}% of the roadmap`} tone="teal" />
        <Stat label="Missed deadlines" value={counts.missed} hint="Talk these through with your mentor" tone={counts.missed ? 'rose' : 'slate'} />
        <Stat label="Next deadline" value={nextStep ? fmtDate(nextStep.due_date) : '—'} hint={nextStep?.title} />
        <Stat label="Visa sponsorship" value={me.needs_visa_sponsorship ? 'Needed' : 'Not needed'} hint="Used only to guide program choices" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Your residency mentor" className="lg:col-span-1">
          {mentor ? (
            <>
              <p className="font-medium text-slate-900">{mentor.name}</p>
              <p className="text-sm text-slate-500">{mentor.specialty}</p>
            </>
          ) : <p className="text-sm text-slate-500">Not assigned yet.</p>}
          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 p-3">
            <input type="checkbox" checked={consent} onChange={toggleConsent} className="mt-1 h-4 w-4 accent-teal-700" />
            <span className="text-sm text-slate-700">
              <span className="font-medium">Share my progress with my mentor.</span><br />
              When this is off, your mentor cannot see your roadmap. You can change it at any time.
            </span>
          </label>
        </Card>

        <Card title="Overall progress" className="lg:col-span-2">
          <ProgressBar value={pct} />
          <div className="mt-4 grid grid-cols-9 gap-1">
            {phases.map(ph => {
              const done = ph.steps.filter(s => progress[s.step_id]?.status === 'completed').length;
              const missed = ph.steps.some(s => progress[s.step_id]?.status === 'missed');
              return (
                <button key={ph.phase} onClick={() => setOpenPhase(ph.phase)} title={ph.name}
                  className={`rounded-md p-1.5 text-center text-xs ${openPhase === ph.phase ? 'ring-2 ring-teal-600' : ''} ${done === ph.steps.length ? 'bg-teal-600 text-white' : missed ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}`}>
                  <span className="block font-semibold">P{ph.phase}</span>{done}/{ph.steps.length}
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-slate-500">Phases turn green when finished and red when a deadline was missed. Select one to open it.</p>
        </Card>
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-slate-900">Match roadmap</h2>
        <span className="text-xs text-slate-500" aria-live="polite">{saving}</span>
      </div>

      <div className="space-y-3">
        {phases.map(ph => (
          <section key={ph.phase} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <button onClick={() => setOpenPhase(openPhase === ph.phase ? null : ph.phase)}
              className="flex w-full items-center justify-between px-5 py-3 text-left hover:bg-slate-50">
              <span className="font-medium text-slate-900">Phase {ph.phase} · {ph.name}</span>
              <span className="text-sm text-slate-500">
                {ph.steps.filter(s => progress[s.step_id]?.status === 'completed').length} of {ph.steps.length} done {openPhase === ph.phase ? '▴' : '▾'}
              </span>
            </button>
            {openPhase === ph.phase && (
              <ul className="divide-y divide-slate-100 border-t border-slate-100">
                {ph.steps.map(s => <StepRow key={s.step_id} step={s} row={progress[s.step_id]} onToggle={() => toggle(s)}
                  onNote={note => save(s.step_id, { note })} />)}
              </ul>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function StepRow({ step, row, onToggle, onNote }) {
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState(row?.note ?? '');
  const status = row?.status ?? 'pending';
  const overdue = status === 'pending' && step.due_date < today();
  return (
    <li className="px-5 py-3">
      <div className="flex items-center gap-3">
        <input type="checkbox" checked={status === 'completed'} onChange={onToggle}
          aria-label={`Mark "${step.title}" complete`} className="h-4 w-4 accent-teal-700" />
        <div className="flex-1">
          <p className={`text-sm ${status === 'completed' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{step.title}</p>
          <p className="text-xs text-slate-500">
            Due {fmtDate(step.due_date)}
            {row?.completed_on && <> · completed {fmtDate(row.completed_on)}</>}
            {overdue && <span className="ml-1 font-medium text-amber-700">· overdue</span>}
          </p>
        </div>
        <StatusPill status={status} />
        <button onClick={() => setShowNote(v => !v)} className="text-xs text-teal-700 hover:underline">
          {row?.note ? 'Edit note' : 'Add note'}
        </button>
      </div>
      {showNote && (
        <textarea value={note} onChange={e => setNote(e.target.value)} onBlur={() => onNote(note)} rows={2}
          placeholder="Note for this step (saved automatically; your mentor sees it only while you share progress)"
          className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600" />
      )}
    </li>
  );
}
