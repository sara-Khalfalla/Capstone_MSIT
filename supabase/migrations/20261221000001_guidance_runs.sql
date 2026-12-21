-- Unit 6: connect the cohort guidance engine (M3) to the database.
--
-- The engine writes two things for each run: a readiness score per student
-- (readiness_scores, created in Unit 4) and a set of mentor assignments
-- (assignments). Until now the newest run became live automatically, because
-- latest_run() took the highest run_id. That would let a batch job silently
-- reassign every student. From here on a run is either the single *active* run,
-- or a *proposed* run that the program office reviews before it changes anyone's
-- mentor (FR-08: people stay in control of the engine's suggestions).

create table if not exists public.assignment_runs (
  run_id      int  primary key,
  method      text not null check (method in ('baseline', 'guidance_engine')),
  status      text not null check (status in ('active', 'proposed', 'archived')),
  as_of       date,
  created_at  timestamptz not null default now(),
  -- Cohort-level measures only (fit, balance, runtime); never personal data.
  metrics     jsonb
);

-- At most one active run.
create unique index if not exists assignment_runs_one_active
  on public.assignment_runs (status) where status = 'active';

-- The baseline run seeded in Unit 4 is the live one.
insert into public.assignment_runs (run_id, method, status)
values (1, 'baseline', 'active')
on conflict (run_id) do nothing;

-- The active run decides who sees whom. Falls back to the highest run only for
-- a database that has no run records yet.
create or replace function public.latest_run() returns int
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select run_id from public.assignment_runs where status = 'active'),
    (select max(run_id) from public.assignments),
    0)
$$;

-- Students and mentors see assignments of the active run only, so a proposed run
-- is invisible to them; the program office sees every run to compare them.
drop policy if exists assignments_read on public.assignments;
create policy assignments_read on public.assignments for select to authenticated
  using (
    public.app_role() = 'admin'
    or (run_id = public.latest_run()
        and (student_id = public.my_student_id() or mentor_id = public.my_mentor_id()))
  );

alter table public.assignment_runs enable row level security;
create policy runs_read on public.assignment_runs for select to authenticated
  using (true);

revoke all on public.assignment_runs from anon;
grant select on public.assignment_runs to authenticated;
