import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { fmtDate, todayISO, daysBetween } from '../lib/format.js';
import { Card, Hero, Stat, StatusPill, ProgressBar, Tabs, Skeleton, Toast, img } from './Layout.jsx';
import MessageThread from './MessageThread.jsx';
import MatchOutcome from './MatchOutcome.jsx';
import SupportCard from './SupportCard.jsx';
import { avatarUrl, uploadAvatar, removeAvatar } from '../lib/avatar.js';

// M2 Student portal: roadmap with autosaved progress (FR-02, FR-03), consent (FR-04),
// Match outcome with SOAP guidance, and messages with the assigned mentor.
export default function StudentPortal({ profile, onProfileChange }) {
  const [me, setMe] = useState(null);
  const [steps, setSteps] = useState([]);
  const [progress, setProgress] = useState({});
  const [consent, setConsent] = useState(false);
  const [mentor, setMentor] = useState(null);
  const [unread, setUnread] = useState(0);
  const [tab, setTab] = useState('overview');
  const [page, setPage] = useState('main'); // 'main' or 'match' (Match Week page, opened from the roadmap)
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef(null);
  const [openPhase, setOpenPhase] = useState(null);
  const [draft, setDraft] = useState(null);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  const flash = (m) => { setToast(m); setTimeout(() => setToast(''), 2200); };

  const loadProgress = useCallback(async (sid) => {
    const { data } = await supabase.from('progress').select('step_id, status, completed_on, note').eq('student_id', sid);
    setProgress(Object.fromEntries((data ?? []).map(r => [r.step_id, r])));
  }, []);

  const loadUnread = useCallback(async () => {
    const { count } = await supabase.from('messages').select('id', { count: 'exact', head: true })
      .eq('sender_role', 'mentor').is('read_at', null);
    setUnread(count ?? 0);
  }, []);

  useEffect(() => {
    (async () => {
      const { data: student, error: e1 } = await supabase.from('students').select('*').single();
      if (e1) { setError('No student record is linked to this account.'); return; }
      const [{ data: s }, { data: c }, { data: a }] = await Promise.all([
        supabase.from('roadmap_steps').select('*').order('step_id'),
        supabase.from('consents').select('share_with_mentor').eq('student_id', student.student_id).single(),
        supabase.from('assignments').select('run_id, mentor_id, mentors(mentor_id, name, specialty)')
          .eq('student_id', student.student_id).order('run_id', { ascending: false }).limit(1),
      ]);
      await loadProgress(student.student_id);
      setMe(student);
      setSteps(s ?? []);
      setConsent(c?.share_with_mentor ?? false);
      setMentor(a?.[0]?.mentors ?? null);
      loadUnread();
    })();
  }, [loadProgress, loadUnread]);

  const phases = useMemo(() => {
    const map = new Map();
    for (const s of steps) {
      if (!map.has(s.phase)) map.set(s.phase, { phase: s.phase, name: s.phase_name, steps: [] });
      map.get(s.phase).steps.push(s);
    }
    return [...map.values()];
  }, [steps]);

  useEffect(() => {
    if (openPhase === null && phases.length) {
      const first = phases.find(ph => ph.steps.some(s => progress[s.step_id]?.status !== 'completed'));
      setOpenPhase(first?.phase ?? 1);
    }
  }, [phases, progress, openPhase]);

  const counts = useMemo(() => {
    const c = { completed: 0, missed: 0, pending: 0 };
    Object.values(progress).forEach(r => { c[r.status] += 1; });
    return c;
  }, [progress]);

  const today = todayISO();
  const upcoming = steps.filter(s => progress[s.step_id]?.status === 'pending' && s.due_date >= today).slice(0, 3);
  const overdue = steps.filter(s => progress[s.step_id]?.status === 'pending' && s.due_date < today);

  async function save(stepId, patch) {
    const before = progress[stepId];
    setProgress(p => ({ ...p, [stepId]: { ...p[stepId], ...patch } }));
    const { error: e } = await supabase.from('progress').update(patch).eq('student_id', me.student_id).eq('step_id', stepId);
    if (e) { setProgress(p => ({ ...p, [stepId]: before })); flash('Could not save. Try again.'); return; }
    flash(patch.status === 'completed' ? 'Step completed. Nice work!' : 'Saved');
  }

  function toggle(step) {
    const done = progress[step.step_id]?.status === 'completed';
    if (done) save(step.step_id, { status: step.due_date < today ? 'missed' : 'pending', completed_on: null });
    else save(step.step_id, { status: 'completed', completed_on: today });
  }

  async function toggleConsent() {
    const next = !consent;
    setConsent(next);
    const { error: e } = await supabase.from('consents')
      .update({ share_with_mentor: next, updated_at: new Date().toISOString() }).eq('student_id', me.student_id);
    if (e) setConsent(!next); else flash(next ? 'Your mentor can now see your progress' : 'Progress sharing turned off');
  }

  function contactMentor(body, urgent = false) {
    setDraft({ body, urgent, t: Date.now() });
    setPage('main');
    setTab('messages');
  }

  async function changePhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    try {
      const path = await uploadAvatar(profile.id, file, profile.avatar_path);
      onProfileChange?.({ avatar_path: path });
      flash('Profile photo updated');
    } catch (err) { flash(err.message || 'Could not upload the photo'); }
    setPhotoBusy(false);
  }

  async function clearPhoto() {
    setPhotoBusy(true);
    await removeAvatar(profile.id, profile.avatar_path);
    onProfileChange?.({ avatar_path: null });
    setPhotoBusy(false);
    flash('Profile photo removed');
  }

  if (error) return <Card><p className="text-slate-600">{error}</p></Card>;
  if (!me) return <Skeleton rows={4} />;

  const pct = steps.length ? (counts.completed / steps.length) * 100 : 0;
  const first = me.name.split(' ')[0];

  return (
    <div>
      <Hero image="student-default" src={avatarUrl(profile?.avatar_path)} position={profile?.avatar_path ? 'center 25%' : 'center 20%'}
        eyebrow="Your Match journey" title={`Welcome back, ${first}`}
        photoAction={
          <div className="flex gap-1.5">
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={changePhoto} className="hidden" />
            <button onClick={() => fileRef.current?.click()} disabled={photoBusy}
              className="rounded-full bg-white/85 px-3 py-1 text-xs font-medium text-slate-800 shadow backdrop-blur transition hover:bg-white active:scale-95 disabled:opacity-60">
              {photoBusy ? 'Saving…' : profile?.avatar_path ? 'Change photo' : 'Add your photo'}
            </button>
            {profile?.avatar_path && !photoBusy && (
              <button onClick={clearPhoto} className="rounded-full bg-white/70 px-2.5 py-1 text-xs text-slate-700 shadow backdrop-blur transition hover:bg-white" aria-label="Remove photo">Remove</button>
            )}
          </div>
        }
        subtitle={`${me.applicant_type} · first choice ${me.first_choice_specialty}, second choice ${me.second_choice_specialty}`}>
        <div className="w-full md:w-72">
          <div className="mb-1 flex justify-between text-sm"><span>Roadmap progress</span><span className="font-semibold">{Math.round(pct)}%</span></div>
          <ProgressBar value={pct} light />
          <p className="mt-2 text-xs text-teal-100">{counts.completed} of {steps.length} steps done · {counts.missed} missed</p>
        </div>
      </Hero>

      {page === 'match' ? (
        <div className="animate-in">
          <button onClick={() => { setPage('main'); setTab('roadmap'); }} className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-teal-700 transition hover:-translate-x-0.5">← Back to roadmap</button>
          <MatchOutcome student={me} mentorName={mentor?.name}
            onContactMentor={(body) => contactMentor(body, true)} onSaved={() => loadProgress(me.student_id)} />
        </div>
      ) : (<>
      <Tabs active={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'roadmap', label: 'Roadmap' },
        { id: 'messages', label: 'Messages', badge: unread },
      ]} />

      <div key={tab} className="animate-in">
        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="stagger grid gap-4 sm:grid-cols-4">
              <Stat label="Steps completed" value={`${counts.completed} / ${steps.length}`} hint={`${Math.round(pct)}% of the roadmap`} tone="teal" />
              <Stat label="Missed deadlines" value={counts.missed} hint="Talk these through with your mentor" tone={counts.missed ? 'rose' : 'slate'} />
              <Stat label="Overdue now" value={overdue.length} hint="Pending steps past their date" tone={overdue.length ? 'amber' : 'slate'} />
              <Stat label="Visa sponsorship" value={me.needs_visa_sponsorship ? 'Needed' : 'Not needed'} hint="Guides program choices" />
            </div>
            <div className="grid gap-6 lg:grid-cols-3">
              <Card title="Coming up" className="lg:col-span-2" action={<button onClick={() => setTab('roadmap')} className="text-sm text-teal-700 hover:underline">Open roadmap →</button>}>
                <ul className="stagger space-y-2">
                  {upcoming.map(s => {
                    const days = daysBetween(today, s.due_date);
                    return (
                      <li key={s.step_id} className="flex items-center gap-3 rounded-lg border border-slate-100 p-3 transition hover:border-teal-200 hover:bg-teal-50/40">
                        <div className={`grid h-12 w-12 shrink-0 place-items-center rounded-lg text-center ${days <= 14 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'}`}>
                          <span className="text-lg font-semibold leading-none">{days}</span><span className="text-[10px]">days</span>
                        </div>
                        <div className="flex-1">
                          <p className="text-sm font-medium text-slate-900">{s.title}</p>
                          <p className="text-xs text-slate-500">Phase {s.phase} · due {fmtDate(s.due_date)}</p>
                        </div>
                        <button onClick={() => toggle(s)} className="rounded-lg border border-slate-300 px-3 py-1 text-xs text-slate-700 transition hover:bg-white active:scale-95">Mark done</button>
                      </li>
                    );
                  })}
                  {!upcoming.length && <li className="text-sm text-slate-500">No upcoming deadlines. Well done!</li>}
                </ul>
                {overdue.length > 0 && (
                  <div className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    {overdue.length} step{overdue.length > 1 ? 's are' : ' is'} past due.{' '}
                    <button onClick={() => contactMentor(`I am behind on ${overdue.length} roadmap steps (for example "${overdue[0].title}"). Could we meet to make a catch-up plan?`)} className="font-medium underline">Ask your mentor for a catch-up plan</button>
                  </div>
                )}
              </Card>
              <Card flush className="lg:col-span-1">
                <div className="relative h-32">
                  <img src={img('mentor-card')} alt="" className="h-full w-full object-cover" style={{ objectPosition: 'center 30%' }} />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-900/80 to-transparent" />
                  <div className="absolute bottom-3 left-4 text-white">
                    <p className="text-xs uppercase tracking-wide text-teal-200">Your residency mentor</p>
                    <p className="font-semibold">{mentor?.name ?? 'Not assigned yet'}</p>
                  </div>
                </div>
                <div className="space-y-3 p-5">
                  {mentor && <p className="text-sm text-slate-500">{mentor.specialty}</p>}
                  <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-slate-50 p-3 transition hover:bg-slate-100">
                    <input type="checkbox" checked={consent} onChange={toggleConsent} className="mt-1 h-4 w-4 accent-teal-700" />
                    <span className="text-sm text-slate-700"><span className="font-medium">Share my progress with my mentor.</span><br />
                      When off, your mentor can still message you but cannot see your roadmap.</span>
                  </label>
                  {mentor && (
                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => contactMentor('')} className="rounded-lg border border-teal-700 px-3 py-2 text-sm font-medium text-teal-800 transition hover:bg-teal-50 active:scale-95">Message</button>
                      <button onClick={() => contactMentor('I need personalized guidance soon about: ', true)} className="rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-rose-700 active:scale-95">Urgent help</button>
                    </div>
                  )}
                </div>
              </Card>
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-3">
            <Card title="Phases at a glance" className="lg:col-span-2">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-9">
                {phases.map(ph => {
                  const done = ph.steps.filter(s => progress[s.step_id]?.status === 'completed').length;
                  const missed = ph.steps.some(s => progress[s.step_id]?.status === 'missed');
                  return (
                    <button key={ph.phase} onClick={() => { setOpenPhase(ph.phase); setTab('roadmap'); }} title={ph.name}
                      className={`rounded-lg p-2 text-center text-xs transition hover:-translate-y-0.5 hover:shadow ${done === ph.steps.length ? 'bg-teal-600 text-white' : missed ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}`}>
                      <span className="block text-sm font-semibold">P{ph.phase}</span>{done}/{ph.steps.length}
                    </button>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-slate-500">Green means finished, red means a deadline was missed. Select a phase to open it.</p>
            </Card>
              <SupportCard />
            </div>
          </div>
        )}

        {tab === 'roadmap' && (
          <div className="space-y-3">
            <div className="relative mb-2 h-28 overflow-hidden rounded-xl">
              <img src={img('roadmap')} alt="" className="h-full w-full object-cover" style={{ objectPosition: 'center 40%' }} />
              <div className="absolute inset-0 bg-gradient-to-r from-teal-950/85 to-teal-900/20" />
              <div className="absolute inset-0 flex items-center px-6 text-white">
                <div><p className="text-lg font-semibold">Match roadmap</p><p className="text-sm text-teal-100">Nine phases, {steps.length} steps. Changes save automatically.</p></div>
              </div>
            </div>
            {phases.map(ph => {
              const done = ph.steps.filter(s => progress[s.step_id]?.status === 'completed').length;
              const open = openPhase === ph.phase;
              return (
                <section key={ph.phase} className={`overflow-hidden rounded-xl border bg-white shadow-sm transition ${open ? 'border-teal-300 shadow-md' : 'border-slate-200'}`}>
                  <button onClick={() => setOpenPhase(open ? null : ph.phase)} aria-expanded={open}
                    className="flex w-full items-center gap-4 px-5 py-3 text-left transition hover:bg-slate-50">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${done === ph.steps.length ? 'bg-teal-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{ph.phase}</span>
                    <span className="flex-1">
                      <span className="block font-medium text-slate-900">{ph.name}</span>
                      <span className="mt-1 block w-40"><ProgressBar value={(done / ph.steps.length) * 100} label={`Phase ${ph.phase} progress`} /></span>
                    </span>
                    <span className="text-sm text-slate-500">{done} of {ph.steps.length}</span>
                    <span className={`text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}>▾</span>
                  </button>
                  <div className={`collapsible ${open ? 'open' : ''}`}>
                    <div>
                      <ul className="divide-y divide-slate-100 border-t border-slate-100">
                        {ph.steps.map(s => <StepRow key={s.step_id} step={s} row={progress[s.step_id]} onToggle={() => toggle(s)} onNote={note => save(s.step_id, { note })} />)}
                      </ul>
                      {ph.phase === 8 && (
                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-teal-50 px-5 py-3 text-sm">
                          <span className="text-teal-900">Match Week arrives in this phase: report your result and, if needed, get SOAP guidance.</span>
                          <button onClick={() => { setPage('match'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="rounded-lg bg-teal-700 px-3 py-1.5 font-medium text-white transition hover:bg-teal-800 active:scale-95">Open Match Week page →</button>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {tab === 'messages' && (
          <div className="grid gap-6 lg:grid-cols-3">
            <Card title={mentor ? `Conversation with ${mentor.name}` : 'Messages'} className="lg:col-span-2">
              {mentor ? (
                <MessageThread studentId={me.student_id} mentorId={mentor.mentor_id} viewer="student" otherName={mentor.name}
                  draft={draft} onChange={loadUnread} />
              ) : <p className="text-sm text-slate-500">You will be able to message your mentor once one is assigned.</p>}
            </Card>
            <Card title="When to reach out">
              <ul className="space-y-3 text-sm text-slate-600">
                <li><span className="font-medium text-slate-800">Questions</span> about your plan, letters or program list: send a message.</li>
                <li><span className="font-medium text-slate-800">Urgent guidance</span> (a deadline in days, an interview change, Match Week): tick <em>Mark as urgent</em> so it stands out.</li>
                <li><span className="font-medium text-slate-800">Meeting requests</span> from your mentor appear in the conversation. Select <em>Confirm</em> to accept.</li>
              </ul>
            </Card>
          </div>
        )}

      </div>
      </>)}
      <Toast message={toast} />
    </div>
  );
}

function StepRow({ step, row, onToggle, onNote }) {
  const [showNote, setShowNote] = useState(false);
  const [note, setNote] = useState(row?.note ?? '');
  const status = row?.status ?? 'pending';
  const overdue = status === 'pending' && step.due_date < todayISO();
  return (
    <li className="px-5 py-3 transition hover:bg-slate-50/70">
      <div className="flex items-center gap-3">
        <input type="checkbox" checked={status === 'completed'} onChange={onToggle}
          aria-label={`Mark "${step.title}" complete`} className="h-4 w-4 cursor-pointer accent-teal-700" />
        <div className="flex-1">
          <p className={`text-sm transition-colors ${status === 'completed' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{step.title}</p>
          <p className="text-xs text-slate-500">
            Due {fmtDate(step.due_date)}
            {row?.completed_on && <> · completed {fmtDate(row.completed_on)}</>}
            {overdue && <span className="ml-1 font-medium text-amber-700">· overdue</span>}
          </p>
        </div>
        <StatusPill status={status} />
        <button onClick={() => setShowNote(v => !v)} className="text-xs text-teal-700 hover:underline">{row?.note ? 'Edit note' : 'Add note'}</button>
      </div>
      <div className={`collapsible ${showNote ? 'open' : ''}`}>
        <div>
          <textarea value={note} onChange={e => setNote(e.target.value)} onBlur={() => note !== (row?.note ?? '') && onNote(note)} rows={2}
            placeholder="Note for this step (saved automatically; your mentor sees it only while you share progress)"
            className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600" />
        </div>
      </div>
    </li>
  );
}
