begin;

alter table dimension_private.member_invite_keys
  add column id uuid not null unique default gen_random_uuid(),
  add column created_at timestamptz not null default now(),
  add column revoked_at timestamptz,
  add column label text check (char_length(label) <= 80),
  add column owner_setup boolean not null default false;

create table dimension_private.member_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null references auth.users(id) on delete cascade
);
alter table dimension_private.member_owner enable row level security;
revoke all on dimension_private.member_owner from public, anon, authenticated;

-- This function is for the project's SQL administrator only.
create function dimension_private.create_owner_setup_key()
returns text language plpgsql set search_path = ''
as $$
declare
  setup_key text := gen_random_uuid()::text;
begin
  perform pg_advisory_xact_lock(hashtext('vortex.owner.setup'));
  if exists (select 1 from dimension_private.member_owner)
    or exists (select 1 from auth.users where email = 'dimension@vortex.invalid') then
    raise exception 'The owner login already exists.';
  end if;

  update dimension_private.member_invite_keys set revoked_at = now()
    where owner_setup and redeemed_at is null and revoked_at is null;
  insert into dimension_private.member_invite_keys(key_hash, expires_at, owner_setup)
  values (dimension_private.invite_key_hash(setup_key), now() + interval '1 hour', true);
  return setup_key;
end;
$$;
revoke all on function dimension_private.create_owner_setup_key() from public, anon, authenticated;

create or replace function public.dimension_before_user_created(event jsonb)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case
    when event #>> '{user,app_metadata,provider}' = 'discord'
      and dimension_private.can_create_discord_account(event #>> '{user,user_metadata,sub}')
    then '{}'::jsonb
    when dimension_private.password_signup_enabled()
      and event #>> '{user,app_metadata,provider}' = 'email'
      and event #>> '{user,email}' ~ '^[a-z0-9][a-z0-9_-]{2,23}@vortex[.]invalid$'
      and exists (
        select 1 from dimension_private.member_invite_keys
        where key_hash = dimension_private.invite_key_hash(event #>> '{user,user_metadata,vortex_invite_key}')
          and owner_setup = ((event #>> '{user,email}') = 'dimension@vortex.invalid')
          and redeemed_at is null and revoked_at is null and expires_at > now()
      )
    then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'An active Vortex invite key is required.'
    ))
  end;
$$;

create or replace function dimension_private.claim_signup_invite()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.raw_app_meta_data->>'provider' = 'discord'
    and dimension_private.can_create_discord_account(new.raw_user_meta_data->>'sub') then
    return new;
  end if;

  if not dimension_private.password_signup_enabled()
    or new.raw_app_meta_data->>'provider' is distinct from 'email'
    or new.email is null or new.email !~ '^[a-z0-9][a-z0-9_-]{2,23}@vortex[.]invalid$'
    or coalesce(new.encrypted_password, '') = '' then
    raise exception 'Use a Vortex username and password to register.';
  end if;

  if new.email = 'dimension@vortex.invalid' then
    perform pg_advisory_xact_lock(hashtext('vortex.owner.setup'));
    if exists (select 1 from dimension_private.member_owner) then
      raise exception 'The owner login already exists.';
    end if;
  end if;

  update dimension_private.member_invite_keys
    set redeemed_at = now()
    where key_hash = dimension_private.invite_key_hash(new.raw_user_meta_data->>'vortex_invite_key')
      and owner_setup = (new.email = 'dimension@vortex.invalid')
      and redeemed_at is null and revoked_at is null and expires_at > now();
  if not found then
    raise exception 'An active Vortex invite key is required.';
  end if;

  new.raw_user_meta_data := new.raw_user_meta_data - 'vortex_invite_key';
  return new;
end;
$$;

create or replace function dimension_private.activate_member_account()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into dimension_private.member_accounts (user_id) values (new.id);
  if new.email = 'dimension@vortex.invalid' then
    insert into dimension_private.member_owner (user_id) values (new.id);
  end if;
  return null;
end;
$$;

create function dimension_private.reserve_owner_login()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from dimension_private.member_owner where user_id = old.id) then
    return new;
  end if;
  raise exception 'The dimension login is reserved.';
end;
$$;
revoke all on function dimension_private.reserve_owner_login() from public, anon, authenticated;

create trigger dimension_reserve_owner_login before update of email on auth.users
  for each row when (lower(new.email) = 'dimension@vortex.invalid' and new.email is distinct from old.email)
  execute function dimension_private.reserve_owner_login();

create function public.dimension_is_owner()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from dimension_private.member_owner owner
    where owner.user_id = (select auth.uid())
      and dimension_private.has_member_access(owner.user_id)
  );
$$;

create function dimension_private.require_member_owner()
returns void language plpgsql stable set search_path = ''
as $$
begin
  if not public.dimension_is_owner() then
    raise exception 'Owner access is required.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function dimension_private.require_member_owner() from public, anon, authenticated;

create function public.dimension_owner_create_key(key_label text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  new_key text := gen_random_uuid()::text;
begin
  perform dimension_private.require_member_owner();
  insert into dimension_private.member_invite_keys(key_hash, expires_at, label)
  values (dimension_private.invite_key_hash(new_key), now() + interval '7 days', nullif(btrim(key_label), ''));
  return new_key;
end;
$$;

create function public.dimension_owner_keys(start_at integer default 0)
returns table(id uuid, label text, created_at timestamptz, expires_at timestamptz, status text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform dimension_private.require_member_owner();
  return query
    select key.id, key.label, key.created_at, key.expires_at,
      case when key.redeemed_at is not null then 'Used'
        when key.revoked_at is not null then 'Revoked'
        when key.expires_at <= now() then 'Expired'
        else 'Active' end
    from dimension_private.member_invite_keys as key
    where not key.owner_setup
    order by key.created_at desc, key.id
    offset greatest(start_at, 0) limit 26;
end;
$$;

create function public.dimension_owner_revoke_key(key_id uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  perform dimension_private.require_member_owner();
  update dimension_private.member_invite_keys
    set revoked_at = now()
    where id = key_id and not owner_setup and redeemed_at is null
      and revoked_at is null and expires_at > now();
  return found;
end;
$$;

create function public.dimension_owner_profiles(search_text text, start_at integer default 0)
returns table(username text, name text, published boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform dimension_private.require_member_owner();
  return query
    select profile.username, profile.draft->>'name', profile.published is not null
      from dimension_private.member_profiles profile
      where strpos(profile.username, lower(btrim(coalesce(search_text, '')))) > 0
        or coalesce(btrim(search_text), '') = ''
      order by profile.username
      offset greatest(start_at, 0) limit 26;
end;
$$;

create function public.dimension_owner_profile(profile_username text, published_copy boolean)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  source jsonb;
begin
  perform dimension_private.require_member_owner();
  select case when published_copy then published else draft end into source
    from dimension_private.member_profiles where username = profile_username;
  if source is null then
    return null;
  end if;
  return jsonb_build_object(
    'name', source->>'name', 'bio', source->>'bio',
    'sections', source->'sections', 'customLinks', source->'customLinks',
    'version', md5(source::text)
  );
end;
$$;

create function public.dimension_owner_save_profile(
  profile_username text, published_copy boolean, expected_version text, details jsonb
)
returns text language plpgsql security definer set search_path = ''
as $$
declare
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

  select case when published_copy then published else draft end into current_copy
    from dimension_private.member_profiles where username = profile_username for update;
  if current_copy is null or expected_version is distinct from md5(current_copy::text) then
    raise exception 'This profile changed. Reopen it to load the latest version.' using errcode = '40001';
  end if;

  next_copy := current_copy || jsonb_build_object('name', display_name, 'bio', profile_bio);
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

revoke all on function public.dimension_is_owner(), public.dimension_owner_create_key(text),
  public.dimension_owner_keys(integer), public.dimension_owner_revoke_key(uuid),
  public.dimension_owner_profiles(text, integer), public.dimension_owner_profile(text, boolean),
  public.dimension_owner_save_profile(text, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.dimension_is_owner(), public.dimension_owner_create_key(text),
  public.dimension_owner_keys(integer), public.dimension_owner_revoke_key(uuid),
  public.dimension_owner_profiles(text, integer), public.dimension_owner_profile(text, boolean),
  public.dimension_owner_save_profile(text, boolean, text, jsonb) to authenticated;

commit;
