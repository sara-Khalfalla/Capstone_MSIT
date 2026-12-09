import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { fmtDateTime } from '../lib/format.js';
import { Pill, img } from './Layout.jsx';

const MEETING_TONE = { requested: 'amber', confirmed: 'sky', held: 'teal', missed: 'rose' };

// One conversation between a student and their assigned mentor (FR-10).
// Used by both views; the database decides who may read or send.
export default function MessageThread({ studentId, mentorId, viewer, otherName, draft, onChange }) {
  const [messages, setMessages] = useState(null);
  const [body, setBody] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [meeting, setMeeting] = useState(false);
  const [meetingAt, setMeetingAt] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from('messages').select('*')
      .eq('student_id', studentId).eq('mentor_id', mentorId).order('created_at');
    setMessages(data ?? []);
    const unread = (data ?? []).filter(m => m.sender_role !== viewer && !m.read_at).map(m => m.id);
    if (unread.length) {
      await supabase.from('messages').update({ read_at: new Date().toISOString() }).in('id', unread);
      onChange?.();
    }
  }, [studentId, mentorId, viewer, onChange]);

  useEffect(() => { setMessages(null); load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }, [messages?.length]);
  useEffect(() => {
    if (draft) { setBody(draft.body ?? ''); setMeeting(Boolean(draft.meeting)); setUrgent(Boolean(draft.urgent)); }
  }, [draft]);

  async function send(e) {
    e.preventDefault();
    if (!body.trim() || (meeting && !meetingAt)) return;
    setSending(true); setError('');
    const row = { student_id: studentId, mentor_id: mentorId, sender_role: viewer, body: body.trim(), kind: 'message' };
    if (viewer === 'student' && urgent) row.kind = 'urgent';
    if (viewer === 'mentor' && meeting) Object.assign(row, { kind: 'meeting_request', meeting_at: new Date(meetingAt).toISOString(), meeting_status: 'requested' });
    const { error: err } = await supabase.from('messages').insert(row);
    if (err) setError('Could not send. Please try again.');
    else { setBody(''); setUrgent(false); setMeeting(false); setMeetingAt(''); await load(); onChange?.(); }
    setSending(false);
  }

  async function setMeetingStatus(id, status) {
    await supabase.from('messages').update({ meeting_status: status }).eq('id', id);
    await load(); onChange?.();
  }

  return (
    <div className="flex h-full min-h-[26rem] flex-col">
      <div className="flex-1 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4" style={{ maxHeight: '28rem' }}>
        {messages === null && <div className="space-y-2">{[0, 1, 2].map(i => <div key={i} className="skeleton h-14" />)}</div>}
        {messages?.length === 0 && (
          <div className="animate-fade flex flex-col items-center gap-3 py-8 text-center text-sm text-slate-500">
            <img src={img('messages')} alt="" className="h-28 w-28 rounded-full object-cover object-top shadow" />
            <p>No messages with {otherName} yet.<br />Start the conversation below.</p>
          </div>
        )}
        {messages?.map(m => {
          const mine = m.sender_role === viewer;
          return (
            <div key={m.id} className={`animate-in flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm shadow-sm ${mine ? 'rounded-br-sm bg-teal-700 text-white' : 'rounded-bl-sm bg-white text-slate-800 ring-1 ring-slate-200'}
                ${m.kind === 'urgent' ? 'ring-2 ring-rose-400' : ''}`}>
                {m.kind === 'urgent' && <p className={`mb-1 text-xs font-semibold ${mine ? 'text-rose-100' : 'text-rose-700'}`}>Urgent guidance requested</p>}
                {m.kind === 'meeting_request' && (
                  <div className={`mb-2 rounded-lg p-2 ${mine ? 'bg-white/15' : 'bg-violet-50'}`}>
                    <p className={`text-xs font-semibold ${mine ? 'text-white' : 'text-violet-800'}`}>Meeting request · {fmtDateTime(m.meeting_at)}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Pill tone={MEETING_TONE[m.meeting_status]}>{m.meeting_status[0].toUpperCase() + m.meeting_status.slice(1)}</Pill>
                      {viewer === 'student' && m.meeting_status === 'requested' && (
                        <button onClick={() => setMeetingStatus(m.id, 'confirmed')} className="rounded-full bg-violet-700 px-3 py-0.5 text-xs font-medium text-white transition hover:bg-violet-800">Confirm</button>
                      )}
                      {viewer === 'mentor' && ['requested', 'confirmed'].includes(m.meeting_status) && (
                        <>
                          <button onClick={() => setMeetingStatus(m.id, 'held')} className="rounded-full bg-white px-3 py-0.5 text-xs font-medium text-teal-800 transition hover:bg-teal-50">Mark held</button>
                          <button onClick={() => setMeetingStatus(m.id, 'missed')} className="rounded-full bg-white/80 px-3 py-0.5 text-xs font-medium text-rose-700 transition hover:bg-rose-50">Mark missed</button>
                        </>
                      )}
                    </div>
                  </div>
                )}
                <p className="whitespace-pre-wrap">{m.body}</p>
                <p className={`mt-1 text-[11px] ${mine ? 'text-teal-100' : 'text-slate-400'}`}>
                  {fmtDateTime(m.created_at)}{mine && m.read_at ? ' · seen' : ''}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} className="mt-3 space-y-2">
        <textarea value={body} onChange={e => setBody(e.target.value)} rows={3} maxLength={2000}
          placeholder={viewer === 'student' ? `Write to ${otherName}…` : `Write to ${otherName}…`}
          className="w-full resize-none rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {viewer === 'student' ? (
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={urgent} onChange={e => setUrgent(e.target.checked)} className="h-4 w-4 accent-rose-600" />
              Mark as urgent: I need personalized guidance soon
            </label>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" checked={meeting} onChange={e => setMeeting(e.target.checked)} className="h-4 w-4 accent-violet-700" />
                Request a meeting
              </label>
              {meeting && (
                <input type="datetime-local" required value={meetingAt} onChange={e => setMeetingAt(e.target.value)}
                  className="animate-pop rounded-lg border border-slate-300 px-2 py-1 text-sm" />
              )}
            </div>
          )}
          <button disabled={sending || !body.trim()} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800 active:scale-95 disabled:opacity-50">
            {sending ? 'Sending…' : meeting ? 'Send meeting request' : 'Send'}
          </button>
        </div>
        {error && <p className="text-sm text-rose-700">{error}</p>}
      </form>
    </div>
  );
}
