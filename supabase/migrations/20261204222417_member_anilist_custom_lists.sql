begin;

create or replace function dimension_private.clean_profile_controls(details jsonb)
returns jsonb language plpgsql immutable set search_path = ''
as $$
declare
  control_color text;
  anilist jsonb := details->'anilist';
  anilist_username text;
  anilist_note text := btrim(details->>'anilistNote', E' \n\r\t');
  anilist_appearance jsonb := details->'anilistAppearance';
  anilist_custom_list text := btrim(details->>'anilistCustomList', E' \n\r\t');
  anilist_title_colors jsonb := details->'anilistTitleColors';
  anilist_opacity numeric;
  anilist_blur numeric;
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
  if details ? 'anilist' then
    anilist_username := btrim(anilist->>'username');
    if jsonb_typeof(anilist) is distinct from 'object'
      or jsonb_typeof(anilist->'enabled') is distinct from 'boolean'
      or jsonb_typeof(anilist->'username') is distinct from 'string'
      or (anilist_username = '' and anilist->'enabled' = 'true'::jsonb)
      or (anilist_username <> '' and anilist_username !~ '^[0-9A-Za-z_-]{2,40}$')
    then
      raise exception 'Enter a valid AniList username.' using errcode = '22023';
    end if;
    cleaned := cleaned || jsonb_build_object('anilist', jsonb_build_object(
      'enabled', anilist->'enabled', 'username', anilist_username
    ));
  end if;
  if details ? 'anilistNote' then
    if jsonb_typeof(details->'anilistNote') is distinct from 'string'
      or char_length(anilist_note) > 500
    then
      raise exception 'Keep the AniList note to 500 characters or fewer.' using errcode = '22023';
    end if;
    cleaned := cleaned || jsonb_build_object('anilistNote', anilist_note);
  end if;
  if details ? 'anilistStatus' then
    if jsonb_typeof(details->'anilistStatus') is distinct from 'string'
      or details->>'anilistStatus' not in ('ALL', 'CURRENT', 'COMPLETED', 'PLANNING', 'PAUSED', 'DROPPED', 'CUSTOM')
    then
      raise exception 'Choose a valid AniList status.' using errcode = '22023';
    end if;
    cleaned := cleaned || jsonb_build_object('anilistStatus', details->'anilistStatus');
  end if;
  if details ? 'anilistCustomList' then
    if jsonb_typeof(details->'anilistCustomList') is distinct from 'string'
      or char_length(anilist_custom_list) > 100 or anilist_custom_list ~ '[[:cntrl:]]'
    then
      raise exception 'Enter a valid AniList custom list name.' using errcode = '22023';
    end if;
    cleaned := cleaned || jsonb_build_object('anilistCustomList', anilist_custom_list);
  end if;
  if details->>'anilistStatus' = 'CUSTOM' and coalesce(anilist_custom_list, '') = '' then
    raise exception 'Enter the name of an AniList custom list.' using errcode = '22023';
  end if;
  if details ? 'anilistTitleColors' then
    if jsonb_typeof(anilist_title_colors) is distinct from 'object'
      or jsonb_typeof(anilist_title_colors->'background') is distinct from 'string'
      or jsonb_typeof(anilist_title_colors->'text') is distinct from 'string'
      or anilist_title_colors->>'background' !~ '^#[0-9A-Fa-f]{6}$'
      or anilist_title_colors->>'text' !~ '^#[0-9A-Fa-f]{6}$'
    then
      raise exception 'Choose valid AniList card colors.' using errcode = '22023';
    end if;
    cleaned := cleaned || jsonb_build_object('anilistTitleColors', jsonb_build_object(
      'background', lower(anilist_title_colors->>'background'), 'text', lower(anilist_title_colors->>'text')
    ));
  end if;
  if details ? 'anilistAppearance' then
    if jsonb_typeof(anilist_appearance) is distinct from 'object'
      or jsonb_typeof(anilist_appearance->'color') is distinct from 'string'
      or anilist_appearance->>'color' !~ '^#[0-9A-Fa-f]{6}$'
      or jsonb_typeof(anilist_appearance->'opacity') is distinct from 'number'
      or jsonb_typeof(anilist_appearance->'blur') is distinct from 'number'
    then
      raise exception 'Choose valid AniList panel settings.' using errcode = '22023';
    end if;
    anilist_opacity := (anilist_appearance->>'opacity')::numeric;
    anilist_blur := (anilist_appearance->>'blur')::numeric;
    if anilist_opacity <> trunc(anilist_opacity) or anilist_opacity not between 0 and 100
      or anilist_blur <> trunc(anilist_blur) or anilist_blur not between 0 and 24
    then
      raise exception 'Choose valid AniList panel opacity and blur.' using errcode = '22023';
    end if;
    cleaned := cleaned || jsonb_build_object('anilistAppearance', jsonb_build_object(
      'color', lower(anilist_appearance->>'color'), 'opacity', anilist_opacity, 'blur', anilist_blur
    ));
  end if;
  if details ? 'emberColor' and (
    jsonb_typeof(details->'emberColor') is distinct from 'string'
    or details->>'emberColor' !~ '^#[0-9A-Fa-f]{6}$'
  ) then
    raise exception 'Choose a valid ember color.' using errcode = '22023';
  end if;
  if details ? 'backgroundEffect' and (
    jsonb_typeof(details->'backgroundEffect') is distinct from 'string'
    or details->>'backgroundEffect' not in ('none', 'rain', 'snow', 'storm', 'fog', 'fireflies', 'stars')
  ) then
    raise exception 'Choose a valid background effect.' using errcode = '22023';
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
  foreach control_color in array array['navigationTextColor', 'audioButtonColor', 'audioButtonTextColor'] loop
    if not (details ? control_color) then continue; end if;
    if jsonb_typeof(details->control_color) not in ('string', 'null')
      or (details->>control_color) !~ '^#[0-9A-Fa-f]{6}$'
    then
      raise exception 'Choose a valid control color.' using errcode = '22023';
    end if;
    cleaned := cleaned || jsonb_build_object(control_color, lower(details->>control_color));
  end loop;
  if details ? 'navigationColor' and (
    jsonb_typeof(details->'navigationColor') is distinct from 'string'
    or details->>'navigationColor' !~ '^#[0-9A-Fa-f]{6}$'
  ) then
    raise exception 'Choose a valid navigation bar color.' using errcode = '22023';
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

  if details ? 'emberColor' then
    cleaned := cleaned || jsonb_build_object('emberColor', lower(details->>'emberColor'));
  end if;
  if details ? 'backgroundEffect' then
    cleaned := cleaned || jsonb_build_object('backgroundEffect', details->'backgroundEffect');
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
  if details ? 'navigationColor' then
    cleaned := cleaned || jsonb_build_object('navigationColor', lower(details->>'navigationColor'));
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
        'anilist', current_profile.draft->'anilist',
        'anilistNote', current_profile.draft->'anilistNote',
        'anilistStatus', current_profile.draft->'anilistStatus',
        'anilistCustomList', current_profile.draft->'anilistCustomList',
        'anilistTitleColors', current_profile.draft->'anilistTitleColors',
        'anilistAppearance', current_profile.draft->'anilistAppearance',
        'emberColor', current_profile.draft->'emberColor',
        'backgroundEffect', current_profile.draft->'backgroundEffect',
        'nameGlow', current_profile.draft->'nameGlow',
        'typingSpeed', current_profile.draft->'typingSpeed',
        'cursorSettings', current_profile.draft->'cursorSettings',
        'profileLayout', current_profile.draft->'profileLayout',
        'navigationColor', current_profile.draft->'navigationColor',
        'navigationTextColor', current_profile.draft->'navigationTextColor',
        'audioButtonColor', current_profile.draft->'audioButtonColor',
        'audioButtonTextColor', current_profile.draft->'audioButtonTextColor',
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

create or replace function public.dimension_public_profile(profile_username text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select ((case when profile.published->'anilist'->'enabled' = 'true'::jsonb
    then profile.published else profile.published - 'anilist' - 'anilistNote' - 'anilistCustomList' end) - 'links') || jsonb_build_object(
    'username', profile.username,
    'connections', coalesce((
      select jsonb_object_agg(platform, profile_url)
      from dimension_private.social_connections where owner_id = profile.owner_id
    ), '{}'::jsonb)
  ) || dimension_private.profile_badges(profile.owner_id)
  from dimension_private.member_profiles profile
  where profile.username = profile_username and profile.published is not null;
$$;

commit;
