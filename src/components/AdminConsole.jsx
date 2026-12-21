import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { fmtDate, fmtDateTime, timeAgo, describeAction, daysBetween } from '../lib/format.js';
import { Card, Hero, Stat, Tabs, Skeleton, Pill } from './Layout.jsx';
import { MatchBadge } from './MatchOutcome.jsx';
import { GUIDANCE_ENABLED } from '../lib/config.js';
import { TIERS, latestScores, byNeed, explain, tierCounts, groupSummary } from '../lib/guidance.js';

const count = (q) => q.then(({ count: n }) => n ?? 0);

// Engagement status for one mentor-student pair, from contact counts and dates only.
function engagement(r) {
  if (r.urgent_open > 0) return { label: 'Urgent request open', tone: 'rose', rank: 0 };
  if (!r.messages_total) return { label: 'No contact yet', tone: 'rose', rank: 1 };
  const quiet = daysBetween(r.last_contact, new Date());
  if (quiet > 30) return { label: `Inactive ${quiet} days`, tone: 'amber', rank: 2 };
  if (r.meetings_missed > 0 && r.meetings_held === 0) return { label: 'Meeting missed', tone: 'amber', rank: 3 };
  return { label: 'Active', tone: 'teal', rank: 4 };
}

const ROLE_TONE = { student: 'sky', mentor: 'violet', admin: 'amber' };

// M5 Admin console (FR-09): assignments and contact, account activity, cohort overview.
export default function AdminConsole() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('assignments');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    (async () => {
      const head = { count: 'exact', head: true };
      const [completed, missed, pending, { data: mentors }, { data: pairs }, { data: users }, { data: audit }, { data: studentNames }] = await Promise.all([
        count(supabase.from('progress').select('*', head).eq('status', 'completed')),
        count(supabase.from('progress').select('*', head).eq('status', 'missed')),
        count(supabase.from('progress').select('*', head).eq('status', 'pending')),
        supabase.from('mentors').select('*').order('mentor_id'),
        supabase.rpc('admin_engagement'),
        supabase.rpc('admin_user_activity'),
        supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(40),
        supabase.from('students').select('student_id, name, applicant_type'),
      ]);
      // Guidance engine output (M3): every score, and the run records with their measures.
      const [{ data: rs }, { data: runs }] = GUIDANCE_ENABLED
        ? await Promise.all([
            supabase.from('readiness_scores').select('run_id, student_id, score, tier, factors'),
            supabase.from('assignment_runs').select('*').order('run_id'),
          ])
        : [{ data: [] }, { data: [] }];
      const rows = (pairs ?? []).map(r => ({ ...r, status: engagement(r) }));
      setData({
        completed, missed, pending, mentors: mentors ?? [], rows, users: users ?? [], audit: audit ?? [],
        names: Object.fromEntries((studentNames ?? []).map(s => [s.student_id, s.name])),
        students: studentNames ?? [], scores: latestScores(rs), runs: runs ?? [],
        profiles: Object.fromEntries((users ?? []).map(u => [u.user_id, u])),
      });
    })();
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    return data.rows
      .filter(r => filter === 'all' || r.status.tone === filter || (filter === 'match' && r.match_status))
      .filter(r => !q || `${r.student_name} ${r.mentor_name} ${r.student_id}`.toLowerCase().includes(q))
      .sort((a, b) => a.status.rank - b.status.rank || a.student_name.localeCompare(b.student_name));
  }, [data, query, filter]);

  if (!data) return <Skeleton rows={6} />;

  const total = data.rows.length;
  const contacted = data.rows.filter(r => r.messages_total > 0).length;
  const noContact = total - contacted;
  const inactive = data.rows.filter(r => r.status.tone === 'amber').length;
  const held = data.rows.reduce((n, r) => n + r.meetings_held, 0);
  const missedMeet = data.rows.reduce((n, r) => n + r.meetings_missed, 0);
  const sharing = data.rows.filter(r => r.shares_progress).length;
  const firstFit = data.rows.filter(r => Number(r.specialty_fit) === 1).length;
  const reported = data.rows.filter(r => r.match_status).length;
  const totalP = data.completed + data.missed + data.pending || 1;
  const load = {};
  data.rows.forEach(r => { load[r.mentor_id] = (load[r.mentor_id] ?? 0) + 1; });
  const mentorContact = {};
  data.rows.forEach(r => {
    mentorContact[r.mentor_id] = mentorContact[r.mentor_id] ?? { contacted: 0, total: 0 };
    mentorContact[r.mentor_id].total += 1;
    if (r.messages_total) mentorContact[r.mentor_id].contacted += 1;
  });

  return (
    <div>
      <Hero image="admin-hero" position="center 40%" eyebrow="Program administration" title="Cohort overview"
        subtitle="Who is assigned to whom, whether mentors and students are in touch, and what changed recently.">
        <div className="grid grid-cols-3 gap-2">
          <Stat glass label="Students" value={total} />
          <Stat glass label="Mentors" value={data.mentors.length} />
          <Stat glass label="In contact" value={`${Math.round((contacted / Math.max(total, 1)) * 100)}%`} />
        </div>
      </Hero>

      <Tabs active={tab} onChange={setTab} tabs={[
        { id: 'assignments', label: 'Assignments & contact', badge: noContact, urgent: true },
        { id: 'activity', label: 'Activity' },
        { id: 'overview', label: 'Cohort' },
        ...(GUIDANCE_ENABLED && data.scores.runId !== null ? [{ id: 'guidance', label: 'Guidance' }] : []),
      ]} />

      <div key={tab} className="animate-in">
        {tab === 'assignments' && (
          <div className="space-y-6">
            <div className="stagger grid gap-4 sm:grid-cols-4">
              <Stat label="Pairs in contact" value={`${contacted} / ${total}`} hint="At least one message" tone="teal" />
              <Stat label="No contact yet" value={noContact} hint="Mentor has not reached the student" tone={noContact ? 'rose' : 'slate'} />
              <Stat label="Inactive or missed" value={inactive} hint="Quiet 30+ days, or meeting missed" tone={inactive ? 'amber' : 'slate'} />
              <Stat label="Meetings" value={`${held} held`} hint={`${missedMeet} missed`} tone="violet" />
            </div>

            <Card flush title="Mentor–student assignments"
              action={<span className="text-xs text-slate-500">Latest assignment run · contact counts only, never message text</span>}>
              <div className="flex flex-wrap items-center gap-2 px-5 pb-3">
                <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search student or mentor…"
                  className="w-64 rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-teal-600" />
                {[['all', 'All'], ['rose', 'Needs attention'], ['amber', 'Inactive'], ['teal', 'Active'], ['match', 'Match reported']].map(([id, label]) => (
                  <button key={id} onClick={() => setFilter(id)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition ${filter === id ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>{label}</button>
                ))}
                <span className="ml-auto text-xs text-slate-500">{filtered.length} shown</span>
              </div>
              <div className="max-h-[32rem] overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-2">Student</th><th className="px-2 py-2">Mentor</th><th className="px-2 py-2">Last contact</th>
                      <th className="px-2 py-2">Meetings</th><th className="px-2 py-2">Match</th><th className="px-5 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.slice(0, 200).map(r => (
                      <tr key={r.student_id} className="transition hover:bg-slate-50">
                        <td className="px-5 py-2.5">
                          <p className="font-medium text-slate-900">{r.student_name}</p>
                          <p className="text-xs text-slate-500">{r.student_id} · {r.shares_progress ? 'shares progress' : 'not sharing'}</p>
                        </td>
                        <td className="px-2 py-2.5">
                          <p className="text-slate-800">{r.mentor_name}</p>
                          <p className="text-xs text-slate-500">fit {Number(r.specialty_fit).toFixed(1)}</p>
                        </td>
                        <td className="px-2 py-2.5 text-xs text-slate-600">{r.last_contact ? <>{timeAgo(r.last_contact)}<br /><span className="text-slate-400">{r.messages_total} messages</span></> : '—'}</td>
                        <td className="px-2 py-2.5 text-xs text-slate-600">
                          {r.meetings_held} held{r.meetings_missed ? <span className="text-rose-700"> · {r.meetings_missed} missed</span> : ''}{r.meetings_upcoming ? <span className="text-violet-700"> · {r.meetings_upcoming} upcoming</span> : ''}
                        </td>
                        <td className="px-2 py-2.5"><MatchBadge outcome={r.match_status} /></td>
                        <td className="px-5 py-2.5"><Pill tone={r.status.tone}>{r.status.label}</Pill></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filtered.length > 200 && <p className="px-5 py-3 text-xs text-slate-500">Showing the first 200. Use search or a filter to narrow the list.</p>}
              </div>
            </Card>
          </div>
        )}

        {tab === 'activity' && (
          <div className="grid gap-6 lg:grid-cols-5">
            <Card title="Account activity" flush className="lg:col-span-3">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-5 py-2">User</th><th className="px-2 py-2">Last sign-in</th><th className="px-2 py-2">Last update</th><th className="px-5 py-2">Updates (30 days)</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.users.map(u => (
                    <tr key={u.user_id} className="transition hover:bg-slate-50">
                      <td className="px-5 py-2.5">
                        <p className="font-medium text-slate-900">{u.display_name}</p>
                        <p className="text-xs text-slate-500"><Pill tone={ROLE_TONE[u.role]}>{u.role}</Pill> {u.email}</p>
                      </td>
                      <td className="px-2 py-2.5 text-xs text-slate-600">{u.last_sign_in ? <>{fmtDateTime(u.last_sign_in)}<br /><span className="text-slate-400">{timeAgo(u.last_sign_in)}</span></> : 'never'}</td>
                      <td className="px-2 py-2.5 text-xs text-slate-600">{u.last_update ? fmtDateTime(u.last_update) : '—'}</td>
                      <td className="px-5 py-2.5 text-slate-800">{u.updates_30d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>

            <Card title="Recent activity" className="lg:col-span-2">
              {data.audit.length ? (
                <ol className="stagger relative space-y-4 border-l-2 border-slate-200 pl-4">
                  {data.audit.map(a => {
                    const who = data.profiles[a.actor_id];
                    const role = a.actor_role ?? who?.role;
                    return (
                      <li key={a.id} className="relative">
                        <span className={`absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white ${role === 'mentor' ? 'bg-violet-500' : role === 'admin' ? 'bg-amber-500' : 'bg-sky-500'}`} />
                        <p className="text-sm text-slate-800">
                          <span className="font-medium">{who?.display_name ?? 'System'}</span>{' '}
                          {describeAction(a.action, a.detail)}
                          {a.target && role === 'mentor' && data.names[a.target] ? <> · <span className="text-slate-500">student {data.names[a.target]}</span></> : null}
                        </p>
                        <p className="text-xs text-slate-400">{fmtDateTime(a.created_at)} · {timeAgo(a.created_at)}</p>
                      </li>
                    );
                  })}
                </ol>
              ) : <p className="text-sm text-slate-500">No sign-ins or updates recorded yet.</p>}
              <p className="mt-4 text-xs text-slate-400">The log is written by the database and cannot be edited by anyone.</p>
            </Card>
          </div>
        )}

        {tab === 'guidance' && <GuidanceTab data={data} />}

        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="stagger grid gap-4 sm:grid-cols-4">
              <Stat label="Sharing with mentor" value={`${Math.round((sharing / Math.max(total, 1)) * 100)}%`} hint={`${sharing} students consented`} tone="teal" />
              <Stat label="First-choice fit" value={`${Math.round((firstFit / Math.max(total, 1)) * 100)}%`} hint="Goal G2 target: 90% or more" tone="teal" />
              <Stat label="Match reported" value={reported} hint="Students who reported an outcome" />
              <Stat label="Seats" value={data.mentors.reduce((s, m) => s + m.caseload_cap, 0)} hint="Across all mentors" />
            </div>
            <Card title="Roadmap status across the cohort">
              <div className="flex h-4 w-full overflow-hidden rounded-full">
                <div className="bg-teal-600 transition-all duration-700" style={{ width: `${(data.completed / totalP) * 100}%` }} />
                <div className="bg-slate-300" style={{ width: `${(data.pending / totalP) * 100}%` }} />
                <div className="bg-rose-500" style={{ width: `${(data.missed / totalP) * 100}%` }} />
              </div>
              <div className="mt-2 flex flex-wrap gap-6 text-sm text-slate-600">
                <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-teal-600" />Completed {data.completed.toLocaleString()}</span>
                <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-slate-300" />Pending {data.pending.toLocaleString()}</span>
                <span><span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-rose-500" />Missed {data.missed.toLocaleString()}</span>
              </div>
            </Card>
            <Card title="Mentor caseloads and contact" flush>
              <div className="max-h-96 overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                    <tr><th className="px-5 py-2">Mentor</th><th className="px-2 py-2">Specialty</th><th className="px-2 py-2 w-48">Caseload</th><th className="px-5 py-2">Students contacted</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.mentors.map(m => {
                      const n = load[m.mentor_id] ?? 0;
                      const c = mentorContact[m.mentor_id] ?? { contacted: 0, total: 0 };
                      const pct = c.total ? Math.round((c.contacted / c.total) * 100) : 0;
                      return (
                        <tr key={m.mentor_id} className="transition hover:bg-slate-50">
                          <td className="px-5 py-2 text-slate-900">{m.name}</td>
                          <td className="px-2 py-2 text-slate-600">{m.specialty}</td>
                          <td className="px-2 py-2">
                            <div className="flex items-center gap-2">
                              <div className="h-2 flex-1 rounded-full bg-slate-200"><div className="h-2 rounded-full bg-violet-500" style={{ width: `${Math.min(100, (n / m.caseload_cap) * 100)}%` }} /></div>
                              <span className="w-12 text-right text-xs text-slate-500">{n}/{m.caseload_cap}</span>
                            </div>
                          </td>
                          <td className="px-5 py-2"><Pill tone={pct >= 75 ? 'teal' : pct >= 50 ? 'amber' : 'rose'}>{c.contacted}/{c.total} · {pct}%</Pill></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

const pct = (x) => `${Math.round(x * 100)}%`;
const RUN_ROWS = [
  ['First-choice specialty', m => pct(m.first_choice_rate)],
  ['Priority students in first choice', m => pct(m.priority_first_choice_rate)],
  ['Fullest mentor (share of cap)', m => pct(m.max_load_ratio)],
  ['Load spread (max − min share)', m => m.load_ratio_spread.toFixed(2)],
  ['Most priority students, one mentor', m => m.max_priority_per_mentor],
];

// Guidance tab (M3 + M5): what the engine found, and its proposed run next to the live one.
function GuidanceTab({ data }) {
  const { byStudent, runId } = data.scores;
  const counts = tierCounts(byStudent);
  const run = data.runs.find(r => r.run_id === runId);
  const mentorOf = Object.fromEntries(data.rows.map(r => [r.student_id, r.mentor_name]));
  const first = Object.values(byStudent).sort(byNeed).slice(0, 8);
  const groups = groupSummary(byStudent, data.students);
  return (
    <div className="space-y-6">
      <div className="stagger grid gap-4 sm:grid-cols-4">
        <Stat label="Priority" value={counts.priority} hint="Score under 50" tone="rose" />
        <Stat label="Check in" value={counts.check_in} hint="Score 50–69" tone="amber" />
        <Stat label="On track" value={counts.on_track} hint="Score 70 and above" tone="teal" />
        <Stat label="Guidance run" value={runId} hint={run?.as_of ? `Data as of ${fmtDate(run.as_of)}` : ''} />
      </div>

      <Card flush title="Assignment runs" action={<span className="text-xs text-slate-500">A proposed run changes no one's mentor until it is reviewed and activated</span>}>
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr><th className="px-5 py-2">Measure</th>{data.runs.map(r => (
              <th key={r.run_id} className="px-5 py-2">Run {r.run_id} · {r.method === 'baseline' ? 'Baseline' : 'Guidance engine'}{' '}
                <Pill tone={r.status === 'active' ? 'teal' : 'violet'}>{r.status}</Pill></th>
            ))}</tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {RUN_ROWS.map(([label, f]) => (
              <tr key={label}><td className="px-5 py-2 text-slate-700">{label}</td>
                {data.runs.map(r => <td key={r.run_id} className="px-5 py-2 font-medium tabular-nums text-slate-900">{r.metrics ? f(r.metrics) : '—'}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card flush title="Students who need support first" className="lg:col-span-3">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-5 py-2">Student</th><th className="px-2 py-2">Readiness</th><th className="px-5 py-2">Why</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {first.map(s => (
                <tr key={s.student_id}>
                  <td className="px-5 py-2"><p className="font-medium text-slate-900">{data.names[s.student_id] ?? s.student_id}</p>
                    <p className="text-xs text-slate-500">{mentorOf[s.student_id] ?? '—'}</p></td>
                  <td className="px-2 py-2"><Pill tone={TIERS[s.tier].tone}>{TIERS[s.tier].label} · {s.score.toFixed(0)}</Pill></td>
                  <td className="px-5 py-2 text-xs text-slate-600">{explain(s.factors).slice(0, 2).join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card title="Fairness check" className="lg:col-span-2">
          <p className="mb-3 text-xs text-slate-500">Applicant type and visa need are never inputs to the score. Mean score and priority share should be similar across groups.</p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-1">Group</th><th className="py-1 text-right">Students</th><th className="py-1 text-right">Mean</th><th className="py-1 text-right">Priority</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {groups.map(g => (
                <tr key={g.group}><td className="py-1.5 text-slate-700">{g.group}</td><td className="py-1.5 text-right tabular-nums">{g.students}</td>
                  <td className="py-1.5 text-right tabular-nums">{g.meanScore.toFixed(1)}</td><td className="py-1.5 text-right tabular-nums">{pct(g.priorityShare)}</td></tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>
    </div>
  );
}
