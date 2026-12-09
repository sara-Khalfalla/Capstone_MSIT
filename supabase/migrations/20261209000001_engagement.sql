-- Residency Path Organizer: engagement features (Unit 4 revision)
--   * Match outcome reporting with SOAP status (student writes, mentor/admin read)
--   * Student-mentor messages and meeting requests
--   * Readable activity log (sign-ins and updates) and admin summaries
-- Admins see contact counts and dates, never message text (data minimization).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.match_outcomes (
  student_id          text primary key references public.students (student_id) on delete cascade,
  status              text not null check (status in ('matched', 'partially_matched', 'unmatched')),
  program             text,
  specialty           text,
  soap_participating  boolean not null default false,
  note                text,
  updated_at          timestamptz not null default now()
);

create table public.messages (
  id              bigint generated always as identity primary key,
  student_id      text not null references public.students (student_id) on delete cascade,
  mentor_id       text not null references public.mentors (mentor_id) on delete cascade,
  sender_role     text not null check (sender_role in ('student', 'mentor')),
  kind            text not null default 'message' check (kind in ('message', 'urgent', 'meeting_request')),
  body            text not null check (length(trim(body)) > 0 and length(body) <= 2000),
  meeting_at      timestamptz,
  meeting_status  text check (meeting_status in ('requested', 'confirmed', 'held', 'missed')),
  created_by      uuid references public.profiles (id) default auth.uid(),
  created_at      timestamptz not null default now(),
  read_at         timestamptz,
  check ((kind = 'meeting_request') = (meeting_at is not null))
);

create index messages_thread_idx on public.messages (student_id, mentor_id, created_at);

alter table public.audit_log add column if not exists actor_role text;
alter table public.audit_log add column if not exists detail text;

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

-- The mentor assigned to the signed-in student in the latest run.
create or replace function public.my_assigned_mentor() returns text
language sql stable security definer set search_path = public as $$
  select mentor_id from public.assignments
  where student_id = public.my_student_id() and run_id = public.latest_run()
$$;

-- True when the signed-in mentor is assigned to the student (consent not required:
-- consent governs progress sharing, not the mentoring relationship itself).
create or replace function public.mentor_assigned(p_student_id text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assignments
    where student_id = p_student_id and run_id = public.latest_run()
      and mentor_id = public.my_mentor_id()
  )
$$;

-- Names of the signed-in mentor's assigned students, so they can be contacted.
-- Returns identity and consent only; progress stays behind mentor_can_see().
create or replace function public.my_caseload_contacts()
returns table (student_id text, name text, shares_progress boolean)
language sql stable security definer set search_path = public as $$
  select s.student_id, s.name, coalesce(c.share_with_mentor, false)
  from public.assignments a
  join public.students s on s.student_id = a.student_id
  left join public.consents c on c.student_id = a.student_id
  where a.run_id = public.latest_run() and a.mentor_id = public.my_mentor_id()
  order by s.name
$$;

-- Activity log entry for a sign-in (called by the app after authentication).
create or replace function public.log_sign_in() returns void
language sql volatile security definer set search_path = public as $$
  insert into public.audit_log (actor_id, actor_role, action, target, detail)
  select auth.uid(), public.app_role(), 'auth.sign_in', coalesce(public.my_student_id(), public.my_mentor_id(), ''), null
  where auth.uid() is not null
$$;

-- Readable audit entries for updates made by signed-in users (seed data is skipped).
create or replace function public.audit_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_action text;
  v_detail text;
begin
  if auth.uid() is null then
    return new;
  end if;
  if tg_table_name = 'progress' then
    if new.status is not distinct from old.status and new.note is not distinct from old.note then
      return new;
    end if;
    v_action := case when new.status is distinct from old.status then 'progress.' || new.status else 'progress.note' end;
    v_detail := (select title from public.roadmap_steps where step_id = new.step_id);
  elsif tg_table_name = 'match_outcomes' then
    v_action := 'match.' || new.status;
    v_detail := concat_ws(' · ', new.specialty, new.program, case when new.soap_participating then 'in SOAP' end);
  elsif tg_table_name = 'consents' then
    v_action := case when new.share_with_mentor then 'consent.granted' else 'consent.withdrawn' end;
  elsif tg_table_name = 'messages' and tg_op = 'INSERT' then
    v_action := 'message.' || new.kind;
    v_detail := case when new.kind = 'meeting_request' then to_char(new.meeting_at at time zone 'UTC', 'Mon DD HH24:MI UTC') end;
  elsif tg_table_name = 'messages' then
    if new.meeting_status is not distinct from old.meeting_status then
      return new;
    end if;
    v_action := 'meeting.' || new.meeting_status;
  else
    return new;
  end if;
  insert into public.audit_log (actor_id, actor_role, action, target, detail)
  values (auth.uid(), public.app_role(), v_action, new.student_id, v_detail);
  return new;
end;
$$;

-- Replace the Unit 4 consent trigger with the readable version.
drop trigger if exists consents_audit on public.consents;
create trigger consents_audit after insert or update on public.consents
  for each row execute function public.audit_event();
create trigger progress_audit after update on public.progress
  for each row execute function public.audit_event();
create trigger match_outcomes_audit after insert or update on public.match_outcomes
  for each row execute function public.audit_event();
create trigger messages_audit after insert or update on public.messages
  for each row execute function public.audit_event();

-- Admin summary: who is assigned to whom, and whether they have been in contact.
create or replace function public.admin_engagement()
returns table (
  student_id text, student_name text, mentor_id text, mentor_name text,
  specialty_fit numeric, shares_progress boolean,
  messages_total int, urgent_open int, last_contact timestamptz,
  meetings_held int, meetings_missed int, meetings_upcoming int,
  match_status text
)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.app_role() is distinct from 'admin' then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
  select a.student_id, s.name, a.mentor_id, m.name, a.specialty_fit,
         coalesce(c.share_with_mentor, false),
         count(msg.id)::int,
         count(msg.id) filter (where msg.kind = 'urgent' and msg.read_at is null)::int,
         max(msg.created_at),
         count(msg.id) filter (where msg.meeting_status = 'held')::int,
         count(msg.id) filter (where msg.meeting_status = 'missed')::int,
         count(msg.id) filter (where msg.meeting_status in ('requested', 'confirmed') and msg.meeting_at > now())::int,
         mo.status
  from public.assignments a
  join public.students s on s.student_id = a.student_id
  join public.mentors m on m.mentor_id = a.mentor_id
  left join public.consents c on c.student_id = a.student_id
  left join public.messages msg on msg.student_id = a.student_id and msg.mentor_id = a.mentor_id
  left join public.match_outcomes mo on mo.student_id = a.student_id
  where a.run_id = public.latest_run()
  group by a.student_id, s.name, a.mentor_id, m.name, a.specialty_fit, c.share_with_mentor, mo.status;
end;
$$;

-- Admin summary: last sign-in and last update for every account.
create or replace function public.admin_user_activity()
returns table (user_id uuid, display_name text, role text, email text,
               last_sign_in timestamptz, last_update timestamptz, updates_30d int)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.app_role() is distinct from 'admin' then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
  select p.id, p.display_name, p.role, u.email::text, u.last_sign_in_at,
         max(l.created_at) filter (where l.action <> 'auth.sign_in'),
         (count(l.id) filter (where l.action <> 'auth.sign_in' and l.created_at > now() - interval '30 days'))::int
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.audit_log l on l.actor_id = p.id
  group by p.id, p.display_name, p.role, u.email, u.last_sign_in_at
  order by u.last_sign_in_at desc nulls last;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.match_outcomes enable row level security;
alter table public.messages enable row level security;

create policy match_read on public.match_outcomes for select to authenticated
  using (
    student_id = public.my_student_id()
    or public.app_role() = 'admin'
    or (public.app_role() = 'mentor' and public.mentor_can_see(student_id))
  );
create policy match_insert on public.match_outcomes for insert to authenticated
  with check (student_id = public.my_student_id());
create policy match_update on public.match_outcomes for update to authenticated
  using (student_id = public.my_student_id())
  with check (student_id = public.my_student_id());

-- Messages: only the two people in the thread. Admins get counts via admin_engagement().
create policy messages_read on public.messages for select to authenticated
  using (
    (student_id = public.my_student_id() and mentor_id = public.my_assigned_mentor())
    or (mentor_id = public.my_mentor_id() and public.mentor_assigned(student_id))
  );
create policy messages_student_send on public.messages for insert to authenticated
  with check (
    sender_role = 'student' and kind in ('message', 'urgent') and meeting_at is null
    and student_id = public.my_student_id() and mentor_id = public.my_assigned_mentor()
  );
create policy messages_mentor_send on public.messages for insert to authenticated
  with check (
    sender_role = 'mentor' and mentor_id = public.my_mentor_id() and public.mentor_assigned(student_id)
    and (kind = 'message' or (kind = 'meeting_request' and meeting_status = 'requested'))
  );
create policy messages_update on public.messages for update to authenticated
  using (
    (student_id = public.my_student_id() and mentor_id = public.my_assigned_mentor())
    or (mentor_id = public.my_mentor_id() and public.mentor_assigned(student_id))
  );

-- Audit log: admins read everything; each user can read their own entries.
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated
  using (public.app_role() = 'admin' or actor_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on public.match_outcomes, public.messages from anon;
grant select on public.match_outcomes, public.messages to authenticated;
grant insert (student_id, status, program, specialty, soap_participating, note, updated_at) on public.match_outcomes to authenticated;
grant update (status, program, specialty, soap_participating, note, updated_at) on public.match_outcomes to authenticated;
grant insert (student_id, mentor_id, sender_role, kind, body, meeting_at, meeting_status) on public.messages to authenticated;
grant update (meeting_status, read_at) on public.messages to authenticated;

revoke execute on function public.admin_engagement(), public.admin_user_activity(),
  public.my_caseload_contacts(), public.log_sign_in() from public, anon;
grant execute on function public.admin_engagement(), public.admin_user_activity(),
  public.my_caseload_contacts(), public.log_sign_in() to authenticated;
