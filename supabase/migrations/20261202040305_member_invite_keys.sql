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

commit;
