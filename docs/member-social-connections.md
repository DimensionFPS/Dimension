# Set up verified social connections

Run `supabase/migrations/202612010004_verified_socials.sql` once in the same Supabase preview project. Redeploy the preview branch if Cloudflare has not built it yet. Members whose legacy accounts already have a Discord identity can verify that Discord link. New username/password accounts can add Discord through Custom links. Existing pasted links stay out of public profiles and do not count as verified connections.

## YouTube and TikTok provider setup

Register OAuth clients for this separate preview. Use these exact callback URLs with no trailing slash:

- Google: `https://dimension-5sq.pages.dev/api/social/youtube/callback`
- TikTok: `https://dimension-5sq.pages.dev/api/social/tiktok/callback`

For Google, enable YouTube Data API v3 and use a Web OAuth client whose consent settings allow the preview testers. The app asks for `youtube.readonly` and looks up the channel via `channels.list` with `mine=true`. Select the Google account or channel you want published. [Google YouTube authorization guide](https://developers.google.com/youtube/data/guides/authentication)

For TikTok, enable Login Kit for Web and allow the preview testers and both `user.info.basic` and `user.info.profile`. The site uses TikTok’s returned username and account ID. TikTok’s production review and URL verification are separate from the preview configuration. [TikTok Login Kit](https://developers.tiktok.com/docs/en/login-kit-web) · [TikTok profile fields](https://developers.tiktok.com/doc/tiktok-api-v2-get-user-info)

In Cloudflare Pages, add these as server-only encrypted secrets for the environment serving the preview site. The existing Supabase URL and publishable key stay as they are.

| Name | Value |
| --- | --- |
| `SUPABASE_SERVER_KEY` | A dedicated Supabase project secret key starting with `sb_secret_` |
| `YOUTUBE_CLIENT_ID` | Google Web OAuth client ID |
| `YOUTUBE_CLIENT_SECRET` | Google Web OAuth client secret |
| `TIKTOK_CLIENT_KEY` | TikTok app client key |
| `TIKTOK_CLIENT_SECRET` | TikTok app client secret |

Never put those secrets in public JavaScript or GitHub. The browser only gets its existing publishable key. Provider access tokens are used server-side to look up the account and are not saved. Connections and disconnections update any published profile immediately. Reconnecting refreshes a changed platform handle.

## Preview checks

1. With a legacy Discord-linked account, open `/members/` and connect Discord. Publish the profile and confirm that its icon opens the linked Discord account.
2. Connect each configured OAuth provider. Confirm the icon opens the actual TikTok user or YouTube channel, and a denied consent or expired request creates no connection.
3. Disconnect each platform and confirm its icon disappears from the public profile. Check that an older pasted link does not appear.
4. Confirm the original Dimension homepage looks the same. Leave the live domain and main branch alone.
