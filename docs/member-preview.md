# Vortex member accounts on the preview

The `/members/` page uses invite-key registration and username/password sign-in. The public profile URL at `/u/username` is chosen separately in the editor.

## Preview setup

1. Use a Supabase project separate from production. Apply the migrations in `supabase/migrations/` through `member_owner_dashboard` in order.
2. In Supabase Auth, enable Email and allow new users to sign up. Turn off **Confirm email** and set the minimum password length to 12. Vortex maps each username to an internal `@vortex.invalid` address. No email inbox is involved.
3. Disable Discord and other sign-in providers, phone and anonymous signups, and manual identity linking. Keep `public.dimension_before_user_created` configured as the **Before User Created** Auth Hook. The hook checks the key, and a trigger consumes it in the same database transaction that creates the user.
4. Set the Cloudflare Pages preview build variables `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Build with `node scripts/build-preview.mjs` and output directory `dist`. Keep production on its current deployment.

The live `feature/member-profiles-preview` branch uses Discord login until the password rollout is ready. After applying the live migrations, configuring Auth, and setting up existing members' password access, set `VORTEX_PASSWORD_ACCOUNTS=true` in the Cloudflare Pages Production environment and redeploy.

At password cutover, enable invite-key signup in the project's SQL Editor.

```sql
update dimension_private.member_auth_settings set password_signup_enabled = true where singleton;
```

## Activate the owner account

If the site already has an owner, that owner can use the dashboard with their existing sign-in. Their account keeps its owner role when migrated to password login because the role follows the Supabase user ID.

In the isolated preview project's SQL Editor, generate a setup key.

```sql
select dimension_private.create_owner_setup_key();
```

The setup key expires after one hour. Generating another replaces any outstanding setup key. Open the preview `/members/`, select **Create an account**, enter the key, and use `dimension` as the username with a password you choose. The account receives owner access when it is created. Ordinary member keys cannot register this username.

Open **Owner dashboard** from the profile editor, or go to `/members/admin/` while signed in. The dashboard can create and revoke invite keys and edit a member's display name, bio, sections, and custom links. Choose **Edit draft** to update the private copy or **Edit published** to change the public copy immediately.

## Give someone an invite key

Choose **Create key** in the owner dashboard for each person. The preview Supabase SQL Editor can also issue ordinary keys.

```sql
select dimension_private.create_member_invite_key();
```

Send the returned key privately. It can be used once and expires after seven days. The recipient opens `/members/`, chooses **Create an account**, and enters the key, a username, and a password. To revoke a new member's access, set `enabled = false` on their row in `dimension_private.member_accounts`.

## Set up password login for an existing member

Keep the existing Supabase user ID so the member retains their profile, uploads, and connections. For each existing invited Discord member, use Supabase Auth Admin's `updateUserById` from a trusted server or local admin script with the preview project's server key. Set these fields on the **existing** user ID.

```js
await admin.auth.admin.updateUserById(existingUserId, {
  email: chosenUsername.toLowerCase() + '@vortex.invalid',
  email_confirm: true,
  password: newPassword
});
```

Choose a unique username of 3–24 letters, numbers, hyphens, or underscores, starting with a letter or number. Use a strong unique password and share access privately. Check the returned error before sharing the credentials. The existing Discord invite record still controls membership for that user, even after the Discord provider is disabled. The owner's Auth Admin credentials stay outside browser code.

Vortex does not collect recovery email addresses. Users who lose their password need an owner-assisted password reset using the same Auth Admin API after confirming their identity.

## Preview checks

- Create an account with a valid key, sign out, then sign back in with the username and password.
- Try signup with an invalid, expired, or used key.
- Confirm a migrated member can edit their existing profile and still see their verified connections.
- Revoke one preview membership, refresh, and confirm the editor is locked.

[Supabase Before User Created hook](https://supabase.com/docs/guides/auth/auth-hooks/before-user-created-hook) · [Supabase Auth Admin updateUserById](https://supabase.com/docs/reference/javascript/auth-admin-updateuserbyid)
