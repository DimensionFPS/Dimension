begin;

create function dimension_private.clean_profile_controls(details jsonb)
returns jsonb language plpgsql immutable set search_path = ''
as $$
declare
  entry_background text := details->>'entryBackground';
  opening_animation text := details->>'openingAnimation';
  section_icon_color text := details->>'sectionIconColor';
  cleaned jsonb;
  glow_part text;
  glow_setting jsonb;
  glow_intensity numeric;
  clean_glows jsonb := '{}'::jsonb;
  typing_speed numeric;
  cursor_config jsonb := details->'cursorSettings';
  profile_layout jsonb := details->'profileLayout';
  profile_border jsonb := details->'profileBorder';
  border_width numeric;
  layout_button text;
  layout_position jsonb;
  layout_axis text;
  layout_coordinate numeric;
  clean_layout jsonb;
begin
  cleaned := '{}'::jsonb;
  if details ? 'entryBackground' and (
    jsonb_typeof(details->'entryBackground') is distinct from 'string'
    or entry_background !~ '^#[0-9A-Fa-f]{6}$'
  ) then
    raise exception 'Choose a valid entry screen color.' using errcode = '22023';
  end if;
  if details ? 'nameParticles' and (jsonb_typeof(details->'nameParticles') <> 'string'
    or details->>'nameParticles' not in ('none', 'sparkles', 'dots', 'hearts', 'embers')) then
    raise exception 'Choose a valid particle style.' using errcode = '22023';
  end if;
  if details ? 'profileBorder' then
    if jsonb_typeof(profile_border) is distinct from 'object'
      or jsonb_typeof(profile_border->'style') is distinct from 'string'
      or profile_border->>'style' not in ('none', 'solid', 'dashed', 'dotted')
      or jsonb_typeof(profile_border->'color') is distinct from 'string'
      or profile_border->>'color' !~ '^#[0-9A-Fa-f]{6}$'
      or jsonb_typeof(profile_border->'width') is distinct from 'number'
    then
      raise exception 'Choose a valid profile border style, color, and thickness.' using errcode = '22023';
    end if;
    border_width := (profile_border->>'width')::numeric;
    if border_width <> trunc(border_width) or border_width not between 1 and 8 then
      raise exception 'Choose a profile border thickness between 1 and 8 pixels.' using errcode = '22023';
    end if;
  end if;
  if details ? 'profileLayout' then
    if jsonb_typeof(profile_layout) is distinct from 'object'
      or jsonb_typeof(profile_layout->'badges') is distinct from 'string'
      or profile_layout->>'badges' not in ('above', 'below')
      or jsonb_typeof(profile_layout->'showInvite') is distinct from 'boolean'
      or (profile_layout ? 'showSections' and jsonb_typeof(profile_layout->'showSections') is distinct from 'boolean')
    then
      raise exception 'Choose valid profile layout settings.' using errcode = '22023';
    end if;
    clean_layout := jsonb_build_object('badges', profile_layout->'badges', 'showInvite', profile_layout->'showInvite',
      'showSections', coalesce(profile_layout->'showSections', 'true'::jsonb));
    foreach layout_button in array array['volume', 'invite', 'sections'] loop
      layout_position := nullif(profile_layout->layout_button, 'null'::jsonb);
      if layout_position is null then
        clean_layout := clean_layout || jsonb_build_object(layout_button, null);
        continue;
      end if;
      foreach layout_axis in array array['x', 'y'] loop
        if jsonb_typeof(layout_position->layout_axis) is distinct from 'number' then
          raise exception 'Choose a valid button position.' using errcode = '22023';
        end if;
        layout_coordinate := (layout_position->>layout_axis)::numeric;
        if layout_coordinate <> trunc(layout_coordinate) or layout_coordinate not between 0 and 100 then
          raise exception 'Choose a valid button position.' using errcode = '22023';
        end if;
      end loop;
      clean_layout := clean_layout || jsonb_build_object(layout_button,
        jsonb_build_object('x', layout_position->'x', 'y', layout_position->'y'));
    end loop;
  end if;
  if details ? 'cursorSettings' and (
    jsonb_typeof(cursor_config) is distinct from 'object'
    or jsonb_typeof(cursor_config->'trail') is distinct from 'string'
    or cursor_config->>'trail' not in ('none', 'comet', 'sparkles', 'dots')
    or jsonb_typeof(cursor_config->'color') is distinct from 'string'
    or cursor_config->>'color' !~ '^#[0-9A-Fa-f]{6}$'
    or jsonb_typeof(cursor_config->'hotspot') is distinct from 'string'
    or cursor_config->>'hotspot' not in ('tip', 'center')
  ) then
    raise exception 'Choose a valid cursor trail, color, and click point.' using errcode = '22023';
  end if;
  if cursor_config->>'image' is not null and (
    jsonb_typeof(cursor_config->'image') is distinct from 'string'
    or length(cursor_config->>'image') > 6400
    or cursor_config->>'image' !~ '^data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAg[A-Za-z0-9+/]+={0,2}$'
  ) then
    raise exception 'Use a supported custom cursor image.' using errcode = '22023';
  end if;
  if details ? 'typingSpeed' then
    if jsonb_typeof(details->'typingSpeed') is distinct from 'number' then
      raise exception 'Choose a valid typing speed.' using errcode = '22023';
    end if;
    typing_speed := (details->>'typingSpeed')::numeric;
    if typing_speed <> trunc(typing_speed) or typing_speed not between 45 and 180 then
      raise exception 'Choose a valid typing speed.' using errcode = '22023';
    end if;
  end if;
  if details ? 'glows' then
    if jsonb_typeof(details->'glows') is distinct from 'object' then
      raise exception 'Choose valid profile glow settings.' using errcode = '22023';
    end if;
    for glow_part, glow_setting in select key, value from jsonb_each(details->'glows') loop
      if glow_part not in ('name', 'photo', 'badges', 'socials', 'sectionText', 'sectionPanels')
        or jsonb_typeof(glow_setting) is distinct from 'object'
        or jsonb_typeof(glow_setting->'color') is distinct from 'string'
        or glow_setting->>'color' !~ '^#[0-9A-Fa-f]{6}$'
        or jsonb_typeof(glow_setting->'intensity') is distinct from 'number'
      then
        raise exception 'Choose a valid glow color and intensity.' using errcode = '22023';
      end if;
      glow_intensity := (glow_setting->>'intensity')::numeric;
      if glow_intensity <> trunc(glow_intensity) or glow_intensity not between 0 and 100 then
        raise exception 'Choose a glow intensity between 0 and 100.' using errcode = '22023';
      end if;
      clean_glows := clean_glows || jsonb_build_object(glow_part,
        jsonb_build_object('color', lower(glow_setting->>'color'), 'intensity', glow_intensity));
    end loop;
  end if;
  if details ? 'nameGlow' and jsonb_typeof(details->'nameGlow') is distinct from 'boolean' then
    raise exception 'Choose whether to show a name glow.' using errcode = '22023';
  end if;
  if details ? 'nameEffect' and (jsonb_typeof(details->'nameEffect') <> 'string'
    or details->>'nameEffect' not in ('none', 'rainbow', 'particles', 'typing')) then
    raise exception 'Choose a valid name effect.' using errcode = '22023';
  end if;
  if details ? 'visualizerColor' and (
    jsonb_typeof(details->'visualizerColor') is distinct from 'string'
    or details->>'visualizerColor' !~ '^#[0-9A-Fa-f]{6}$'
  ) then
    raise exception 'Choose a valid audio visualizer color.' using errcode = '22023';
  end if;
  if details ? 'visualizerStyle' and (jsonb_typeof(details->'visualizerStyle') <> 'string'
    or details->>'visualizerStyle' not in ('bars', 'dots', 'waveform', 'pulse')) then
    raise exception 'Choose a valid ring style.' using errcode = '22023';
  end if;
  if details ? 'visualizerSensitivity' and (jsonb_typeof(details->'visualizerSensitivity') <> 'string'
    or details->>'visualizerSensitivity' not in ('balanced', 'low', 'high')) then
    raise exception 'Choose a valid sensitivity.' using errcode = '22023';
  end if;
  if details ? 'audioVisualizer' and jsonb_typeof(details->'audioVisualizer') is distinct from 'boolean' then
    raise exception 'Choose whether to show the audio visualizer.' using errcode = '22023';
  end if;
  if details ? 'openingAnimation' and (
    jsonb_typeof(details->'openingAnimation') is distinct from 'string'
    or opening_animation not in ('fade','zoom','slide','slide-down','slide-left','curtain','iris','kon','none')
  ) then
    raise exception 'Choose a valid opening animation.' using errcode = '22023';
  end if;
  if details ? 'sectionIconColor' and (
    jsonb_typeof(details->'sectionIconColor') is distinct from 'string'
    or section_icon_color !~ '^#[0-9A-Fa-f]{6}$'
  ) then
    raise exception 'Choose a valid section icon color.' using errcode = '22023';
  end if;
  if entry_background is not null then
    cleaned := cleaned || jsonb_build_object('entryBackground', lower(entry_background));
  end if;

  if details ? 'nameParticles' then
    cleaned := cleaned || jsonb_build_object('nameParticles', details->'nameParticles');
  end if;
  if border_width is not null then
    cleaned := cleaned || jsonb_build_object('profileBorder', jsonb_build_object(
      'style', profile_border->>'style', 'color', lower(profile_border->>'color'), 'width', border_width
    ));
  end if;
  if clean_layout is not null then
    cleaned := cleaned || jsonb_build_object('profileLayout', clean_layout);
  end if;
  if details ? 'cursorSettings' then
    cleaned := cleaned || jsonb_build_object('cursorSettings', jsonb_build_object(
      'trail', cursor_config->>'trail', 'color', lower(cursor_config->>'color'),
      'hotspot', cursor_config->>'hotspot', 'image', cursor_config->>'image'
    ));
  end if;
  if typing_speed is not null then
    cleaned := cleaned || jsonb_build_object('typingSpeed', typing_speed);
  end if;
  if details ? 'glows' then
    cleaned := cleaned || jsonb_build_object('glows', clean_glows);
  end if;
  if details ? 'nameGlow' then
    cleaned := cleaned || jsonb_build_object('nameGlow', details->'nameGlow');
  end if;
  if details ? 'nameEffect' then
    cleaned := cleaned || jsonb_build_object('nameEffect', details->'nameEffect');
  end if;
  if details ? 'visualizerColor' then
    cleaned := cleaned || jsonb_build_object('visualizerColor', lower(details->>'visualizerColor'));
  end if;
  if details ? 'visualizerStyle' then
    cleaned := cleaned || jsonb_build_object('visualizerStyle', details->'visualizerStyle');
  end if;
  if details ? 'visualizerSensitivity' then
    cleaned := cleaned || jsonb_build_object('visualizerSensitivity', details->'visualizerSensitivity');
  end if;
  if details ? 'audioVisualizer' then
    cleaned := cleaned || jsonb_build_object('audioVisualizer', details->'audioVisualizer');
  end if;
  if opening_animation is not null then
    cleaned := cleaned || jsonb_build_object('openingAnimation', opening_animation);
  end if;

  if section_icon_color is not null then
    cleaned := cleaned || jsonb_build_object('sectionIconColor', lower(section_icon_color));
  end if;

  return cleaned;
end;
$$;
revoke all on function dimension_private.clean_profile_controls(jsonb) from public, anon, authenticated;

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
    background_asset !~ ('^' || member_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](png|mp4)$')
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

create or replace function public.dimension_owner_profile(profile_username text, published_copy boolean)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  profile dimension_private.member_profiles%rowtype;
  source jsonb;
begin
  perform dimension_private.require_member_owner();
  select * into profile from dimension_private.member_profiles where username = profile_username;
  source := case when published_copy then profile.published else profile.draft end;
  if source is null then
    return null;
  end if;
  return source || dimension_private.profile_badges(profile.owner_id) || jsonb_build_object(
    'memberId', profile.owner_id,
    'connections', coalesce((
      select jsonb_object_agg(platform, profile_url)
        from dimension_private.social_connections where owner_id = profile.owner_id
    ), '{}'::jsonb),
    'draftBackground', profile.draft->>'background',
    'publicBackground', profile.published->>'background',
    'version', md5(source::text)
  );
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
        if asset_path !~ ('^' || target_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](png|mp4)$') then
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

create function public.dimension_can_read_assigned_media(asset_kind text, asset_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select asset_kind in ('avatar', 'track') and (select public.dimension_is_invited()) and exists (
    select 1 from dimension_private.member_profiles
    where (owner_id = (select auth.uid()) or (select public.dimension_is_owner()))
      and (draft->>asset_kind = asset_path or published->>asset_kind = asset_path)
  );
$$;
revoke all on function public.dimension_can_read_assigned_media(text, text) from public, anon, authenticated;
grant execute on function public.dimension_can_read_assigned_media(text, text) to authenticated;

create policy dimension_profile_assigned_media_read on storage.objects for select to authenticated
using (
  (bucket_id = 'dimension-avatars' and public.dimension_can_read_assigned_media('avatar', name))
  or (bucket_id = 'dimension-tracks' and storage.allow_only_operation('object.sign')
    and public.dimension_can_read_assigned_media('track', name))
);

create or replace function public.dimension_avatar_in_use(object_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from dimension_private.member_profiles
    where (owner_id = (select auth.uid()) or (select public.dimension_is_owner()))
      and (published->>'avatar' = object_path or draft->>'avatar' = object_path)
  );
$$;

create or replace function public.dimension_track_in_use(object_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from dimension_private.member_profiles
    where (owner_id = (select auth.uid()) or (select public.dimension_is_owner()))
      and (published->>'track' = object_path or draft->>'track' = object_path)
  );
$$;

commit;
