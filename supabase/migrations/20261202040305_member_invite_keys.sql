begin;

create table dimension_private.member_invite_keys (
  key_hash bytea primary key,
  expires_at timestamptz not null,
  redeemed_by text references dimension_private.discord_invites(discord_user_id) on delete set null,
  redeemed_at timestamptz
);
alter table dimension_private.member_invite_keys enable row level security;
revoke all on dimension_private.member_invite_keys from public, anon, authenticated;

-- Run from the SQL editor. The plain key is returned only at creation.
create function dimension_private.create_member_invite_key()
returns text
language plpgsql
set search_path = ''
as $$
declare
  invite_key text := gen_random_uuid()::text;
begin
  insert into dimension_private.member_invite_keys(key_hash, expires_at)
  values (sha256(convert_to(invite_key, 'UTF8')), now() + interval '7 days');
  return invite_key;
end;
$$;
revoke all on function dimension_private.create_member_invite_key() from public, anon, authenticated;

-- Discord authenticates the user before key redemption. Membership, profile
-- writes and media access still use the existing Discord invite predicate.
create or replace function public.dimension_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (event #>> '{user,app_metadata,provider}') is distinct from 'discord'
    or coalesce(event #>> '{user,user_metadata,sub}', '') !~ '^[0-9]{17,20}$' then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'Sign in with Discord to use Vortex.'
    ));
  end if;

  return '{}'::jsonb;
end;
$$;

create function dimension_private.redeem_member_invite_key(invite_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  member_id uuid := auth.uid();
  discord_id text;
  invite_enabled boolean;
  target_hash bytea;
begin
  if member_id is null or invite_key is null or octet_length(invite_key) > 64
    or lower(btrim(invite_key)) !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;

  -- Serialize redemptions by the same account so it cannot burn two keys.
  perform 1 from auth.users where id = member_id for update;
  if not found then
    return false;
  end if;

  select provider_id into discord_id
    from auth.identities
    where user_id = member_id and provider = 'discord';
  if discord_id is null then
    return false;
  end if;

  select enabled into invite_enabled
    from dimension_private.discord_invites where discord_user_id = discord_id;
  if found then
    return invite_enabled;
  end if;

  target_hash := sha256(convert_to(lower(btrim(invite_key)), 'UTF8'));
  -- Hold the key until the membership and redemption have both committed.
  perform 1 from dimension_private.member_invite_keys
    where key_hash = target_hash and redeemed_at is null and expires_at > now()
    for update;
  if not found then
    return false;
  end if;

  insert into dimension_private.discord_invites(discord_user_id)
  values (discord_id) on conflict do nothing;
  if not found then
    return public.dimension_is_invited();
  end if;

  update dimension_private.member_invite_keys
    set redeemed_at = now(), redeemed_by = discord_id
    where key_hash = target_hash;
  return true;
end;
$$;
revoke all on function dimension_private.redeem_member_invite_key(text) from public, anon, authenticated;
grant usage on schema dimension_private to authenticated;
grant execute on function dimension_private.redeem_member_invite_key(text) to authenticated;

create function public.dimension_redeem_invite_key(invite_key text)
returns boolean
language sql
set search_path = ''
as $$
  select dimension_private.redeem_member_invite_key(invite_key);
$$;
revoke all on function public.dimension_redeem_invite_key(text) from public, anon, authenticated;
grant execute on function public.dimension_redeem_invite_key(text) to authenticated;

commit;
