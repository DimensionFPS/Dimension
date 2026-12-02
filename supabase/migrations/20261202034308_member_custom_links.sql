begin;

create function dimension_private.clean_profile_links(links jsonb, max_links integer)
returns jsonb language plpgsql immutable strict set search_path = ''
as $$
declare
  section_link jsonb;
  link_label text;
  link_url text;
  link_port text;
  cleaned_links jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(links) <> 'array' then
    raise exception 'Use a list of HTTPS links.' using errcode = '22023';
  end if;
  if jsonb_array_length(links) > max_links then
    raise exception 'Add up to % links.', max_links using errcode = '22023';
  end if;

  for section_link in select value from jsonb_array_elements(links) loop
    if jsonb_typeof(section_link) <> 'object'
      or jsonb_typeof(section_link->'label') is distinct from 'string'
      or jsonb_typeof(section_link->'url') is distinct from 'string'
    then
      raise exception 'Use a label and an HTTPS URL for each link.' using errcode = '22023';
    end if;
    link_label := regexp_replace(section_link->>'label', '^[[:space:]]+|[[:space:]]+$', '', 'g');
    link_url := regexp_replace(section_link->>'url', '^[[:space:]]+|[[:space:]]+$', '', 'g');
    link_port := substring(link_url from '^https://[^:/?#]+:([0-9]{1,5})');
    if char_length(link_label) not between 1 and 40 or char_length(link_url) > 350
      or link_url !~ '^https://[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?([.][A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]]*)?$'
      or position(chr(92) in link_url) > 0
      or link_port::integer > 65535
    then
      raise exception 'Use a label up to 40 characters and a valid HTTPS URL up to 350 characters for each link.' using errcode = '22023';
    end if;
    cleaned_links := cleaned_links || jsonb_build_array(jsonb_build_object(
      'label', link_label, 'url', link_url
    ));
  end loop;
  return cleaned_links;
end;
$$;

revoke all on function dimension_private.clean_profile_links(jsonb,integer) from public, anon, authenticated;

create or replace function dimension_private.clean_profile_sections(sections jsonb)
returns jsonb language plpgsql immutable strict set search_path = ''
as $$
declare
  section_item jsonb;
  section_title text;
  section_body text;
  section_links jsonb;
  cleaned_section_links jsonb;
  cleaned_sections jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(sections) <> 'array' then
    raise exception 'Add up to eight profile sections.' using errcode = '22023';
  end if;
  if jsonb_array_length(sections) > 8 then
    raise exception 'Add up to eight profile sections.' using errcode = '22023';
  end if;

  for section_item in select value from jsonb_array_elements(sections) loop
    if jsonb_typeof(section_item) <> 'object'
      or jsonb_typeof(section_item->'title') is distinct from 'string'
      or jsonb_typeof(section_item->'body') is distinct from 'string'
    then
      raise exception 'Each section needs a title and text or links.' using errcode = '22023';
    end if;
    section_title := regexp_replace(section_item->>'title', '^[[:space:]]+|[[:space:]]+$', '', 'g');
    section_body := regexp_replace(section_item->>'body', '^[[:space:]]+|[[:space:]]+$', '', 'g');
    if char_length(section_title) not between 1 and 60 or char_length(section_body) > 1200 then
      raise exception 'Use a title of 1–60 characters and up to 1,200 characters of text for each section.' using errcode = '22023';
    end if;

    section_links := coalesce(section_item->'links', '[]'::jsonb);
    cleaned_section_links := dimension_private.clean_profile_links(section_links, 4);
    if section_body = '' and section_links = '[]'::jsonb then
      raise exception 'Add text or a link to each section.' using errcode = '22023';
    end if;

    cleaned_sections := cleaned_sections || jsonb_build_array(jsonb_build_object(
      'title', section_title, 'body', section_body, 'links', cleaned_section_links
    ));
  end loop;
  return cleaned_sections;
end;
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
  cleaned_sections jsonb;
  cleaned_custom_links jsonb;
  entry_background text := details->>'entryBackground';
  opening_animation text := details->>'openingAnimation';
  section_icon_color text := details->>'sectionIconColor';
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
  cleaned_sections := dimension_private.clean_profile_sections(details->'sections');
  cleaned_custom_links := dimension_private.clean_profile_links(details->'customLinks', 8);
  if details ? 'entryBackground' and (
    jsonb_typeof(details->'entryBackground') is distinct from 'string'
    or entry_background !~ '^#[0-9A-Fa-f]{6}$'
  ) then
    raise exception 'Choose a valid entry screen color.' using errcode = '22023';
  end if;
  if details ? 'openingAnimation' and (
    jsonb_typeof(details->'openingAnimation') is distinct from 'string'
    or opening_animation not in ('fade','zoom','slide','none')
  ) then
    raise exception 'Choose a valid opening animation.' using errcode = '22023';
  end if;
  if details ? 'sectionIconColor' and (
    jsonb_typeof(details->'sectionIconColor') is distinct from 'string'
    or section_icon_color !~ '^#[0-9A-Fa-f]{6}$'
  ) then
    raise exception 'Choose a valid section icon color.' using errcode = '22023';
  end if;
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
  if cleaned_sections is not null then
    cleaned := cleaned || jsonb_build_object('sections', cleaned_sections);
  end if;
  if cleaned_custom_links is not null then
    cleaned := cleaned || jsonb_build_object('customLinks', cleaned_custom_links);
  end if;
  if entry_background is not null then
    cleaned := cleaned || jsonb_build_object('entryBackground', lower(entry_background));
  end if;

  if opening_animation is not null then
    cleaned := cleaned || jsonb_build_object('openingAnimation', opening_animation);
  end if;

  if section_icon_color is not null then
    cleaned := cleaned || jsonb_build_object('sectionIconColor', lower(section_icon_color));
  end if;

  insert into dimension_private.member_profiles as current_profile (owner_id,username,draft,published)
  values (member_id, handle, cleaned, case when action = 'publish' then cleaned end)
  on conflict (owner_id) do update
  set (draft, published) = (
    select next_profile.draft,
      case when action = 'publish' then next_profile.draft else current_profile.published end
    from (
      select jsonb_strip_nulls(jsonb_build_object(
        'sections', current_profile.draft->'sections',
        'entryBackground', current_profile.draft->'entryBackground',
        'openingAnimation', current_profile.draft->'openingAnimation',
        'sectionIconColor', current_profile.draft->'sectionIconColor',
        'customLinks', current_profile.draft->'customLinks'
      )) || excluded.draft as draft
    ) next_profile
  )
  where current_profile.username = excluded.username
  returning username, draft, published is not null, published->>'avatar', published->>'track'
  into saved_handle, cleaned, visible, public_avatar, public_track;
  if saved_handle is null then
    raise exception 'Your profile username is fixed after the first save.' using errcode = '22023';
  end if;
  return jsonb_build_object('username',saved_handle,'draft',cleaned,'published',visible,'publicAvatar',public_avatar,'publicTrack',public_track);
end;
$$;

commit;
