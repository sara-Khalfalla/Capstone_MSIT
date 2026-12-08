// Access-control tests (goal G1, NFR-05).
// Loads the real migration into an in-memory PostgreSQL (PGlite), adds a small
// stand-in for Supabase's auth schema, seeds a tiny cohort, then signs in as
// each role and checks what Row Level Security lets that role see and change.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(new URL('../../supabase/migrations/20261208000001_schema.sql', import.meta.url), 'utf8');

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
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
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
  await db.exec(migration);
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

test('students and mentors cannot read the audit log', async () => {
  assert.deepEqual(await as(U.student, 'select * from public.audit_log'), []);
  assert.deepEqual(await as(U.mentor, 'select * from public.audit_log'), []);
});

test('a student cannot promote themselves to admin', async () => {
  // No update policy exists on profiles, so the change is either refused or filtered out.
  try { await as(U.student, `update public.profiles set role = 'admin' where id = '${U.student}'`); } catch { /* refused */ }
  const rows = (await db.query(`select role from public.profiles where id = '${U.student}'`)).rows;
  assert.equal(rows[0].role, 'student');
});
