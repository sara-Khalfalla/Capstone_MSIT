import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { fmtDate, fmtDateTime, timeAgo, todayISO, daysBetween } from '../lib/format.js';
import { exportCaseloadCsv, exportStudentPdf } from '../lib/exports.js';
import { Card, Hero, Stat, StatusPill, ProgressBar, Tabs, Skeleton, Pill } from './Layout.jsx';
import MessageThread from './MessageThread.jsx';
import { MatchBadge } from './MatchOutcome.jsx';

// M4 Mentor dashboard (FR-07, FR-10): consenting students ranked by urgency,
// approaching deadlines, messages and meeting requests, CSV and PDF downloads.
export default function MentorDashboard({ profile }) {
  const [mine, setMine] = useState(null);
  const [contacts, setContacts] = useState([]);
  const [students, setStudents] = useState([]);
  const [steps, setSteps] = useState([]);
  const [progress, setProgress] = useState([]);
  const [matches, setMatches] = useState({});
  const [msgs, setMsgs] = useState([]);
  const [tab, setTab] = useState('students');
  const [selected, setSelected] = useState(null);
  const [chatWith, setChatWith] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState('');

  const loadMessages = useCallback(async () => {
    const { data } = await supabase.from('messages').select('id, student_id, sender_role, kind, created_at, read_at, meeting_at, meeting_status').order('created_at');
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
    })();
  }, [profile.id, loadMessages]);

  const due = useMemo(() => Object.fromEntries(steps.map(s => [s.step_id, s])), [steps]);
  const today = todayISO();

  const lastContact = useMemo(() => {
    const map = {};
    msgs.forEach(m => { map[m.student_id] = m.created_at; });
    return map;
  }, [msgs]);

  const unreadBy = useMemo(() => {
    const map = {};
    msgs.filter(m => m.sender_role === 'student' && !m.read_at).forEach(m => {
      map[m.student_id] = map[m.student_id] ?? { n: 0, urgent: false };
      map[m.student_id].n += 1;
      if (m.kind === 'urgent') map[m.student_id].urgent = true;
    });
    return map;
  }, [msgs]);

  const rows = useMemo(() => students.map(s => {
    const p = progress.filter(x => x.student_id === s.student_id);
    const completed = p.filter(x => x.status === 'completed').length;
    const missed = p.filter(x => x.status === 'missed').length;
    const pending = p.filter(x => x.status === 'pending').map(x => due[x.step_id]).filter(Boolean).sort((a, b) => a.due_date.localeCompare(b.due_date));
    const next = pending.find(x => x.due_date >= today) ?? pending[0];
    return { ...s, completed, missed, next, overdue: pending.filter(x => x.due_date < today).length, total: p.length, match: matches[s.student_id], lastContact: lastContact[s.student_id] };
  }).sort((a, b) => b.missed - a.missed || (a.next?.due_date ?? '9').localeCompare(b.next?.due_date ?? '9')), [students, progress, due, matches, lastContact, today]);

  // Pending steps due in the next 21 days, plus anything overdue, for consenting students.
  const deadlines = useMemo(() => {
    const list = [];
    for (const r of rows) {
      progress.filter(x => x.student_id === r.student_id && x.status === 'pending').forEach(x => {
        const s = due[x.step_id];
        if (!s) return;
        const days = daysBetween(today, s.due_date);
        if (days <= 21) list.push({ student: r, step: s, days });
      });
    }
    return list.sort((a, b) => a.days - b.days);
  }, [rows, progress, due, today]);

  const unreadTotal = Object.values(unreadBy).reduce((n, x) => n + x.n, 0);
  const urgentOpen = Object.values(unreadBy).some(x => x.urgent);

  function openChat(studentId, body = '', meeting = false) {
    setChatWith(studentId);
    setDraft(body || meeting ? { body, meeting, t: Date.now() } : null);
    setTab('messages');
  }

  async function downloadPdf(r) {
    setBusy(r.student_id);
    try {
      await exportStudentPdf(mine, r, steps, progress.filter(p => p.student_id === r.student_id), r.match);
    } finally { setBusy(''); }
  }

  if (!mine) return <Skeleton rows={5} />;

  const hidden = contacts.length - students.length;
  const attention = rows.filter(r => r.missed >= 5).length;
  const sel = selected ? rows.find(r => r.student_id === selected) : null;
  const chatContact = contacts.find(c => c.student_id === chatWith);
  const meetingsUpcoming = msgs.filter(m => m.kind === 'meeting_request' && ['requested', 'confirmed'].includes(m.meeting_status) && new Date(m.meeting_at) > new Date()).length;

  return (
    <div>
      <Hero image="mentor-hero" position="center 14%" eyebrow={`Residency mentor · ${mine.specialty}`} title={mine.name}
        subtitle="Your caseload, ranked so the students who need you most are at the top.">
        <div className="grid grid-cols-3 gap-2">
          <Stat glass label="Assigned" value={contacts.length} />
          <Stat glass label="Sharing" value={students.length} />
          <Stat glass label="Unread" value={unreadTotal} />
        </div>
      </Hero>

      <Tabs active={tab} onChange={setTab} tabs={[
        { id: 'students', label: 'Students' },
        { id: 'deadlines', label: 'Deadlines', badge: deadlines.filter(d => d.days >= 0 && d.days <= 14).length },
        { id: 'messages', label: 'Messages', badge: unreadTotal, urgent: urgentOpen },
      ]} />

      <div key={tab} className="animate-in">
        {tab === 'students' && (
          <div className="space-y-6">
            <div className="stagger grid gap-4 sm:grid-cols-4">
              <Stat label="Sharing progress" value={students.length} hint="Visible to you" tone="teal" />
              <Stat label="Not sharing" value={hidden} hint="You can still message them" />
              <Stat label="Need a check-in" value={attention} hint="Five or more missed deadlines" tone={attention ? 'rose' : 'slate'} />
              <Stat label="Upcoming meetings" value={meetingsUpcoming} hint="Requested or confirmed" tone="violet" />
            </div>

            <div className="grid gap-6 lg:grid-cols-5">
              <Card title="Students by urgency" flush className="lg:col-span-3"
                action={<button onClick={() => exportCaseloadCsv(mine, rows)} className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 active:scale-95">⬇ Download CSV</button>}>
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-4 py-2">Student</th><th className="px-2 py-2">Progress</th><th className="px-2 py-2">Missed</th><th className="px-4 py-2">Next deadline</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map(r => (
                      <tr key={r.student_id} onClick={() => setSelected(r.student_id)}
                        className={`cursor-pointer transition hover:bg-teal-50/60 ${selected === r.student_id ? 'bg-teal-50' : ''}`}>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-slate-900">{r.name} {unreadBy[r.student_id]?.urgent && <Pill tone="rose">urgent</Pill>}</p>
                          <p className="text-xs text-slate-500">{r.applicant_type}{r.needs_visa_sponsorship && ' · visa sponsorship'}</p>
                        </td>
                        <td className="w-28 px-2 py-2.5"><ProgressBar value={r.total ? (r.completed / r.total) * 100 : 0} />
                          <span className="text-xs text-slate-500">{r.completed}/{r.total}</span></td>
                        <td className="px-2 py-2.5">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.missed >= 5 ? 'bg-rose-100 text-rose-800' : r.missed ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{r.missed}</span>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600">{r.next ? <>{fmtDate(r.next.due_date)}{r.next.due_date < today && <span className="ml-1 font-medium text-amber-700">overdue</span>}<br /><span className="text-slate-400">{r.next.title}</span></> : '—'}</td>
                      </tr>
                    ))}
                    {!rows.length && <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">No students are sharing progress with you yet.</td></tr>}
                  </tbody>
                </table>
              </Card>

              <Card title={sel ? sel.name : 'Student detail'} className="lg:col-span-2"
                action={sel && <button disabled={busy === sel.student_id} onClick={() => downloadPdf(sel)} className="rounded-lg bg-teal-700 px-3 py-1 text-xs font-medium text-white transition hover:bg-teal-800 active:scale-95 disabled:opacity-60">{busy === sel.student_id ? 'Preparing…' : '⬇ PDF report'}</button>}>
                {!sel ? (
                  <p className="text-sm text-slate-500">Select a student to see their roadmap, Match outcome and contact history. Students who have not consented are never sent to this page.</p>
                ) : (
                  <div key={sel.student_id} className="animate-fade">
                    <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-slate-500">
                      <MatchBadge outcome={sel.match} />
                      <span>Last contact {timeAgo(sel.lastContact)}</span>
                    </div>
                    <p className="mb-3 text-sm text-slate-500">First choice {sel.first_choice_specialty} · second choice {sel.second_choice_specialty}</p>
                    <div className="mb-4 grid grid-cols-2 gap-2">
                      <button onClick={() => openChat(sel.student_id)} className="rounded-lg border border-teal-700 px-3 py-1.5 text-sm font-medium text-teal-800 transition hover:bg-teal-50 active:scale-95">Message</button>
                      <button onClick={() => openChat(sel.student_id, `Hi ${sel.name.split(' ')[0]}, let's meet to review your progress${sel.next ? ` before "${sel.next.title}" on ${fmtDate(sel.next.due_date)}` : ''}.`, true)}
                        className="rounded-lg bg-violet-700 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-violet-800 active:scale-95">Request meeting</button>
                    </div>
                    <ul className="max-h-[24rem] space-y-1.5 overflow-y-auto pr-1">
                      {steps.map(s => {
                        const p = progress.find(x => x.student_id === sel.student_id && x.step_id === s.step_id);
                        const overdue = p?.status === 'pending' && s.due_date < today;
                        return (
                          <li key={s.step_id} className="flex items-start justify-between gap-2 text-sm">
                            <span className="text-slate-700">
                              <span className="mr-1 text-xs text-slate-400">{s.step_id}</span>{s.title}
                              {overdue && <span className="ml-1 text-xs text-amber-700">overdue</span>}
                              {p?.note && <span className="block text-xs italic text-slate-500">“{p.note}”</span>}
                            </span>
                            <StatusPill status={p?.status ?? 'pending'} />
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}

        {tab === 'deadlines' && (
          <Card title="Approaching and overdue deadlines" flush>
            <p className="px-5 pb-3 text-sm text-slate-500">Pending steps due in the next three weeks, and overdue steps, for students who share progress. Use <em>Message</em> or <em>Meet</em> to reach out before a deadline passes.</p>
            <ul className="stagger divide-y divide-slate-100">
              {deadlines.slice(0, 60).map(({ student, step, days }) => (
                <li key={student.student_id + step.step_id} className="flex flex-wrap items-center gap-3 px-5 py-3 transition hover:bg-slate-50">
                  <div className={`grid h-12 w-14 shrink-0 place-items-center rounded-lg text-center text-xs ${days < 0 ? 'bg-rose-100 text-rose-800' : days <= 7 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                    <span className="text-base font-semibold leading-none">{Math.abs(days)}</span>{days < 0 ? 'days late' : 'days left'}
                  </div>
                  <div className="min-w-48 flex-1">
                    <p className="text-sm font-medium text-slate-900">{student.name}</p>
                    <p className="text-xs text-slate-500">{step.title} · due {fmtDate(step.due_date)}</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => openChat(student.student_id, `Hi ${student.name.split(' ')[0]}, a reminder that "${step.title}" ${days < 0 ? 'was due' : 'is due'} on ${fmtDate(step.due_date)}. How can I help you finish it?`)}
                      className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-white active:scale-95">Message</button>
                    <button onClick={() => openChat(student.student_id, `Hi ${student.name.split(' ')[0]}, let's meet to plan "${step.title}" (due ${fmtDate(step.due_date)}).`, true)}
                      className="rounded-lg bg-violet-700 px-3 py-1 text-xs font-medium text-white transition hover:bg-violet-800 active:scale-95">Meet</button>
                  </div>
                </li>
              ))}
              {!deadlines.length && <li className="px-5 py-6 text-center text-sm text-slate-500">No deadlines in the next three weeks.</li>}
            </ul>
          </Card>
        )}

        {tab === 'messages' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card title="Assigned students" flush>
              <ul className="max-h-[32rem] divide-y divide-slate-100 overflow-y-auto">
                {[...contacts].sort((a, b) => (unreadBy[b.student_id]?.urgent ? 1 : 0) - (unreadBy[a.student_id]?.urgent ? 1 : 0)
                  || (lastContact[b.student_id] ?? '').localeCompare(lastContact[a.student_id] ?? '')).map(c => (
                  <li key={c.student_id}>
                    <button onClick={() => { setChatWith(c.student_id); setDraft(null); }}
                      className={`flex w-full items-center gap-3 px-5 py-3 text-left transition hover:bg-slate-50 ${chatWith === c.student_id ? 'bg-teal-50' : ''}`}>
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
                        {c.name.split(' ').map(x => x[0]).join('').slice(0, 2)}
                      </span>
                      <span className="flex-1">
                        <span className="block text-sm font-medium text-slate-900">{c.name}</span>
                        <span className="block text-xs text-slate-500">{c.shares_progress ? 'Shares progress' : 'Not sharing progress'} · {lastContact[c.student_id] ? timeAgo(lastContact[c.student_id]) : 'no contact yet'}</span>
                      </span>
                      {unreadBy[c.student_id] && <Pill tone={unreadBy[c.student_id].urgent ? 'rose' : 'teal'}>{unreadBy[c.student_id].urgent ? 'urgent' : unreadBy[c.student_id].n}</Pill>}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            <Card title={chatContact ? `Conversation with ${chatContact.name}` : 'Conversation'} className="lg:col-span-2">
              {chatContact ? (
                <MessageThread studentId={chatContact.student_id} mentorId={mine.mentor_id} viewer="mentor" otherName={chatContact.name.split(' ')[0]}
                  draft={draft} onChange={loadMessages} />
              ) : <p className="text-sm text-slate-500">Choose a student to read and send messages or request a meeting. Upcoming meetings: {meetingsUpcoming}. Last update {fmtDateTime(new Date())}.</p>}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
