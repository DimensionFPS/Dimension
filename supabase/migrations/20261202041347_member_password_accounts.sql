begin;

create table dimension_private.member_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default true
);
alter table dimension_private.member_accounts enable row level security;
revoke all on dimension_private.member_accounts from public, anon, authenticated;

create table dimension_private.member_auth_settings (
  singleton boolean primary key default true check (singleton),
  password_signup_enabled boolean not null default false
);
alter table dimension_private.member_auth_settings enable row level security;
revoke all on dimension_private.member_auth_settings from public, anon, authenticated;
insert into dimension_private.member_auth_settings default values;

create function dimension_private.password_signup_enabled()
returns boolean language sql stable set search_path = ''
as $$
  select coalesce((select password_signup_enabled from dimension_private.member_auth_settings), false);
$$;

create function dimension_private.can_create_discord_account(discord_id text)
returns boolean language sql stable set search_path = ''
as $$
  select not dimension_private.password_signup_enabled() and exists (
    select 1 from dimension_private.discord_invites where discord_user_id = discord_id and enabled
  );
$$;
revoke all on function dimension_private.password_signup_enabled(),
  dimension_private.can_create_discord_account(text) from public, anon, authenticated;

create function dimension_private.invite_key_hash(invite_key text)
returns bytea language sql immutable strict set search_path = ''
as $$
  select case when octet_length(invite_key) <= 64 then
    sha256(convert_to(lower(btrim(invite_key)), 'UTF8'))
  end;
$$;
revoke all on function dimension_private.invite_key_hash(text) from public, anon, authenticated;

-- Give Auth a clear error for common failures before it attempts the insert.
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
          and redeemed_at is null and expires_at > now()
      )
    then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'An active Vortex invite key is required.'
    ))
  end;
$$;

-- Claim inside Auth's INSERT transaction. Concurrent attempts cannot both use
-- the same key, and a rolled-back user insert releases the key automatically.
create function dimension_private.claim_signup_invite()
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

  update dimension_private.member_invite_keys
    set redeemed_at = now()
    where key_hash = dimension_private.invite_key_hash(new.raw_user_meta_data->>'vortex_invite_key')
      and redeemed_at is null and expires_at > now();
  if not found then
    raise exception 'An active Vortex invite key is required.';
  end if;

  new.raw_user_meta_data := new.raw_user_meta_data - 'vortex_invite_key';
  return new;
end;
$$;

create function dimension_private.activate_member_account()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  insert into dimension_private.member_accounts (user_id) values (new.id);
  return null;
end;
$$;

-- Auth can write metadata again during confirmation using its in-memory copy.
create function dimension_private.strip_user_invite_key()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.raw_user_meta_data := new.raw_user_meta_data - 'vortex_invite_key';
  return new;
end;
$$;

-- Auth copies signup metadata into the email identity separately.
create function dimension_private.strip_identity_invite_key()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.identity_data := new.identity_data - 'vortex_invite_key';
  return new;
end;
$$;

revoke all on function dimension_private.claim_signup_invite(), dimension_private.activate_member_account(),
  dimension_private.strip_user_invite_key(), dimension_private.strip_identity_invite_key() from public, anon, authenticated;

create trigger dimension_claim_signup_invite before insert on auth.users
  for each row execute function dimension_private.claim_signup_invite();
create trigger dimension_activate_member_account after insert on auth.users
  for each row when (new.raw_app_meta_data->>'provider' = 'email')
  execute function dimension_private.activate_member_account();
create trigger dimension_strip_user_invite_key before update of raw_user_meta_data on auth.users
  for each row when (new.raw_user_meta_data ? 'vortex_invite_key')
  execute function dimension_private.strip_user_invite_key();
create trigger dimension_strip_identity_invite_key before insert or update of identity_data on auth.identities
  for each row when (new.provider = 'email' and new.identity_data ? 'vortex_invite_key')
  execute function dimension_private.strip_identity_invite_key();

create function dimension_private.has_member_access(member_id uuid)
returns boolean language sql stable set search_path = ''
as $$
  select coalesce(
    (select enabled from dimension_private.member_accounts where user_id = member_id),
    exists (
      select 1 from auth.identities identity
      join dimension_private.discord_invites invite on invite.discord_user_id = identity.provider_id and invite.enabled
      where identity.user_id = member_id and identity.provider = 'discord'
    )
  );
$$;
revoke all on function dimension_private.has_member_access(uuid) from public, anon, authenticated;

create or replace function public.dimension_is_invited()
returns boolean language sql stable security definer set search_path = ''
as $$
  select dimension_private.has_member_access((select auth.uid()));
$$;

create or replace function public.dimension_finish_social(member_id uuid, target text, external_id text, destination text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if target is null or target not in ('youtube','tiktok') or not dimension_private.has_member_access(member_id) then
    raise exception 'An active invite is required.' using errcode = '42501';
  end if;
  perform dimension_private.write_social(member_id, target, external_id, destination);
end;
$$;

commit;
