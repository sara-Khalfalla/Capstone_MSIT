// Integration test (Unit 6): the full synthetic seed, including the guidance
// engine's run 2, loads into the real migrations, and the database serves the
// engine's output to each role the way the front end expects.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const dir = (d) => new URL(`../../supabase/${d}/`, import.meta.url);
const sql = (d, f) => readFileSync(new URL(f, dir(d)), 'utf8');
const migrations = readdirSync(dir('migrations')).filter(f => f.endsWith('.sql')).sort();
// 04 links real Supabase sign-ins, so it is replaced here by three stand-in users.
const seeds = ['01_reference.sql', '02_progress.sql', '03_baseline.sql', '05_engagement.sql', '06_guidance_run.sql'];

const DEMO = { mentor: '00000000-0000-0000-0000-0000000000a3', student: '00000000-0000-0000-0000-0000000000b5', admin: '00000000-0000-0000-0000-0000000000c1' };
let db;

before(async () => {
  db = new PGlite();
  await db.exec(`
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create role authenticated nologin; create role anon nologin;
    grant usage on schema auth to authenticated;`);
  for (const f of migrations) await db.exec(sql('migrations', f));
  for (const f of seeds) await db.exec(sql('seed', f));
  await db.exec(`
    insert into auth.users (id, email) values ('${DEMO.mentor}', 'm@x'), ('${DEMO.student}', 's@x'), ('${DEMO.admin}', 'a@x');
    update public.profiles set role = 'mentor' where id = '${DEMO.mentor}';
    update public.profiles set role = 'admin' where id = '${DEMO.admin}';
    update public.mentors set profile_id = '${DEMO.mentor}' where mentor_id = 'M003';
    update public.students set profile_id = '${DEMO.student}' where student_id = 'S0255';`);
});

async function as(uid, q) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
  try { return (await db.query(q)).rows; } finally { await db.exec('reset role;'); }
}
const n = async (uid, q) => (await as(uid, q))[0].n;

test('the whole seed loads: 500 students, two runs, 500 readiness scores', async () => {
  const one = async (q) => (await db.query(q)).rows[0].n;
  assert.equal(await one('select count(*)::int n from public.students'), 500);
  assert.equal(await one('select count(*)::int n from public.readiness_scores where run_id = 2'), 500);
  assert.equal(await one('select count(*)::int n from public.assignments'), 1000);
  assert.equal(await one('select public.latest_run() n'), 1, 'baseline stays active; engine run is proposed');
});

test('a mentor sees readiness scores for exactly the students they can see', async () => {
  const students = await n(DEMO.mentor, 'select count(*)::int n from public.students');
  const scores = await n(DEMO.mentor, 'select count(*)::int n from public.readiness_scores where run_id = 2');
  assert.ok(students > 0);
  assert.equal(scores, students);
  // ...and every one of them is in the mentor's active caseload.
  const outside = await n(DEMO.mentor, `select count(*)::int n from public.readiness_scores r
    where not exists (select 1 from public.my_caseload_contacts() c where c.student_id = r.student_id)`);
  assert.equal(outside, 0);
});

test('the admin reads every score and both runs, with their measures', async () => {
  assert.equal(await n(DEMO.admin, 'select count(*)::int n from public.readiness_scores'), 500);
  const runs = await as(DEMO.admin, 'select run_id, status, metrics from public.assignment_runs order by run_id');
  assert.deepEqual(runs.map(r => r.status), ['active', 'proposed']);
  assert.equal(runs[1].metrics.max_priority_per_mentor, 4);
  assert.equal(runs[0].metrics.tiers.priority, 46);
});

test('the demo student keeps their current mentor and sees their own score only', async () => {
  const a = await as(DEMO.student, 'select run_id, mentor_id from public.assignments');
  assert.deepEqual(a, [{ run_id: 1, mentor_id: 'M003' }]);
  assert.equal(await n(DEMO.student, 'select count(*)::int n from public.readiness_scores'), 1);
});
