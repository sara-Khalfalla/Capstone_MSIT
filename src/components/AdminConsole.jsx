import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase.js';
import { Card, Stat } from './Layout.jsx';

const count = (q) => q.then(({ count: n }) => n ?? 0);
const latestRun = () => supabase.from('assignments').select('run_id').order('run_id', { ascending: false }).limit(1)
  .then(({ data }) => data?.[0]?.run_id ?? 0);

// M5 Admin console (FR-09): cohort overview, mentor caseloads, audit trail.
export default function AdminConsole() {
  const [data, setData] = useState(null);

  useEffect(() => {
    (async () => {
      const head = { count: 'exact', head: true };
      const [students, sharing, completed, missed, pending, { data: mentors }, { data: assigns }, { data: audit }] = await Promise.all([
        count(supabase.from('students').select('*', head)),
        count(supabase.from('consents').select('*', head).eq('share_with_mentor', true)),
        count(supabase.from('progress').select('*', head).eq('status', 'completed')),
        count(supabase.from('progress').select('*', head).eq('status', 'missed')),
        count(supabase.from('progress').select('*', head).eq('status', 'pending')),
        supabase.from('mentors').select('*').order('mentor_id'),
        latestRun().then(run => supabase.from('assignments').select('run_id, mentor_id, specialty_fit').eq('run_id', run)),
        supabase.from('audit_log').select('*').order('created_at', { ascending: false }).limit(8),
      ]);
      const latest = assigns ?? [];
      const run = latest[0]?.run_id;
      const load = {};
      latest.forEach(a => { load[a.mentor_id] = (load[a.mentor_id] ?? 0) + 1; });
      const firstFit = latest.length ? latest.filter(a => Number(a.specialty_fit) === 1).length / latest.length : 0;
      setData({ students, sharing, completed, missed, pending, mentors: mentors ?? [], load, run, assigned: latest.length, firstFit, audit: audit ?? [] });
    })();
  }, []);

  if (!data) return <p className="text-slate-500">Loading cohort…</p>;
  const seats = data.mentors.reduce((s, m) => s + m.caseload_cap, 0);
  const totalP = data.completed + data.missed + data.pending || 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Cohort overview</h1>
          <p className="text-slate-500">Synthetic cohort · assignment run {data.run ?? '—'} (baseline: first-choice specialty only)</p>
        </div>
        <button disabled title="The guidance engine is built in Unit 5"
          className="rounded-lg bg-slate-200 px-4 py-2 text-sm font-medium text-slate-500">Run guidance engine (Unit 5)</button>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        <Stat label="Students" value={data.students} hint={`${data.assigned} assigned to a mentor`} />
        <Stat label="Mentors" value={data.mentors.length} hint={`${seats} seats in total`} />
        <Stat label="Sharing with mentor" value={`${Math.round((data.sharing / data.students) * 100)}%`} hint={`${data.sharing} students consented`} tone="teal" />
        <Stat label="First-choice fit" value={`${Math.round(data.firstFit * 100)}%`} hint="Goal G2 target: 90% or more" tone="teal" />
      </div>

      <Card title="Roadmap status across the cohort">
        <div className="flex h-4 w-full overflow-hidden rounded-full">
          <div className="bg-teal-600" style={{ width: `${(data.completed / totalP) * 100}%` }} />
          <div className="bg-slate-300" style={{ width: `${(data.pending / totalP) * 100}%` }} />
          <div className="bg-rose-500" style={{ width: `${(data.missed / totalP) * 100}%` }} />
        </div>
        <div className="mt-2 flex gap-6 text-sm text-slate-600">
          <span><span className="inline-block h-2.5 w-2.5 rounded-full bg-teal-600 mr-1.5" />Completed {data.completed.toLocaleString()}</span>
          <span><span className="inline-block h-2.5 w-2.5 rounded-full bg-slate-300 mr-1.5" />Pending {data.pending.toLocaleString()}</span>
          <span><span className="inline-block h-2.5 w-2.5 rounded-full bg-rose-500 mr-1.5" />Missed {data.missed.toLocaleString()}</span>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Mentor caseloads" className="lg:col-span-2" flush>
          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="px-4 py-2">Mentor</th><th className="px-2 py-2">Specialty</th><th className="px-4 py-2 w-48">Caseload</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.mentors.map(m => {
                  const n = data.load[m.mentor_id] ?? 0;
                  return (
                    <tr key={m.mentor_id}>
                      <td className="px-4 py-2 text-slate-900">{m.name}</td>
                      <td className="px-2 py-2 text-slate-600">{m.specialty}</td>
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-slate-200">
                            <div className={`h-2 rounded-full ${n > m.caseload_cap ? 'bg-rose-500' : 'bg-violet-500'}`} style={{ width: `${Math.min(100, (n / m.caseload_cap) * 100)}%` }} />
                          </div>
                          <span className="w-12 text-right text-xs text-slate-500">{n}/{m.caseload_cap}</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Recent audit entries">
          {data.audit.length ? (
            <ul className="space-y-2 text-sm">
              {data.audit.map(a => (
                <li key={a.id} className="flex justify-between gap-2">
                  <span className="font-mono text-xs text-slate-700">{a.action} {a.target}</span>
                  <span className="text-xs text-slate-400">{new Date(a.created_at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-slate-500">No consent changes or overrides recorded yet.</p>}
          <p className="mt-3 text-xs text-slate-400">Only administrators can read this log, and nobody can edit it.</p>
        </Card>
      </div>
    </div>
  );
}
