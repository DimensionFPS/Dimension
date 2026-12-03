begin;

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
  background_asset text := details->>'background';
  public_background text;
  links jsonb := coalesce(details->'links','[]'::jsonb);
  link jsonb;
  cleaned_links jsonb := '[]'::jsonb;
  cleaned_sections jsonb;
  cleaned_custom_links jsonb;
  cleaned jsonb;
  previous_draft jsonb;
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
  cleaned_sections := dimension_private.clean_profile_sections(details->'sections');
  cleaned_custom_links := dimension_private.clean_profile_links(details->'customLinks', 8);
  select draft into previous_draft from dimension_private.member_profiles
    where owner_id = member_id for update;
  if avatar is not null and avatar is distinct from previous_draft->>'avatar' and not exists (
    select 1 from storage.objects
    where bucket_id = 'dimension-avatars' and storage.objects.name = avatar
      and owner_id = member_id::text
  ) then
    raise exception 'Use a photo uploaded by this account.' using errcode = '22023';
  end if;
  if track is not null and track is distinct from previous_draft->>'track' and not exists (
    select 1 from storage.objects where bucket_id = 'dimension-tracks'
      and storage.objects.name = track and owner_id = member_id::text
  ) then
    raise exception 'Use an MP3 uploaded by this account.' using errcode = '22023';
  end if;
  if background_asset is not null and (
    jsonb_typeof(details->'background') <> 'string' or
    background_asset !~ ('^' || member_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](png|gif|mp4)$')
  ) then
    raise exception 'Use a background uploaded by this account.' using errcode = '22023';
  end if;
  cleaned := jsonb_build_object('name',name,'bio',bio,'avatar',avatar,'links',cleaned_links,'track',track);
  if details ? 'background' then
    cleaned := cleaned || jsonb_build_object('background', background_asset);
  end if;
  if cleaned_sections is not null then
    cleaned := cleaned || jsonb_build_object('sections', cleaned_sections);
  end if;
  if cleaned_custom_links is not null then
    cleaned := cleaned || jsonb_build_object('customLinks', cleaned_custom_links);
  end if;
  cleaned := cleaned || dimension_private.clean_profile_controls(details);

  insert into dimension_private.member_profiles as current_profile (owner_id,username,draft,published)
  values (member_id, handle, cleaned, case when action = 'publish' then cleaned end)
  on conflict (owner_id) do update
  set (draft, published) = (
    select next_profile.draft,
      case when action = 'publish' then next_profile.draft else current_profile.published end
    from (
      select jsonb_strip_nulls(jsonb_build_object(
        'background', current_profile.draft->'background',
        'sections', current_profile.draft->'sections',
        'entryBackground', current_profile.draft->'entryBackground',
        'openingAnimation', current_profile.draft->'openingAnimation',
        'nameParticles', current_profile.draft->'nameParticles',
        'nameGlow', current_profile.draft->'nameGlow',
        'typingSpeed', current_profile.draft->'typingSpeed',
        'cursorSettings', current_profile.draft->'cursorSettings',
        'profileLayout', current_profile.draft->'profileLayout',
        'profileBorder', current_profile.draft->'profileBorder',
        'glows', current_profile.draft->'glows',
        'nameEffect', current_profile.draft->'nameEffect',
        'visualizerColor', current_profile.draft->'visualizerColor',
        'visualizerStyle', current_profile.draft->'visualizerStyle',
        'visualizerSensitivity', current_profile.draft->'visualizerSensitivity',
        'audioVisualizer', current_profile.draft->'audioVisualizer',
        'sectionIconColor', current_profile.draft->'sectionIconColor',
        'customLinks', current_profile.draft->'customLinks'
      )) || excluded.draft as draft
    ) next_profile
  )
  where current_profile.username = excluded.username
  returning username, draft, published is not null, published->>'avatar', published->>'track', published->>'background'
  into saved_handle, cleaned, visible, public_avatar, public_track, public_background;
  if saved_handle is null then
    raise exception 'Your profile username is fixed after the first save.' using errcode = '22023';
  end if;
  return jsonb_build_object('username',saved_handle,'draft',cleaned,'published',visible,'publicAvatar',public_avatar,'publicTrack',public_track,'publicBackground',public_background);
end;
$$;

create or replace function public.dimension_owner_save_profile(
  profile_username text, published_copy boolean, expected_version text, details jsonb
)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  target_id uuid;
  asset_kind text;
  asset_path text;
  current_copy jsonb;
  next_copy jsonb;
  display_name text := btrim(details->>'name');
  profile_bio text := btrim(coalesce(details->>'bio', ''));
begin
  perform dimension_private.require_member_owner();
  if jsonb_typeof(details->'name') is distinct from 'string'
    or char_length(display_name) not between 1 and 64 or char_length(profile_bio) > 1200
    or (details ? 'bio' and jsonb_typeof(details->'bio') is distinct from 'string')
    or (details ? 'sections' and jsonb_typeof(details->'sections') is distinct from 'array')
    or (details ? 'customLinks' and jsonb_typeof(details->'customLinks') is distinct from 'array')
    or published_copy is null then
    raise exception 'Check the display name, bio, sections, and links.' using errcode = '22023';
  end if;

  select owner_id, case when published_copy then published else draft end into target_id, current_copy
    from dimension_private.member_profiles where username = profile_username for update;
  if current_copy is null or expected_version is distinct from md5(current_copy::text) then
    raise exception 'This profile changed. Reopen it to load the latest version.' using errcode = '40001';
  end if;

  next_copy := current_copy || jsonb_build_object('name', display_name)
    || dimension_private.clean_profile_controls(details);
  if details ? 'bio' then
    next_copy := next_copy || jsonb_build_object('bio', profile_bio);
  end if;

  foreach asset_kind in array array['avatar', 'track', 'background'] loop
    if not (details ? asset_kind) then continue; end if;
    asset_path := details->>asset_kind;
    if asset_path is not null then
      if jsonb_typeof(details->asset_kind) is distinct from 'string' then
        raise exception 'Choose a valid media file.' using errcode = '22023';
      end if;
      if asset_kind = 'background' then
        if asset_path !~ ('^' || target_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](png|gif|mp4)$') then
          raise exception 'Upload the background for this member first.' using errcode = '22023';
        end if;
      elsif asset_path is distinct from current_copy->>asset_kind and not exists (
        select 1 from storage.objects
          where bucket_id = case asset_kind when 'avatar' then 'dimension-avatars' else 'dimension-tracks' end
            and name = asset_path and owner_id = (select auth.uid())::text
      ) then
        raise exception 'Upload the media file before saving.' using errcode = '22023';
      end if;
    end if;
    next_copy := next_copy || jsonb_build_object(asset_kind, asset_path);
  end loop;
  if details ? 'sections' then
    next_copy := next_copy || jsonb_build_object('sections', dimension_private.clean_profile_sections(details->'sections'));
  end if;
  if details ? 'customLinks' then
    next_copy := next_copy || jsonb_build_object('customLinks', dimension_private.clean_profile_links(details->'customLinks', 8));
  end if;

  if published_copy then
    update dimension_private.member_profiles set published = next_copy where username = profile_username;
  else
    update dimension_private.member_profiles set draft = next_copy where username = profile_username;
  end if;
  return md5(next_copy::text);
end;
$$;

commit;
