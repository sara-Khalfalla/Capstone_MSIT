-- Residency Path Organizer: profile photos (Unit 4 revision)
-- Each user can set or remove their own photo. Photos live in a Supabase
-- Storage bucket under a folder named after the user's id; only the owner can
-- write there. The bucket is public-read so the image URL works in <img> tags,
-- and paths contain the random user id, so they cannot be guessed.

alter table public.profiles add column if not exists avatar_path text;

-- Users may change only their own photo path (no other profile columns).
create policy profiles_self_update on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());
grant update (avatar_path) on public.profiles to authenticated;

-- Storage bucket and owner-only write policies (skipped where Storage is absent, e.g. tests).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('avatars', 'avatars', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
    on conflict (id) do nothing;

    execute $p$create policy avatars_owner_read on storage.objects for select to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy avatars_owner_insert on storage.objects for insert to authenticated
      with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy avatars_owner_update on storage.objects for update to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
    execute $p$create policy avatars_owner_delete on storage.objects for delete to authenticated
      using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)$p$;
  end if;
end;
$$;
