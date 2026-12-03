begin;

create table dimension_private.member_badges (
  member_id uuid not null references auth.users(id) on delete cascade,
  badge text not null check (badge in ('owner', 'staff', 'dev', 'trusted', 'friend', 'og-beta')),
  primary key (member_id, badge)
);
alter table dimension_private.member_badges enable row level security;
revoke all on dimension_private.member_badges from public, anon, authenticated;

create function dimension_private.profile_badges(target_id uuid)
returns jsonb language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'badges', coalesce((
      select jsonb_agg(badge order by badge)
      from dimension_private.member_badges where member_id = target_id
    ), '[]'::jsonb),
    'memberSince', (account.created_at at time zone 'UTC')::date
  )
  from auth.users account
  where account.id = target_id;
$$;
revoke all on function dimension_private.profile_badges(uuid) from public, anon, authenticated;

create or replace function public.dimension_public_profile(profile_username text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select (profile.published - 'links') || jsonb_build_object(
    'username', profile.username,
    'connections', coalesce((
      select jsonb_object_agg(platform, profile_url)
      from dimension_private.social_connections where owner_id = profile.owner_id
    ), '{}'::jsonb)
  ) || dimension_private.profile_badges(profile.owner_id)
  from dimension_private.member_profiles profile
  where profile.username = profile_username and profile.published is not null;
$$;

create or replace function public.dimension_my_profile()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'username', username, 'draft', draft, 'published', published is not null,
    'publicAvatar', published->>'avatar', 'publicTrack', published->>'track'
  ) || dimension_private.profile_badges(owner_id)
  from dimension_private.member_profiles
  where owner_id = (select auth.uid()) and (select public.dimension_is_invited());
$$;

create function public.dimension_owner_profile_badges(profile_username text)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
begin
  perform dimension_private.require_member_owner();
  return (
    select dimension_private.profile_badges(owner_id)
    from dimension_private.member_profiles where username = profile_username
  );
end;
$$;

create function public.dimension_owner_set_badge(profile_username text, badge_id text, assigned boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  target_id uuid;
begin
  perform dimension_private.require_member_owner();
  if badge_id is null or badge_id not in ('owner', 'staff', 'dev', 'trusted', 'friend', 'og-beta') or assigned is null then
    raise exception 'Choose a supported badge.' using errcode = '22023';
  end if;
  select owner_id into target_id from dimension_private.member_profiles where username = profile_username;
  if not found then
    raise exception 'Member profile not found.' using errcode = '22023';
  end if;
  if assigned then
    insert into dimension_private.member_badges (member_id, badge)
    values (target_id, badge_id) on conflict do nothing;
  else
    delete from dimension_private.member_badges where member_id = target_id and badge = badge_id;
  end if;
end;
$$;

revoke all on function public.dimension_owner_profile_badges(text),
  public.dimension_owner_set_badge(text, text, boolean) from public, anon, authenticated;
grant execute on function public.dimension_owner_profile_badges(text),
  public.dimension_owner_set_badge(text, text, boolean) to authenticated;

commit;
