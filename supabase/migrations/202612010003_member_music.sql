begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dimension-tracks', 'dimension-tracks', false, 30000000, array['audio/mpeg']);

create or replace function public.dimension_my_profile()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('username', username, 'draft', draft, 'published', published is not null, 'publicAvatar', published->>'avatar', 'publicTrack', published->>'track')
  from dimension_private.member_profiles
  where owner_id = (select auth.uid()) and (select public.dimension_is_invited());
$$;

create or replace function public.dimension_save_profile(profile_username text, details jsonb, action text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  member_id uuid := auth.uid();
  handle text := lower(btrim(profile_username));
  saved_handle text;
  name text := btrim(coalesce(details->>'name', ''));
  bio text := btrim(coalesce(details->>'bio', ''));
  avatar text := nullif(details->>'avatar','');
  track text := nullif(details->>'track','');
  public_track text;
  links jsonb := coalesce(details->'links','[]'::jsonb);
  link jsonb;
  cleaned_links jsonb := '[]'::jsonb;
  cleaned jsonb;
  public_avatar text;
  visible boolean;
begin
  if member_id is null or not public.dimension_is_invited() then
    raise exception 'An active invitation is required.' using errcode = '42501';
  end if;
  if action is null or action not in ('draft','publish','unpublish') then
    raise exception 'Choose a valid save action.' using errcode = '22023';
  end if;
  if action = 'unpublish' then
    update dimension_private.member_profiles set published = null where owner_id = member_id;
    return public.dimension_my_profile();
  end if;
  if handle is null or handle !~ '^[a-z0-9][a-z0-9_-]{2,23}$' or handle = 'dimension' then
    raise exception 'Choose an available username with 3–24 letters, numbers, hyphens, or underscores.' using errcode = '22023';
  end if;
  if char_length(name) not between 1 and 64 or char_length(bio) > 1200 then
    raise exception 'Enter a display name and keep your bio under 1,201 characters.' using errcode = '22023';
  end if;
  if jsonb_typeof(links) <> 'array' or jsonb_array_length(links) > 3 then
    raise exception 'Add up to three social links.' using errcode = '22023';
  end if;
  for link in select value from jsonb_array_elements(links) loop
    if coalesce(char_length(btrim(link->>'label')),0) not between 1 and 24
      or coalesce(char_length(link->>'url'),0) not between 9 and 350
      or (link->>'url') !~ '^https://[^[:space:]/]+'
    then raise exception 'Use a label and an HTTPS URL for each social link.' using errcode = '22023'; end if;
    cleaned_links := cleaned_links || jsonb_build_array(jsonb_build_object(
      'label', btrim(link->>'label'), 'url', link->>'url'
    ));
  end loop;
  if avatar is not null and not exists (
    select 1 from storage.objects
    where bucket_id = 'dimension-avatars' and storage.objects.name = avatar
      and owner_id = member_id::text
  ) then
    raise exception 'Use a photo uploaded by this account.' using errcode = '22023';
  end if;
  if track is not null and not exists (
    select 1 from storage.objects where bucket_id = 'dimension-tracks'
      and storage.objects.name = track and owner_id = member_id::text
  ) then
    raise exception 'Use an MP3 uploaded by this account.' using errcode = '22023';
  end if;
  cleaned := jsonb_build_object('name',name,'bio',bio,'avatar',avatar,'links',cleaned_links,'track',track);
  insert into dimension_private.member_profiles as current_profile (owner_id,username,draft,published)
  values (member_id, handle, cleaned, case when action = 'publish' then cleaned end)
  on conflict (owner_id) do update
  set draft = excluded.draft,
      published = case when action = 'publish' then excluded.draft else current_profile.published end
  where current_profile.username = excluded.username
  returning username, published is not null, published->>'avatar', published->>'track' into saved_handle, visible, public_avatar, public_track;
  if saved_handle is null then
    raise exception 'Your profile username is fixed after the first save.' using errcode = '22023';
  end if;
  return jsonb_build_object('username',saved_handle,'draft',cleaned,'published',visible,'publicAvatar',public_avatar,'publicTrack',public_track);
end;
$$;

create index member_profiles_published_track on dimension_private.member_profiles ((published->>'track'));

create function public.dimension_track_is_published(object_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from dimension_private.member_profiles where published->>'track' = object_path);
$$;

create function public.dimension_track_in_use(object_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from dimension_private.member_profiles
    where owner_id = (select auth.uid()) and (published->>'track' = object_path or draft->>'track' = object_path)
  );
$$;

revoke all on function public.dimension_track_is_published(text), public.dimension_track_in_use(text) from public, anon, authenticated;
grant execute on function public.dimension_track_is_published(text) to anon, authenticated;
grant execute on function public.dimension_track_in_use(text) to authenticated;

create policy dimension_track_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'dimension-tracks' and (select public.dimension_is_invited())
  and owner_id = (select auth.uid())::text and name ~ '^[0-9a-f-]{36}[.]mp3$'
);
create policy dimension_track_owner_read on storage.objects for select to authenticated using (
  bucket_id = 'dimension-tracks' and owner_id = (select auth.uid())::text
  and (select public.dimension_is_invited())
);
create policy dimension_track_visitor_read on storage.objects for select to anon, authenticated using (
  bucket_id = 'dimension-tracks' and storage.allow_only_operation('object.sign')
  and public.dimension_track_is_published(name)
);
create policy dimension_track_owner_delete on storage.objects for delete to authenticated using (
  bucket_id = 'dimension-tracks' and owner_id = (select auth.uid())::text
  and (select public.dimension_is_invited()) and not public.dimension_track_in_use(name)
);

commit;
