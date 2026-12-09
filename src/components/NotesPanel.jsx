import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { fmtDate, fmtDateTime } from '../lib/format.js';
import { Pill } from './Layout.jsx';

const KINDS = {
  note: { label: 'Note', tone: 'slate' },
  concern: { label: 'Concern', tone: 'rose' },
  follow_up: { label: 'Follow-up', tone: 'amber' },
};

// Private mentor/admin notes about a student, separate from messages (students never see them),
// plus the notes the student wrote on their own roadmap steps.
export default function NotesPanel({ studentId, userId, studentNotes = [], onChange }) {
  const [notes, setNotes] = useState(null);
  const [authors, setAuthors] = useState({});
  const [body, setBody] = useState('');
  const [kind, setKind] = useState('note');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('mentor_notes').select('*').eq('student_id', studentId).order('created_at', { ascending: false });
    setNotes(data ?? []);
    onChange?.(data ?? []);
  }, [studentId, onChange]);

  useEffect(() => { setNotes(null); load(); }, [load]);

  useEffect(() => {
    // Author names for display: mentors are readable by every signed-in user.
    supabase.from('mentors').select('profile_id, name').not('profile_id', 'is', null)
      .then(({ data }) => setAuthors(Object.fromEntries((data ?? []).map(m => [m.profile_id, m.name]))));
  }, []);

  async function add(e) {
    e.preventDefault();
    if (!body.trim()) return;
    setSaving(true); setError('');
    const { error: err } = await supabase.from('mentor_notes').insert({ student_id: studentId, kind, body: body.trim() });
    if (err) setError('Could not save the note.');
    else { setBody(''); setKind('note'); await load(); }
    setSaving(false);
  }

  async function resolve(id) {
    await supabase.from('mentor_notes').update({ resolved: true }).eq('id', id);
    load();
  }

  const authorName = (n) => n.created_by === userId ? 'You' : authors[n.created_by] ?? (n.author_role === 'admin' ? 'Program office' : 'Mentor');

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="space-y-2">
        <textarea value={body} onChange={e => setBody(e.target.value)} rows={3} maxLength={2000}
          placeholder="Add a private note, flag a concern, or mark a follow-up…"
          className="w-full resize-y rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20" />
        <div className="flex items-center gap-2">
          <select value={kind} onChange={e => setKind(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm">
            {Object.entries(KINDS).map(([id, k]) => <option key={id} value={id}>{k.label}</option>)}
          </select>
          <button disabled={saving || !body.trim()} className="rounded-full bg-teal-600 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-teal-700 active:scale-95 disabled:opacity-50">
            {saving ? 'Saving…' : 'Add'}
          </button>
          <span className="ml-auto text-xs text-slate-400">Visible to mentors and admins only</span>
        </div>
        {error && <p className="text-sm text-rose-700">{error}</p>}
      </form>

      <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
        {notes === null && [0, 1].map(i => <li key={i} className="skeleton h-14" />)}
        {notes?.length === 0 && <li className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">No notes yet.</li>}
        {notes?.map(n => (
          <li key={n.id} className={`animate-in rounded-lg p-3 ${n.resolved ? 'bg-slate-50 opacity-70' : 'bg-slate-50'}`}>
            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <Pill tone={KINDS[n.kind].tone}>{KINDS[n.kind].label}</Pill>
              <span>{authorName(n)} · {fmtDateTime(n.created_at)}</span>
              {n.kind === 'follow_up' && (n.resolved
                ? <Pill tone="teal">Done</Pill>
                : n.created_by === userId && <button onClick={() => resolve(n.id)} className="ml-auto rounded-full border border-slate-300 px-2 py-0.5 text-xs text-slate-700 transition hover:bg-white">Mark done</button>)}
            </div>
            <p className={`whitespace-pre-wrap text-sm ${n.resolved ? 'text-slate-500 line-through' : 'text-slate-800'}`}>{n.body}</p>
          </li>
        ))}
      </ul>

      {studentNotes.length > 0 && (
        <div className="border-t border-slate-100 pt-3">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Student's notes on roadmap steps</p>
          <ul className="space-y-2">
            {studentNotes.map(sn => (
              <li key={sn.step_id} className="rounded-lg bg-sky-50 p-3 text-sm">
                <p className="text-xs text-sky-800">{sn.title} · due {fmtDate(sn.due_date)}</p>
                <p className="italic text-slate-700">“{sn.note}”</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
