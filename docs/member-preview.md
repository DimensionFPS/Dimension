# Test member sign-in on a preview

This milestone delivers the invite check and Discord sign-in at `/members/`. It leaves the homepage and production routing alone. The saved starting point is Git commit `8c4d97c55d1a905c0da8e2888aab97dd660fd600`.

## Preview setup

1. In Cloudflare Pages, connect this GitHub repo and deploy the preview branch `feature/member-profiles-preview`. Use Node 22 or later, build command `node scripts/build-preview.mjs`, and output directory `dist`. Leave the live domain attached to the existing deployment.
2. Create a separate Supabase project for the preview. Apply the migration in `supabase/migrations/202612010001_member_invites.sql`. In Auth Hooks, select `public.dimension_before_user_created` as the **Before User Created** hook. Enable sign-ups so the hook can make the invite decision. Enable only the Discord provider and leave manual identity linking disabled.
3. Create a Discord OAuth app. Add the Supabase project’s OAuth callback URL to Discord and set the Discord client ID and secret in Supabase. Set the Supabase Site URL to the preview origin and allowlist its exact `/members/` callback URL. Keep the Discord client secret in Supabase.
4. Set preview build variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in Cloudflare, then redeploy the preview. The build includes only the publishable key. Do not use a secret or service-role key in Cloudflare’s browser build.
5. In the preview Supabase SQL editor, add the Discord user ID for a person you intend to invite. Keep the ID as text. Change `enabled` to `false` to revoke their app access.

```sql
insert into dimension_private.discord_invites (discord_user_id)
values ('REPLACE_WITH_APPROVED_DISCORD_USER_ID')
on conflict (discord_user_id) do update set enabled = true;
```

## Preview checks

- Open `/` and compare the current profile, music, links, and live integrations with the saved GitHub Pages deployment.
- Open `/members/` with the approved Discord account and confirm the invited message.
- Use a private window and an uninvited Discord account. Confirm the signup fails and no account is created. If the invited account fails, verify the provider subject in the preview hook payload before changing the guard.
- Revoke the approved invite and refresh `/members/`. The account should no longer pass the membership check, even if it still has a session.
- Check sign-out, then start a fresh Discord sign-in. Confirm the OAuth callback returns to `/members/` and removes the one-time code.

References: [Discord sign-in](https://supabase.com/docs/guides/auth/social-sign-in/auth-discord), [Auth Hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook), [Cloudflare Pages Git integration](https://developers.cloudflare.com/pages/configuration/git-integration/).
