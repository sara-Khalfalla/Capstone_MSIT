-- Residency Path Organizer: mentor / admin notes (Unit 4 revision)
-- Private notes about a student, kept separate from messages. Students never see
-- them. The assigned mentor and administrators can read and add notes; only the
-- author can mark their own follow-up as done.

create table public.mentor_notes (
  id          bigint generated always as identity primary key,
  student_id  text not null references public.students (student_id) on delete cascade,
  kind        text not null default 'note' check (kind in ('note', 'concern', 'follow_up')),
  body        text not null check (length(trim(body)) > 0 and length(body) <= 2000),
  resolved    boolean not null default false,
  created_by  uuid not null default auth.uid() references public.profiles (id),
  author_role text not null default coalesce(public.app_role(), 'admin'),
  created_at  timestamptz not null default now()
);
create index mentor_notes_student_idx on public.mentor_notes (student_id, created_at);

alter table public.mentor_notes enable row level security;

create policy notes_read on public.mentor_notes for select to authenticated
  using (public.app_role() = 'admin' or (public.app_role() = 'mentor' and public.mentor_assigned(student_id)));
create policy notes_insert on public.mentor_notes for insert to authenticated
  with check (
    created_by = auth.uid()
    and (public.app_role() = 'admin' or (public.app_role() = 'mentor' and public.mentor_assigned(student_id)))
  );
create policy notes_update on public.mentor_notes for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());

revoke all on public.mentor_notes from anon;
grant select on public.mentor_notes to authenticated;
grant insert (student_id, kind, body) on public.mentor_notes to authenticated;
grant update (resolved) on public.mentor_notes to authenticated;

-- Activity log entry when a note is added (the note text itself is not copied).
create or replace function public.audit_note() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    insert into public.audit_log (actor_id, actor_role, action, target, detail)
    values (auth.uid(), public.app_role(), 'note.' || new.kind, new.student_id, null);
  end if;
  return new;
end;
$$;
create trigger mentor_notes_audit after insert on public.mentor_notes
  for each row execute function public.audit_note();
