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
  photo jsonb;
  photo_axis text;
  photo_value numeric;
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
      raise exception 'Each section needs a title and text, links, or a photo.' using errcode = '22023';
    end if;
    section_title := regexp_replace(section_item->>'title', '^[[:space:]]+|[[:space:]]+$', '', 'g');
    section_body := regexp_replace(section_item->>'body', '^[[:space:]]+|[[:space:]]+$', '', 'g');
    if char_length(section_title) not between 1 and 60 or char_length(section_body) > 1200 then
      raise exception 'Use a title of 1–60 characters and up to 1,200 characters of text for each section.' using errcode = '22023';
    end if;

    section_links := coalesce(section_item->'links', '[]'::jsonb);
    cleaned_section_links := dimension_private.clean_profile_links(section_links, 4);

    cleaned_section := jsonb_build_object(
      'title', section_title, 'body', section_body, 'links', cleaned_section_links
    );
    if section_item ? 'photo' then
      photo := section_item->'photo';
      if jsonb_typeof(photo) is distinct from 'object'
        or jsonb_typeof(photo->'path') is distinct from 'string'
        or photo->>'path' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|png|webp|gif)$'
        or jsonb_typeof(photo->'alt') is distinct from 'string'
        or char_length(photo->>'alt') > 160
      then
        raise exception 'Choose a valid section photo.' using errcode = '22023';
      end if;
      foreach photo_axis in array array['x', 'y'] loop
        if jsonb_typeof(photo->photo_axis) is distinct from 'number' then
          raise exception 'Choose a valid section photo placement.' using errcode = '22023';
        end if;
        photo_value := (photo->>photo_axis)::numeric;
        if photo_value <> trunc(photo_value) or photo_value not between 0 and 100 then
          raise exception 'Choose a valid section photo placement.' using errcode = '22023';
        end if;
      end loop;
      cleaned_section := cleaned_section || jsonb_build_object('photo', jsonb_build_object(
        'path', photo->'path', 'alt', btrim(photo->>'alt'), 'x', photo->'x', 'y', photo->'y'
      ));
    elsif section_body = '' and section_links = '[]'::jsonb then
      raise exception 'Add text, a link, or a photo to each section.' using errcode = '22023';
    end if;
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
      if appearance ? 'textColor' and (
        jsonb_typeof(appearance->'textColor') is distinct from 'string'
        or appearance->>'textColor' !~ '^#[0-9A-Fa-f]{6}$'
      ) then
        raise exception 'Choose a valid profile section text color.' using errcode = '22023';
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
      if appearance ? 'textColor' then
        cleaned_section := jsonb_set(cleaned_section, '{appearance,textColor}', to_jsonb(lower(appearance->>'textColor')));
      end if;
    end if;
    cleaned_sections := cleaned_sections || jsonb_build_array(cleaned_section);
  end loop;
  return cleaned_sections;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dimension-section-photos', 'dimension-section-photos', false, 5000000,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

create function dimension_private.check_section_photo_paths()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  path text;
begin
  for path in
    select distinct item->'photo'->>'path'
    from jsonb_array_elements(
      coalesce(new.draft->'sections', '[]'::jsonb) || coalesce(new.published->'sections', '[]'::jsonb)
    ) item where item ? 'photo'
    order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended(path, 42601));
    if split_part(path, '/', 1) is distinct from new.owner_id::text or not exists (
      select 1 from storage.objects where bucket_id = 'dimension-section-photos' and name = path
    ) then
      raise exception 'Upload the section photo for this profile before saving.' using errcode = '22023';
    end if;
  end loop;
  return new;
end;
$$;

revoke all on function dimension_private.check_section_photo_paths() from public, anon, authenticated;

create trigger dimension_check_section_photo_paths
before insert or update of draft, published on dimension_private.member_profiles
for each row execute function dimension_private.check_section_photo_paths();

create function dimension_private.section_photo_is_published(asset_path text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from dimension_private.member_profiles
    where owner_id = case when split_part(asset_path, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      then split_part(asset_path, '/', 1)::uuid end
      and published->'sections' @> jsonb_build_array(jsonb_build_object('photo', jsonb_build_object('path', asset_path)))
  );
$$;

create function dimension_private.section_photo_can_delete(asset_path text)
returns boolean language plpgsql volatile strict security definer set search_path = ''
as $$
declare
  profile_id text := split_part(asset_path, '/', 1);
  reference jsonb := jsonb_build_array(jsonb_build_object('photo', jsonb_build_object('path', asset_path)));
begin
  if profile_id !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    or not public.dimension_is_invited()
    or ((select auth.uid())::text is distinct from profile_id and not public.dimension_is_owner())
  then
    return false;
  end if;
  -- Coordinate deletion with concurrent profile saves for the same object.
  perform pg_advisory_xact_lock(hashtextextended(asset_path, 42601));
  return not exists (
    select 1 from dimension_private.member_profiles where owner_id = profile_id::uuid
      and (draft->'sections' @> reference or published->'sections' @> reference)
  );
end;
$$;

revoke all on function dimension_private.section_photo_is_published(text),
  dimension_private.section_photo_can_delete(text) from public, anon, authenticated;
grant execute on function dimension_private.section_photo_is_published(text) to anon, authenticated;
grant execute on function dimension_private.section_photo_can_delete(text) to authenticated;

create policy dimension_section_photo_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'dimension-section-photos'
  and name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.](jpg|png|webp|gif)$'
  and (select public.dimension_is_invited())
  and owner_id = (select auth.uid())::text
  and (split_part(name, '/', 1) = (select auth.uid())::text or (select public.dimension_is_owner()))
);

create policy dimension_section_photo_member_read on storage.objects for select to authenticated using (
  bucket_id = 'dimension-section-photos'
  and (select public.dimension_is_invited())
  and (split_part(name, '/', 1) = (select auth.uid())::text or (select public.dimension_is_owner()))
);

create policy dimension_section_photo_visitor_read on storage.objects for select to anon, authenticated using (
  bucket_id = 'dimension-section-photos'
  and storage.allow_any_operation(array['object.get_authenticated','object.get_authenticated_info'])
  and dimension_private.section_photo_is_published(name)
);

create policy dimension_section_photo_delete on storage.objects for delete to authenticated using (
  bucket_id = 'dimension-section-photos' and dimension_private.section_photo_can_delete(name)
);

commit;
