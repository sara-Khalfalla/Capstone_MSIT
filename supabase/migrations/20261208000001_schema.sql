-- Residency Path Organizer: initial schema
-- Implements the entity-relationship design in docs/design/architecture.md.
-- Every table has Row Level Security enabled (NFR-05). Authorization is decided
-- here, below the trust boundary, never in the browser.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  role          text not null default 'student' check (role in ('student', 'mentor', 'admin')),
  display_name  text,
  mfa_enabled   boolean not null default false
);

create table public.students (
  student_id               text primary key,
  profile_id               uuid unique references public.profiles (id) on delete set null,
  name                     text not null,
  email                    text not null,
  applicant_type           text not null,
  needs_visa_sponsorship   boolean not null default false,
  first_choice_specialty   text not null,
  second_choice_specialty  text not null
);

create table public.consents (
  student_id         text primary key references public.students (student_id) on delete cascade,
  share_with_mentor  boolean not null default false,
  updated_at         timestamptz not null default now()
);

create table public.roadmap_steps (
  step_id     text primary key,
  phase       int  not null,
  phase_name  text not null,
  title       text not null,
  due_date    date not null
);

create table public.progress (
  student_id    text not null references public.students (student_id) on delete cascade,
  step_id       text not null references public.roadmap_steps (step_id) on delete cascade,
  status        text not null default 'pending' check (status in ('pending', 'completed', 'missed')),
  completed_on  date,
  note          text,
  primary key (student_id, step_id)
);

create table public.mentors (
  mentor_id     text primary key,
  profile_id    uuid unique references public.profiles (id) on delete set null,
  name          text not null,
  specialty     text not null,
  caseload_cap  int  not null check (caseload_cap > 0)
);

-- Written by the guidance engine (M3) in Unit 5; Unit 4 seeds a baseline run.
create table public.readiness_scores (
  run_id      int  not null,
  student_id  text not null references public.students (student_id) on delete cascade,
  score       numeric(5, 2) not null,
  tier        text not null check (tier in ('on_track', 'check_in', 'priority')),
  factors     jsonb,
  primary key (run_id, student_id)
);

create table public.assignments (
  run_id         int  not null,
  student_id     text not null references public.students (student_id) on delete cascade,
  mentor_id      text not null references public.mentors (mentor_id) on delete cascade,
  specialty_fit  numeric(3, 2) not null,
  primary key (run_id, student_id)
);

create table public.overrides (
  id          bigint generated always as identity primary key,
  student_id  text not null references public.students (student_id) on delete cascade,
  mentor_id   text references public.mentors (mentor_id),
  field       text not null,
  reason      text not null check (length(trim(reason)) > 0),
  created_by  uuid references public.profiles (id) default auth.uid(),
  created_at  timestamptz not null default now()
);

create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid default auth.uid(),
  action      text not null,
  target      text not null,
  created_at  timestamptz not null default now()
);

create index progress_step_idx on public.progress (step_id);
create index assignments_mentor_idx on public.assignments (mentor_id, run_id);

-- ---------------------------------------------------------------------------
-- Helper functions used by the policies
-- security definer lets policies read profiles/assignments without recursion.
-- ---------------------------------------------------------------------------

create or replace function public.app_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.my_student_id() returns text
language sql stable security definer set search_path = public as $$
  select student_id from public.students where profile_id = auth.uid()
$$;

create or replace function public.my_mentor_id() returns text
language sql stable security definer set search_path = public as $$
  select mentor_id from public.mentors where profile_id = auth.uid()
$$;

create or replace function public.latest_run() returns int
language sql stable security definer set search_path = public as $$
  select coalesce(max(run_id), 0) from public.assignments
$$;

-- True only when the signed-in mentor is assigned to the student in the latest
-- run AND the student has consented to share progress (FR-04, FR-07).
create or replace function public.mentor_can_see(p_student_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.assignments a
    join public.consents c on c.student_id = a.student_id
    where a.student_id = p_student_id
      and a.run_id = public.latest_run()
      and a.mentor_id = public.my_mentor_id()
      and c.share_with_mentor
  )
$$;

-- New sign-ups get a student profile; roles are changed only by an admin (M1).
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Append an audit entry whenever consent changes or an override is recorded (M6).
create or replace function public.write_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (action, target)
  values (tg_table_name || '.' || lower(tg_op), coalesce(new.student_id, ''));
  return new;
end;
$$;

create trigger consents_audit after insert or update on public.consents
  for each row execute function public.write_audit();
create trigger overrides_audit after insert on public.overrides
  for each row execute function public.write_audit();

-- ---------------------------------------------------------------------------
-- Row Level Security: default deny, then allow only what each role needs
-- ---------------------------------------------------------------------------

alter table public.profiles         enable row level security;
alter table public.students         enable row level security;
alter table public.consents         enable row level security;
alter table public.roadmap_steps    enable row level security;
alter table public.progress         enable row level security;
alter table public.mentors          enable row level security;
alter table public.readiness_scores enable row level security;
alter table public.assignments      enable row level security;
alter table public.overrides        enable row level security;
alter table public.audit_log        enable row level security;

-- profiles: users read their own; admins read all.
create policy profiles_self_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.app_role() = 'admin');

-- students: own record, assigned-and-consenting for mentors, all for admins.
create policy students_read on public.students for select to authenticated
  using (
    profile_id = auth.uid()
    or public.app_role() = 'admin'
    or (public.app_role() = 'mentor' and public.mentor_can_see(student_id))
  );

-- consents: the student reads and changes their own choice.
create policy consents_read on public.consents for select to authenticated
  using (student_id = public.my_student_id() or public.app_role() = 'admin');
create policy consents_update on public.consents for update to authenticated
  using (student_id = public.my_student_id())
  with check (student_id = public.my_student_id());

-- roadmap steps are reference data for every signed-in user.
create policy roadmap_read on public.roadmap_steps for select to authenticated
  using (true);

-- progress: students manage their own rows; mentors read assigned, consenting students.
create policy progress_read on public.progress for select to authenticated
  using (
    student_id = public.my_student_id()
    or public.app_role() = 'admin'
    or (public.app_role() = 'mentor' and public.mentor_can_see(student_id))
  );
create policy progress_update on public.progress for update to authenticated
  using (student_id = public.my_student_id())
  with check (student_id = public.my_student_id());

-- mentors: names and specialties are visible to signed-in users.
create policy mentors_read on public.mentors for select to authenticated
  using (true);

-- assignments: a student sees their own, a mentor sees their own caseload rows.
create policy assignments_read on public.assignments for select to authenticated
  using (
    student_id = public.my_student_id()
    or mentor_id = public.my_mentor_id()
    or public.app_role() = 'admin'
  );

create policy scores_read on public.readiness_scores for select to authenticated
  using (
    student_id = public.my_student_id()
    or public.app_role() = 'admin'
    or (public.app_role() = 'mentor' and public.mentor_can_see(student_id))
  );

-- overrides need a reason and can only be written by mentors (for their students) or admins.
create policy overrides_insert on public.overrides for insert to authenticated
  with check (
    public.app_role() = 'admin'
    or (public.app_role() = 'mentor' and public.mentor_can_see(student_id))
  );
create policy overrides_read on public.overrides for select to authenticated
  using (public.app_role() = 'admin' or created_by = auth.uid());

-- audit log: written only by triggers, readable only by admins (append-only).
create policy audit_read on public.audit_log for select to authenticated
  using (public.app_role() = 'admin');

-- ---------------------------------------------------------------------------
-- Table privileges: signed-in users only, and only the operations the app uses.
-- RLS above still decides which rows each role can touch.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon;
grant usage on schema public to authenticated;
grant select on all tables in schema public to authenticated;
grant update (status, completed_on, note) on public.progress to authenticated;
grant update (share_with_mentor, updated_at) on public.consents to authenticated;
grant insert (student_id, mentor_id, field, reason) on public.overrides to authenticated;
