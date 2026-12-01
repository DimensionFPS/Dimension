begin;

create table dimension_private.social_connections (
  owner_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('discord','youtube','tiktok')),
  account_id text not null check (char_length(account_id) between 1 and 200),
  profile_url text not null,
  primary key (owner_id, platform),
  unique (platform, account_id),
  check (
    (platform = 'discord' and profile_url ~ '^https://discord[.]com/users/[0-9]{17,20}$') or
    (platform = 'youtube' and profile_url ~ '^https://www[.]youtube[.]com/channel/UC[A-Za-z0-9_-]{22}$') or
    (platform = 'tiktok' and profile_url ~ '^https://www[.]tiktok[.]com/@[A-Za-z0-9_.]{1,64}$')
  )
);

create table dimension_private.social_oauth_requests (
  state_hash text primary key check (state_hash ~ '^[a-f0-9]{64}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  platform text not null check (platform in ('youtube','tiktok')),
  verifier text not null check (verifier ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null default now() + interval '10 minutes',
  unique (owner_id, platform)
);

alter table dimension_private.social_connections enable row level security;
alter table dimension_private.social_oauth_requests enable row level security;
revoke all on dimension_private.social_connections, dimension_private.social_oauth_requests from public, anon, authenticated;

create function dimension_private.write_social(member_id uuid, target text, external_id text, destination text)
returns void language sql set search_path = ''
as $$
  insert into dimension_private.social_connections (owner_id, platform, account_id, profile_url)
  values (member_id, target, external_id, destination)
  on conflict (owner_id, platform) do update
  set account_id = excluded.account_id, profile_url = excluded.profile_url;
$$;

create function public.dimension_my_socials()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(platform, profile_url), '{}'::jsonb)
  from dimension_private.social_connections
  where owner_id = (select auth.uid()) and (select public.dimension_is_invited());
$$;

create function public.dimension_connect_discord()
returns void language plpgsql security definer set search_path = ''
as $$
declare discord_id text;
begin
  if not public.dimension_is_invited() then
    raise exception 'An active invite is required.' using errcode = '42501';
  end if;

  select identity.provider_id into discord_id
  from auth.identities identity
  join dimension_private.discord_invites invite on invite.discord_user_id = identity.provider_id and invite.enabled
  where identity.user_id = auth.uid() and identity.provider = 'discord'
  order by identity.created_at, identity.provider_id limit 1;

  if discord_id is null then
    raise exception 'No invited Discord identity found.' using errcode = '42501';
  end if;

  perform dimension_private.write_social(auth.uid(), 'discord', discord_id, 'https://discord.com/users/' || discord_id);
end;
$$;

create function public.dimension_disconnect_social(target text)
returns void language sql security definer set search_path = ''
as $$
  delete from dimension_private.social_connections
  where owner_id = (select auth.uid()) and platform = target and (select public.dimension_is_invited());
  delete from dimension_private.social_oauth_requests
  where owner_id = (select auth.uid()) and platform = target and (select public.dimension_is_invited());
$$;

create function public.dimension_begin_social(target text, hashed_state text, code_verifier text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.dimension_is_invited() then
    raise exception 'An active invite is required.' using errcode = '42501';
  end if;
  insert into dimension_private.social_oauth_requests (state_hash, owner_id, platform, verifier)
  values (hashed_state, auth.uid(), target, code_verifier)
  on conflict (owner_id, platform) do update
    set state_hash = excluded.state_hash, verifier = excluded.verifier, expires_at = now() + interval '10 minutes';
end;
$$;

create function public.dimension_redeem_social(target text, hashed_state text)
returns jsonb language sql security definer set search_path = ''
as $$
  delete from dimension_private.social_oauth_requests
  where state_hash = hashed_state and platform = target and expires_at > now()
  returning jsonb_build_object('owner', owner_id, 'verifier', verifier);
$$;

create function public.dimension_finish_social(member_id uuid, target text, external_id text, destination text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if target is null or target not in ('youtube','tiktok') or not exists (
    select 1 from auth.identities identity
    join dimension_private.discord_invites invite on invite.discord_user_id = identity.provider_id and invite.enabled
    where identity.user_id = member_id and identity.provider = 'discord'
  ) then
    raise exception 'An active invite is required.' using errcode = '42501';
  end if;
  perform dimension_private.write_social(member_id, target, external_id, destination);
end;
$$;

create or replace function public.dimension_public_profile(profile_username text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select (profile.published - 'links') || jsonb_build_object(
    'username', profile.username,
    'connections', coalesce((
      select jsonb_object_agg(platform, profile_url)
      from dimension_private.social_connections where owner_id = profile.owner_id
    ), '{}'::jsonb)
  )
  from dimension_private.member_profiles profile
  where profile.username = profile_username and profile.published is not null;
$$;

revoke all on function dimension_private.write_social(uuid,text,text,text) from public, anon, authenticated;
revoke all on function public.dimension_my_socials(), public.dimension_connect_discord(),
  public.dimension_disconnect_social(text), public.dimension_begin_social(text,text,text),
  public.dimension_redeem_social(text,text), public.dimension_finish_social(uuid,text,text,text)
  from public, anon, authenticated;
grant execute on function public.dimension_my_socials(), public.dimension_connect_discord(),
  public.dimension_disconnect_social(text), public.dimension_begin_social(text,text,text) to authenticated;
grant execute on function public.dimension_redeem_social(text,text), public.dimension_finish_social(uuid,text,text,text)
  to service_role;

commit;
