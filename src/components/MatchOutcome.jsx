import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { fmtDateTime, MATCH_LABEL, todayISO } from '../lib/format.js';
import { Card, Pill, img } from './Layout.jsx';

const SPECIALTIES = ['Internal Medicine', 'Family Medicine', 'Pediatrics', 'Emergency Medicine', 'Psychiatry',
  'General Surgery', 'Obstetrics and Gynecology', 'Neurology', 'Anesthesiology', 'Pathology', 'Other'];

const OPTIONS = [
  { id: 'matched', label: 'I matched', hint: 'Congratulations! Tell us where.', tone: 'teal' },
  { id: 'partially_matched', label: 'Partially matched', hint: 'Matched to a preliminary year only.', tone: 'amber' },
  { id: 'unmatched', label: 'I did not match', hint: 'SOAP guidance appears below.', tone: 'rose' },
];

// The SOAP steps follow the NRMP Match Week schedule (nrmp.org, 2027 Main Residency Match).
const SOAP_STEPS = [
  ['Monday, 10 a.m. ET', 'Match status is released and SOAP begins. Check your status and SOAP eligibility in the NRMP R3 system. The NRMP decides eligibility.'],
  ['Monday to Wednesday', 'Review the List of Unfilled Programs and apply only to positions you are eligible for, through the application service each program uses (for most programs, ERAS).'],
  ['Thursday, 4 offer rounds', 'Offers arrive at 9 a.m., 12 p.m., 3 p.m. and 6 p.m. ET. You have two hours to accept or reject each offer in R3. Offers you reject or let expire are not offered again.'],
  ['Thursday, 9 p.m. ET', 'SOAP ends. If you are still unmatched, plan next steps with your mentor: research year, reapplication or an alternative pathway.'],
];

// FR-05 extension: the student reports their Match outcome during Match Week.
// Mentors (with consent) and administrators can read it.
export default function MatchOutcome({ student, mentorName, onContactMentor, onSaved }) {
  const [outcome, setOutcome] = useState(undefined);
  const [form, setForm] = useState({ status: '', specialty: '', program: '', soap_participating: false, note: '' });
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    supabase.from('match_outcomes').select('*').eq('student_id', student.student_id).maybeSingle()
      .then(({ data }) => {
        setOutcome(data ?? null);
        if (data) setForm({ status: data.status, specialty: data.specialty ?? '', program: data.program ?? '', soap_participating: data.soap_participating, note: data.note ?? '' });
      });
  }, [student.student_id]);

  async function save(e) {
    e.preventDefault();
    if (!form.status) return;
    setSaving(true); setSaved('');
    const row = {
      status: form.status,
      specialty: form.status === 'unmatched' ? null : form.specialty || null,
      program: form.status === 'unmatched' ? null : form.program.trim() || null,
      soap_participating: form.status === 'matched' ? false : form.soap_participating,
      note: form.note.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const q = outcome
      ? supabase.from('match_outcomes').update(row).eq('student_id', student.student_id)
      : supabase.from('match_outcomes').insert({ ...row, student_id: student.student_id });
    const { error } = await q;
    if (!error) {
      // Reporting the outcome completes the roadmap step "Report Match outcome".
      await supabase.from('progress').update({ status: 'completed', completed_on: todayISO() })
        .eq('student_id', student.student_id).eq('step_id', 'P8-31');
      setOutcome({ ...row, student_id: student.student_id });
      setSaved('Saved. Your mentor and the program office can now see your outcome.');
      onSaved?.();
    } else setSaved('Could not save. Please try again.');
    setSaving(false);
  }

  const needsSoap = form.status === 'partially_matched' || form.status === 'unmatched';

  return (
    <div className="space-y-6">
      <section className="animate-fade relative overflow-hidden rounded-2xl bg-slate-900 text-white">
        <img src={img('match')} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" style={{ objectPosition: 'center 42%' }} />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/70 to-transparent" />
        <div className="relative max-w-xl p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-200">Phase 8 · Ranking and Match Week</p>
          <h2 className="mt-1 text-2xl font-semibold">Report your Match outcome</h2>
          <p className="mt-1 text-sm text-slate-200">Match Week 2027 begins Monday, March 15. Let your mentor and program office know your result as soon as you have it, so support can start right away.</p>
          {outcome && (
            <p className="mt-3 text-sm">Current status: <span className="font-semibold">{MATCH_LABEL[outcome.status]}</span>
              {outcome.updated_at && <span className="text-slate-300"> · updated {fmtDateTime(outcome.updated_at)}</span>}</p>
          )}
        </div>
      </section>

      <form onSubmit={save} className="grid gap-6 lg:grid-cols-5">
        <Card title="Your result" className="lg:col-span-3">
          <fieldset className="grid gap-3 sm:grid-cols-3">
            <legend className="sr-only">Match result</legend>
            {OPTIONS.map(o => (
              <label key={o.id} className={`cursor-pointer rounded-xl border-2 p-3 transition hover:-translate-y-0.5
                ${form.status === o.id ? (o.tone === 'teal' ? 'border-teal-600 bg-teal-50' : o.tone === 'amber' ? 'border-amber-500 bg-amber-50' : 'border-rose-500 bg-rose-50') : 'border-slate-200 hover:border-slate-300'}`}>
                <input type="radio" name="status" value={o.id} checked={form.status === o.id}
                  onChange={() => setForm(f => ({ ...f, status: o.id }))} className="sr-only" />
                <span className="block font-medium text-slate-900">{o.label}</span>
                <span className="text-xs text-slate-500">{o.hint}</span>
              </label>
            ))}
          </fieldset>

          <div className={`collapsible ${form.status && form.status !== 'unmatched' ? 'open' : ''}`}>
            <div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Specialty</span>
                  <select value={form.specialty} onChange={e => setForm(f => ({ ...f, specialty: e.target.value }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2">
                    <option value="">Select…</option>
                    {SPECIALTIES.map(s => <option key={s}>{s}</option>)}
                  </select>
                </label>
                <label className="block text-sm">
                  <span className="font-medium text-slate-700">Program</span>
                  <input value={form.program} onChange={e => setForm(f => ({ ...f, program: e.target.value }))} placeholder="Program name and city"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              </div>
            </div>
          </div>

          <div className={`collapsible ${needsSoap ? 'open' : ''}`}>
            <div>
              <label className="mt-4 flex cursor-pointer items-center gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                <input type="checkbox" checked={form.soap_participating} onChange={e => setForm(f => ({ ...f, soap_participating: e.target.checked }))} className="h-4 w-4 accent-amber-600" />
                I am taking part in SOAP this week
              </label>
            </div>
          </div>

          <label className="mt-4 block text-sm">
            <span className="font-medium text-slate-700">Anything your mentor should know? (optional)</span>
            <textarea value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} rows={2}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button disabled={!form.status || saving} className="rounded-lg bg-teal-700 px-5 py-2 font-medium text-white transition hover:bg-teal-800 active:scale-95 disabled:opacity-50">
              {saving ? 'Saving…' : outcome ? 'Update my outcome' : 'Report my outcome'}
            </button>
            {saved && <span className="animate-fade text-sm text-slate-600">{saved}</span>}
          </div>
        </Card>

        <Card title={needsSoap ? 'SOAP: what happens this week' : 'Who sees this'} className="lg:col-span-2">
          {needsSoap ? (
            <div className="animate-fade">
              <p className="text-sm text-slate-600">The Supplemental Offer and Acceptance Program (SOAP) offers positions left unfilled after the Match to eligible applicants during Match Week. There is no separate SOAP registration.</p>
              <ol className="mt-4 space-y-4 border-l-2 border-amber-300 pl-4">
                {SOAP_STEPS.map(([when, what]) => (
                  <li key={when} className="relative">
                    <span className="absolute -left-[1.4rem] top-1 h-3 w-3 rounded-full bg-amber-500 ring-4 ring-amber-100" />
                    <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">{when}</p>
                    <p className="text-sm text-slate-700">{what}</p>
                  </li>
                ))}
              </ol>
              <button type="button" onClick={() => onContactMentor?.(`I did not fully match and I am preparing for SOAP. Could we meet today to plan my applications?`)}
                className="mt-4 w-full rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-rose-700 active:scale-95">
                Ask {mentorName ?? 'my mentor'} for urgent help
              </button>
              <a href="https://www.nrmp.org/match-process/soap/" target="_blank" rel="noreferrer" className="mt-2 block text-center text-xs text-teal-700 underline">Official SOAP information (NRMP)</a>
            </div>
          ) : (
            <ul className="space-y-2 text-sm text-slate-600">
              <li className="flex gap-2"><Pill tone="violet">Mentor</Pill> sees your outcome while you share progress.</li>
              <li className="flex gap-2"><Pill tone="amber">Admin</Pill> sees it to plan cohort support.</li>
              <li className="flex gap-2"><Pill tone="teal">You</Pill> can update it at any time during Match Week.</li>
            </ul>
          )}
        </Card>
      </form>
    </div>
  );
}

// Compact read-only badge used in mentor and admin views.
export function MatchBadge({ outcome }) {
  if (!outcome) return <Pill>Not reported</Pill>;
  const tone = { matched: 'teal', partially_matched: 'amber', unmatched: 'rose' }[outcome.status ?? outcome];
  return (
    <Pill tone={tone}>{MATCH_LABEL[outcome.status ?? outcome]}{outcome.soap_participating ? ' · SOAP' : ''}</Pill>
  );
}
