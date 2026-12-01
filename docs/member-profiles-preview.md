# Test the member profile editor

The preview branch adds a draft editor to `/members/` and public profile links at `/u/username`. The owner homepage at `/` is outside the editor.

1. In the **same Supabase preview project** used for the Discord sign-in test, run `supabase/migrations/202612010002_member_profiles.sql` once in the SQL Editor. Keep the existing invite migration and Auth Hook in place.
2. Wait for the Cloudflare deployment from `feature/member-profiles-preview`. Keep the current domain attached to the existing live site.
3. Sign in at `/members/`, choose a username and display name, add a bio, and optionally add a photo and up to three social links. Select **Preview** or **Save draft**. The first save reserves the username. A draft is private, including its photo.
4. Select **Publish**. Open the public link directly in a signed-out window and verify the username, display name, photo, bio, and links. Save another draft and refresh the public page to verify it still shows the last published version. Then publish the changes.
5. Select **Unpublish** and verify the public URL no longer displays the profile. Check that a second invited account cannot edit the first account’s profile or look up its drafts, and that `dimension` cannot be reserved.

The database enforces profile ownership, active invitation checks for writes, and distinct draft and published copies. The photo bucket is private, with direct downloads allowed for photos referenced by published pages. Test direct links and photo access in the preview before moving traffic. Audio uploads are the next milestone.
