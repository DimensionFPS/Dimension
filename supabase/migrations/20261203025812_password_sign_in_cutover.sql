begin;

alter table dimension_private.member_invite_keys
  add column signup_proof bytea unique,
  add column signup_email text,
  add column signup_expires_at timestamptz;

-- Only the Pages function can exchange an invite key for a short-lived proof.
-- Auth consumes the proof and the original key in the user insert transaction.
create function public.dimension_prepare_password_signup(username text, invite_key text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  proof text := gen_random_uuid()::text;
begin
  if not dimension_private.password_signup_enabled()
    or username is null or username !~ '^[a-z0-9][a-z0-9_-]{2,23}$' then
    return null;
  end if;
  update dimension_private.member_invite_keys
    set signup_proof = dimension_private.invite_key_hash(proof),
        signup_email = username || '@vortex.invalid',
        signup_expires_at = now() + interval '2 minutes'
    where key_hash = dimension_private.invite_key_hash(invite_key)
      and owner_setup = (username = 'dimension')
      and redeemed_at is null and revoked_at is null and expires_at > now();
  return case when found then proof end;
end;
$$;
revoke all on function public.dimension_prepare_password_signup(text, text) from public, anon, authenticated;
grant execute on function public.dimension_prepare_password_signup(text, text) to service_role;

create or replace function public.dimension_before_user_created(event jsonb)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select case
    when event #>> '{user,app_metadata,provider}' = 'discord'
      and dimension_private.can_create_discord_account(event #>> '{user,user_metadata,sub}')
    then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'Use the Vortex registration page.'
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
    raise exception 'Use the Vortex registration page.';
  end if;

  if new.email = 'dimension@vortex.invalid' then
    perform pg_advisory_xact_lock(hashtext('vortex.owner.setup'));
    if exists (select 1 from dimension_private.member_owner) then
      raise exception 'The owner login already exists.';
    end if;
  end if;

  update dimension_private.member_invite_keys
    set redeemed_at = now(), signup_proof = null, signup_email = null, signup_expires_at = null
    where signup_proof = dimension_private.invite_key_hash(new.raw_user_meta_data->>'vortex_invite_key')
      and signup_email = new.email and signup_expires_at > now()
      and owner_setup = (new.email = 'dimension@vortex.invalid')
      and redeemed_at is null and revoked_at is null and expires_at > now();
  if not found then
    raise exception 'An active Vortex invite key is required.';
  end if;

  new.raw_user_meta_data := new.raw_user_meta_data - 'vortex_invite_key';
  return new;
end;
$$;

commit;
