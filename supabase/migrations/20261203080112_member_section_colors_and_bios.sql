begin;

create or replace function dimension_private.clean_profile_sections(sections jsonb)
returns jsonb language plpgsql immutable strict set search_path = ''
as $$
declare
  section_item jsonb;
  section_title text;
  section_body text;
  section_links jsonb;
  cleaned_section_links jsonb;
  appearance jsonb;
  cleaned_section jsonb;
  setting text;
  setting_value numeric;
  cleaned_sections jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(sections) <> 'array' then
    raise exception 'Add up to nine profile sections.' using errcode = '22023';
  end if;
  if jsonb_array_length(sections) > 9 then
    raise exception 'Add up to nine profile sections.' using errcode = '22023';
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

    cleaned_section := jsonb_build_object(
      'title', section_title, 'body', section_body, 'links', cleaned_section_links
    );
    if section_item->>'kind' = 'about' then
      if cleaned_sections @> '[{"kind":"about"}]'::jsonb then
        raise exception 'Use one migrated About me section per profile.' using errcode = '22023';
      end if;
      cleaned_section := cleaned_section || '{"kind":"about"}'::jsonb;
    end if;
    if section_item ? 'appearance' then
      appearance := section_item->'appearance';
      if jsonb_typeof(appearance) is distinct from 'object'
        or jsonb_typeof(appearance->'font') is distinct from 'string'
        or appearance->>'font' not in ('system', 'rounded', 'serif', 'mono')
      then
        raise exception 'Choose a valid profile section font.' using errcode = '22023';
      end if;
      if appearance ? 'color' and (
        jsonb_typeof(appearance->'color') is distinct from 'string'
        or appearance->>'color' !~ '^#[0-9A-Fa-f]{6}$'
      ) then
        raise exception 'Choose a valid profile section color.' using errcode = '22023';
      end if;
      foreach setting in array array['opacity', 'width', 'blur'] loop
        if jsonb_typeof(appearance->setting) is distinct from 'number' then
          raise exception 'Choose a valid profile section opacity, width, and blur.' using errcode = '22023';
        end if;
        setting_value := (appearance->>setting)::numeric;
        if setting_value <> trunc(setting_value)
          or setting_value < (case when setting = 'width' then 50 else 0 end)
          or setting_value > (case when setting = 'blur' then 24 else 100 end)
        then
          raise exception 'Choose a valid profile section opacity, width, and blur.' using errcode = '22023';
        end if;
      end loop;
      cleaned_section := cleaned_section || jsonb_build_object('appearance', jsonb_build_object(
        'opacity', appearance->'opacity', 'width', appearance->'width', 'blur', appearance->'blur', 'font', appearance->'font'
      ));
      if appearance ? 'color' then
        cleaned_section := jsonb_set(cleaned_section, '{appearance,color}', to_jsonb(lower(appearance->>'color')));
      end if;
    end if;
    cleaned_sections := cleaned_sections || jsonb_build_array(cleaned_section);
  end loop;
  return cleaned_sections;
end;
$$;

create function dimension_private.move_profile_bio_to_section(profile jsonb)
returns jsonb language sql immutable strict set search_path = ''
as $$
  select case
    when not coalesce(profile->>'bio' ~ '[^[:space:]]', false) then profile
    else profile || jsonb_build_object(
      'bio', '',
      'sections', jsonb_build_array(jsonb_build_object(
        'title', 'About me', 'body', profile->>'bio', 'kind', 'about', 'links', '[]'::jsonb
      )) || case when jsonb_typeof(profile->'sections') = 'array' then profile->'sections' else '[]'::jsonb end
    )
  end;
$$;

update dimension_private.member_profiles
set draft = dimension_private.move_profile_bio_to_section(draft),
    published = dimension_private.move_profile_bio_to_section(published)
where draft->>'bio' ~ '[^[:space:]]'
   or published->>'bio' ~ '[^[:space:]]';

drop function dimension_private.move_profile_bio_to_section(jsonb);

commit;
