begin;

create schema if not exists dimension_private;
revoke all on schema dimension_private from public, anon, authenticated;

create table dimension_private.discord_invites (
  discord_user_id text primary key check (discord_user_id ~ '^[0-9]{17,20}$'),
  enabled boolean not null default true
);
alter table dimension_private.discord_invites enable row level security;
revoke all on dimension_private.discord_invites from public, anon, authenticated;

-- The Supabase Discord provider supplies the Discord ID as the OAuth subject.
create function public.dimension_before_user_created(event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  provider text := event #>> '{user,app_metadata,provider}';
  discord_id text := event #>> '{user,user_metadata,sub}';
begin
  if provider is distinct from 'discord' or not exists (
    select 1
      from dimension_private.discord_invites
      where discord_user_id = discord_id and enabled
  ) then
    return jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', 'This Discord account has not been invited.'
    ));
  end if;

  return '{}'::jsonb;
end;
$$;

revoke all on function public.dimension_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.dimension_before_user_created(jsonb) to supabase_auth_admin;

-- Read the linked identity, not user-editable profile metadata.
-- Use the same predicate in later profile and upload access policies.
create function public.dimension_is_invited()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from auth.identities as identity
      join dimension_private.discord_invites as invite
        on invite.discord_user_id = identity.provider_id and invite.enabled
      where identity.user_id = (select auth.uid())
        and identity.provider = 'discord'
  );
$$;

revoke all on function public.dimension_is_invited() from public, anon, authenticated;
grant execute on function public.dimension_is_invited() to authenticated;

commit;
