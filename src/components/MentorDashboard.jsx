import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { Card, Stat, StatusPill, ProgressBar, fmtDate } from './Layout.jsx';

const today = () => new Date().toISOString().slice(0, 10);

// M4 Mentor dashboard (FR-07): assigned students who consented, ranked by urgency.
// The query asks for "students" with no filter; Row Level Security returns only
// the rows this mentor is allowed to see.
export default function MentorDashboard({ profile }) {
  const [mine, setMine] = useState(null);
  const [caseload, setCaseload] = useState(0);
  const [students, setStudents] = useState([]);
  const [steps, setSteps] = useState([]);
  const [progress, setProgress] = useState([]);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    (async () => {
      const [{ data: m }, { data: a }, { data: s }, { data: st }] = await Promise.all([
        supabase.from('mentors').select('*').eq('profile_id', profile.id).maybeSingle(),
        supabase.from('assignments').select('run_id, student_id').order('run_id', { ascending: false }),
        supabase.from('students').select('student_id, name, applicant_type, needs_visa_sponsorship, first_choice_specialty, second_choice_specialty'),
        supabase.from('roadmap_steps').select('*').order('step_id'),
      ]);
      const latest = a?.[0]?.run_id;
      const mineRows = (m && a) ? a.filter(r => r.run_id === latest) : [];
      setMine(m);
      setCaseload(mineRows.length);
      setStudents(s ?? []);
      setSteps(st ?? []);
      if (s?.length) {
        const { data: p } = await supabase.from('progress').select('student_id, step_id, status, completed_on, note')
          .in('student_id', s.map(x => x.student_id));
        setProgress(p ?? []);
      }
    })();
  }, [profile.id]);

  const due = useMemo(() => Object.fromEntries(steps.map(s => [s.step_id, s])), [steps]);

  const rows = useMemo(() => students.map(s => {
    const mineP = progress.filter(p => p.student_id === s.student_id);
    const completed = mineP.filter(p => p.status === 'completed').length;
    const missed = mineP.filter(p => p.status === 'missed').length;
    const next = mineP.filter(p => p.status === 'pending').map(p => due[p.step_id]).filter(Boolean)
      .sort((x, y) => x.due_date.localeCompare(y.due_date))[0];
    return { ...s, completed, missed, next, total: mineP.length };
  }).sort((a, b) => b.missed - a.missed || (a.next?.due_date ?? '9').localeCompare(b.next?.due_date ?? '9')), [students, progress, due]);

  if (!mine) return <p className="text-slate-500">Loading your caseload…</p>;

  const hidden = caseload - students.length;
  const attention = rows.filter(r => r.missed >= 5).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{mine.name}</h1>
        <p className="text-slate-500">{mine.specialty} · caseload cap {mine.caseload_cap}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Assigned students" value={caseload} hint="Latest assignment run" />
        <Stat label="Sharing progress" value={students.length} hint="Visible to you" tone="teal" />
        <Stat label="Not sharing" value={hidden} hint="Hidden by their consent choice" />
        <Stat label="Need a check-in" value={attention} hint="Five or more missed deadlines" tone={attention ? 'rose' : 'slate'} />
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <Card title="Students by urgency" className="lg:col-span-3" flush>
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-4 py-2">Student</th><th className="px-2 py-2">Progress</th><th className="px-2 py-2">Missed</th><th className="px-4 py-2">Next deadline</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map(r => (
                <tr key={r.student_id} onClick={() => setSelected(r)}
                  className={`cursor-pointer hover:bg-teal-50/50 ${selected?.student_id === r.student_id ? 'bg-teal-50' : ''}`}>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-slate-900">{r.name}</p>
                    <p className="text-xs text-slate-500">{r.applicant_type}{r.needs_visa_sponsorship && ' · visa sponsorship'}</p>
                  </td>
                  <td className="px-2 py-2.5 w-28"><ProgressBar value={r.total ? (r.completed / r.total) * 100 : 0} />
                    <span className="text-xs text-slate-500">{r.completed}/{r.total}</span></td>
                  <td className="px-2 py-2.5">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.missed >= 5 ? 'bg-rose-100 text-rose-800' : r.missed ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{r.missed}</span>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">{r.next ? <>{fmtDate(r.next.due_date)}{r.next.due_date < today() && <span className="ml-1 font-medium text-amber-700">overdue</span>}<br /><span className="text-slate-400">{r.next.title}</span></> : '—'}</td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">No students are sharing progress with you yet.</td></tr>}
            </tbody>
          </table>
        </Card>

        <Card title={selected ? selected.name : 'Student detail'} className="lg:col-span-2">
          {!selected ? (
            <p className="text-sm text-slate-500">Select a student to see their roadmap. Students who have not consented are never sent to this page, so they cannot appear here.</p>
          ) : (
            <>
              <p className="text-sm text-slate-500 mb-3">First choice {selected.first_choice_specialty} · second choice {selected.second_choice_specialty}</p>
              <ul className="max-h-[28rem] space-y-1.5 overflow-y-auto pr-1">
                {steps.map(s => {
                  const p = progress.find(x => x.student_id === selected.student_id && x.step_id === s.step_id);
                  const overdue = p?.status === 'pending' && s.due_date < today();
                  return (
                    <li key={s.step_id} className="flex items-start justify-between gap-2 text-sm">
                      <span className="text-slate-700">
                        <span className="text-xs text-slate-400 mr-1">{s.step_id}</span>{s.title}
                        {overdue && <span className="ml-1 text-xs text-amber-700">overdue</span>}
                        {p?.note && <span className="block text-xs italic text-slate-500">“{p.note}”</span>}
                      </span>
                      <StatusPill status={p?.status ?? 'pending'} />
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Card>
      </div>
      <p className="text-xs text-slate-400">Readiness scores and support tiers will appear here once the guidance engine (Unit 5) runs.</p>
    </div>
  );
}
