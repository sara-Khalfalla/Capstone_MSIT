// Access-control tests (goal G1, NFR-05).
// Loads the real migration into an in-memory PostgreSQL (PGlite), adds a small
// stand-in for Supabase's auth schema, seeds a tiny cohort, then signs in as
// each role and checks what Row Level Security lets that role see and change.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const read = (f) => readFileSync(new URL(`../../supabase/migrations/${f}`, import.meta.url), 'utf8');
const migrations = ['20261208000001_schema.sql', '20261209000001_engagement.sql', '20261209000002_profile_photos.sql', '20261209000003_mentor_notes.sql', '20261221000001_guidance_runs.sql'].map(read);

const U = {
  student: '00000000-0000-0000-0000-000000000001',
  other: '00000000-0000-0000-0000-000000000002',
  mentor: '00000000-0000-0000-0000-000000000003',
  mentor2: '00000000-0000-0000-0000-000000000004',
  admin: '00000000-0000-0000-0000-000000000005',
};

let db;

// Minimal version of what Supabase provides: auth.users, auth.uid(), the
// "authenticated" role, and its default table privileges.
const AUTH_STUB = `
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}', last_sign_in_at timestamptz);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create role authenticated nologin;
  create role anon nologin;
  grant usage on schema auth to authenticated;
`;

const SEED = `
  insert into auth.users (id, email) values
    ('${U.student}', 'student@example.edu'), ('${U.other}', 'other@example.edu'),
    ('${U.mentor}', 'mentor@example.edu'), ('${U.mentor2}', 'mentor2@example.edu'),
    ('${U.admin}', 'admin@example.edu');
  update public.profiles set role = 'mentor' where id in ('${U.mentor}', '${U.mentor2}');
  update public.profiles set role = 'admin'  where id = '${U.admin}';

  insert into public.roadmap_steps values
    ('P1-01', 1, 'Early Preparation', 'Research specialties', '2026-06-15'),
    ('P1-02', 1, 'Early Preparation', 'Meet mentor', '2026-06-22');
  insert into public.mentors values
    ('M001', '${U.mentor}', 'Dr. A', 'Pediatrics', 5),
    ('M002', '${U.mentor2}', 'Dr. B', 'Psychiatry', 5);
  insert into public.students values
    ('S0001', '${U.student}', 'Student One', 's1@example.edu', 'US citizen IMG', false, 'Pediatrics', 'Psychiatry'),
    ('S0002', '${U.other}',   'Student Two', 's2@example.edu', 'Non-US citizen IMG', true, 'Pediatrics', 'Neurology'),
    ('S0003', null,           'Student Three', 's3@example.edu', 'US citizen IMG', false, 'Psychiatry', 'Pediatrics');
  insert into public.consents values ('S0001', true, now()), ('S0002', false, now()), ('S0003', true, now());
  insert into public.progress (student_id, step_id, status) values
    ('S0001', 'P1-01', 'completed'), ('S0001', 'P1-02', 'pending'),
    ('S0002', 'P1-01', 'missed'),    ('S0002', 'P1-02', 'pending'),
    ('S0003', 'P1-01', 'completed'), ('S0003', 'P1-02', 'pending');
  -- M001 is assigned S0001 (consents) and S0002 (does not); M002 has S0003.
  insert into public.assignments values
    (1, 'S0001', 'M001', 1.0), (1, 'S0002', 'M001', 1.0), (1, 'S0003', 'M002', 1.0);
`;

before(async () => {
  db = new PGlite();
  await db.exec(AUTH_STUB);
  for (const m of migrations) await db.exec(m);
  await db.exec(SEED);
});

// Run a query as a signed-in user, the way PostgREST does for Supabase.
async function as(uid, sql, params = []) {
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false); set role authenticated;`);
  try {
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec('reset role;');
  }
}
const ids = (rows, key = 'student_id') => rows.map(r => r[key]).sort();

test('new sign-ups receive a student profile by default', async () => {
  const rows = await as(U.student, 'select role from public.profiles');
  assert.deepEqual(rows, [{ role: 'student' }]);
});

test('a student sees only their own record and progress', async () => {
  assert.deepEqual(ids(await as(U.student, 'select student_id from public.students')), ['S0001']);
  assert.deepEqual([...new Set(ids(await as(U.student, 'select student_id from public.progress')))], ['S0001']);
});

test('a student can update their own progress but not another student\'s', async () => {
  await as(U.student, `update public.progress set status = 'completed' where step_id = 'P1-02'`);
  await as(U.student, `update public.progress set status = 'completed' where student_id = 'S0002'`);
  const rows = (await db.query(`select student_id, step_id, status from public.progress where step_id = 'P1-02' order by student_id`)).rows;
  assert.equal(rows[0].status, 'completed'); // S0001 changed
  assert.equal(rows[1].status, 'pending');   // S0002 untouched
});

test('a mentor sees only assigned students who consented', async () => {
  assert.deepEqual(ids(await as(U.mentor, 'select student_id from public.students')), ['S0001']);
  assert.deepEqual(ids(await as(U.mentor2, 'select student_id from public.students')), ['S0003']);
});

test('a mentor cannot read progress of a non-consenting or unassigned student', async () => {
  const seen = new Set(ids(await as(U.mentor, 'select student_id from public.progress')));
  assert.ok(seen.has('S0001'));
  assert.ok(!seen.has('S0002'), 'non-consenting student leaked');
  assert.ok(!seen.has('S0003'), 'another mentor\'s student leaked');
});

test('withdrawing consent removes the student from the mentor view', async () => {
  await as(U.student, `update public.consents set share_with_mentor = false where student_id = 'S0001'`);
  assert.deepEqual(await as(U.mentor, 'select student_id from public.students'), []);
  await as(U.student, `update public.consents set share_with_mentor = true where student_id = 'S0001'`);
});

test('a mentor cannot write progress for a student', async () => {
  await as(U.mentor, `update public.progress set status = 'missed' where student_id = 'S0001'`);
  const rows = (await db.query(`select status from public.progress where student_id = 'S0001' and step_id = 'P1-01'`)).rows;
  assert.equal(rows[0].status, 'completed');
});

test('an admin sees the whole cohort and the audit log', async () => {
  assert.equal((await as(U.admin, 'select count(*)::int as n from public.students'))[0].n, 3);
  const audit = await as(U.admin, 'select action from public.audit_log');
  assert.ok(audit.length >= 2, 'consent changes should be audited');
});

test('students and mentors read only their own audit entries', async () => {
  const mine = await as(U.student, 'select actor_id from public.audit_log');
  assert.ok(mine.length > 0 && mine.every(r => r.actor_id === U.student));
  const other = await as(U.other, 'select actor_id from public.audit_log');
  assert.ok(other.every(r => r.actor_id === U.other));
});

test('users can set their own profile photo but not anyone else\'s', async () => {
  await as(U.student, `update public.profiles set avatar_path = '${U.student}/a.webp' where id = '${U.student}'`);
  await as(U.student, `update public.profiles set avatar_path = 'x' where id = '${U.other}'`);
  const rows = (await db.query(`select id, avatar_path from public.profiles where id in ('${U.student}', '${U.other}')`)).rows;
  assert.equal(rows.find(r => r.id === U.student).avatar_path, `${U.student}/a.webp`);
  assert.equal(rows.find(r => r.id === U.other).avatar_path, null);
});

test('a student cannot promote themselves to admin', async () => {
  // No update policy exists on profiles, so the change is either refused or filtered out.
  try { await as(U.student, `update public.profiles set role = 'admin' where id = '${U.student}'`); } catch { /* refused */ }
  const rows = (await db.query(`select role from public.profiles where id = '${U.student}'`)).rows;
  assert.equal(rows[0].role, 'student');
});

// ---------------------------------------------------------------------------
// Engagement features: match outcome, messages, admin summaries
// ---------------------------------------------------------------------------

test('a student reports their match outcome; their mentor and admins can read it', async () => {
  await as(U.student, `insert into public.match_outcomes (student_id, status, soap_participating) values ('S0001', 'unmatched', true)`);
  assert.equal((await as(U.mentor, 'select status from public.match_outcomes'))[0].status, 'unmatched');
  assert.equal((await as(U.admin, 'select count(*)::int as n from public.match_outcomes'))[0].n, 1);
  assert.deepEqual(await as(U.mentor2, 'select * from public.match_outcomes'), []);
});

test('a student cannot report an outcome for someone else', async () => {
  await assert.rejects(as(U.student, `insert into public.match_outcomes (student_id, status) values ('S0002', 'matched')`));
});

test('a student can message only their assigned mentor', async () => {
  await as(U.student, `insert into public.messages (student_id, mentor_id, sender_role, kind, body) values ('S0001', 'M001', 'student', 'urgent', 'Need help')`);
  await assert.rejects(as(U.student, `insert into public.messages (student_id, mentor_id, sender_role, body) values ('S0001', 'M002', 'student', 'hi')`));
  await assert.rejects(as(U.student, `insert into public.messages (student_id, mentor_id, sender_role, kind, body, meeting_at, meeting_status) values ('S0001', 'M001', 'student', 'meeting_request', 'x', now(), 'requested')`));
});

test('a mentor can message and request meetings with assigned students, even those not sharing progress', async () => {
  await as(U.mentor, `insert into public.messages (student_id, mentor_id, sender_role, kind, body, meeting_at, meeting_status)
                      values ('S0002', 'M001', 'mentor', 'meeting_request', 'Can we meet?', now() + interval '2 days', 'requested')`);
  await assert.rejects(as(U.mentor, `insert into public.messages (student_id, mentor_id, sender_role, body) values ('S0003', 'M001', 'mentor', 'hi')`));
  const contacts = ids(await as(U.mentor, 'select student_id from public.my_caseload_contacts()'));
  assert.deepEqual(contacts, ['S0001', 'S0002']);
});

test('messages are private to the two people in the thread', async () => {
  assert.deepEqual([...new Set(ids(await as(U.student, 'select student_id from public.messages')))], ['S0001']);
  assert.deepEqual(await as(U.mentor2, 'select * from public.messages'), []);
  assert.deepEqual(await as(U.admin, 'select * from public.messages'), [], 'admins see counts, not message text');
});

test('admins get engagement and activity summaries; others are refused', async () => {
  const rows = await as(U.admin, 'select student_id, messages_total, meetings_upcoming, match_status from public.admin_engagement() order by student_id');
  assert.equal(rows.length, 3);
  assert.equal(rows.find(r => r.student_id === 'S0001').messages_total, 1);
  assert.equal(rows.find(r => r.student_id === 'S0002').meetings_upcoming, 1);
  assert.equal(rows.find(r => r.student_id === 'S0001').match_status, 'unmatched');
  assert.ok((await as(U.admin, 'select * from public.admin_user_activity()')).length === 5);
  await assert.rejects(as(U.mentor, 'select * from public.admin_engagement()'));
  await assert.rejects(as(U.student, 'select * from public.admin_user_activity()'));
});

test('updates and sign-ins appear in the activity log with readable actions', async () => {
  await as(U.student, 'select public.log_sign_in()');
  const actions = (await as(U.admin, `select action from public.audit_log where actor_id = '${U.student}'`)).map(r => r.action);
  for (const a of ['auth.sign_in', 'progress.completed', 'consent.withdrawn', 'match.unmatched', 'message.urgent']) {
    assert.ok(actions.includes(a), `missing ${a}`);
  }
});

test('mentor notes: assigned mentor and admins read and write; students and other mentors cannot', async () => {
  await as(U.mentor, `insert into public.mentor_notes (student_id, kind, body) values ('S0002', 'concern', 'Has not consented; follow up by message')`);
  await as(U.admin, `insert into public.mentor_notes (student_id, kind, body) values ('S0001', 'follow_up', 'Check visa plan')`);
  await assert.rejects(as(U.mentor, `insert into public.mentor_notes (student_id, body) values ('S0003', 'not my student')`));
  await assert.rejects(as(U.student, `insert into public.mentor_notes (student_id, body) values ('S0001', 'self note')`));
  assert.equal((await as(U.mentor, 'select count(*)::int as n from public.mentor_notes'))[0].n, 2);
  assert.equal((await as(U.admin, 'select count(*)::int as n from public.mentor_notes'))[0].n, 2);
  assert.deepEqual(await as(U.student, 'select * from public.mentor_notes'), [], 'students never see mentor notes');
  assert.deepEqual(await as(U.mentor2, 'select * from public.mentor_notes'), []);
  // only the author can resolve
  await as(U.mentor, `update public.mentor_notes set resolved = true where kind = 'follow_up'`);
  assert.equal((await db.query(`select resolved from public.mentor_notes where kind = 'follow_up'`)).rows[0].resolved, false);
  await as(U.admin, `update public.mentor_notes set resolved = true where kind = 'follow_up'`);
  assert.equal((await db.query(`select resolved from public.mentor_notes where kind = 'follow_up'`)).rows[0].resolved, true);
});

// --- Unit 6: guidance engine output in the database ---------------------------

test('readiness scores follow the same visibility as progress', async () => {
  await db.exec(`insert into public.readiness_scores values
    (2, 'S0001', 82.5, 'on_track', '{"due_steps": 2}'),
    (2, 'S0002', 31.0, 'priority', '{"due_steps": 2}'),
    (2, 'S0003', 64.0, 'check_in', '{"due_steps": 2}')`);
  assert.deepEqual(ids(await as(U.mentor, 'select student_id from public.readiness_scores')), ['S0001']);
  assert.deepEqual(ids(await as(U.mentor2, 'select student_id from public.readiness_scores')), ['S0003']);
  assert.deepEqual(ids(await as(U.student, 'select student_id from public.readiness_scores')), ['S0001']);
  assert.equal((await as(U.admin, 'select count(*)::int as n from public.readiness_scores'))[0].n, 3);
});

test('a proposed engine run changes no one\'s mentor until it is activated', async () => {
  // The engine proposes moving S0003 to M001.
  await db.exec(`insert into public.assignment_runs (run_id, method, status) values (2, 'guidance_engine', 'proposed');
    insert into public.assignments values (2, 'S0001', 'M001', 1.0), (2, 'S0002', 'M001', 1.0), (2, 'S0003', 'M001', 0.6)`);
  assert.equal((await db.query('select public.latest_run() as r')).rows[0].r, 1);
  assert.deepEqual(ids(await as(U.mentor, 'select student_id from public.students')), ['S0001']);
  assert.deepEqual(ids(await as(U.mentor2, 'select student_id from public.students')), ['S0003']);
  const mine = await as(U.student, 'select run_id from public.assignments');
  assert.deepEqual(mine.map(r => r.run_id), [1], 'students see only the active run');
  assert.equal((await as(U.admin, 'select count(*)::int as n from public.assignments'))[0].n, 6, 'admins compare both runs');
  // Only one run can be active at a time.
  await assert.rejects(db.exec(`update public.assignment_runs set status = 'active' where run_id = 2`));
});

test('activating a run moves visibility to the new assignments', async () => {
  await db.exec(`update public.assignment_runs set status = 'archived' where run_id = 1;
    update public.assignment_runs set status = 'active' where run_id = 2`);
  assert.deepEqual(ids(await as(U.mentor, 'select student_id from public.students')), ['S0001', 'S0003']);
  assert.deepEqual(await as(U.mentor2, 'select student_id from public.students'), []);
  await db.exec(`update public.assignment_runs set status = 'proposed' where run_id = 2;
    update public.assignment_runs set status = 'active' where run_id = 1`);
});

test('assignment runs are readable but cannot be changed from the app', async () => {
  assert.equal((await as(U.mentor, 'select count(*)::int as n from public.assignment_runs'))[0].n, 2);
  await assert.rejects(as(U.admin, `update public.assignment_runs set status = 'archived' where run_id = 1`));
  await assert.rejects(as(U.mentor, `insert into public.assignment_runs (run_id, method, status) values (9, 'baseline', 'proposed')`));
});
