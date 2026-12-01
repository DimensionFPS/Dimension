# Test member profile music

Apply `supabase/migrations/202612010003_member_music.sql` once in the same Supabase preview project used for member profiles. Let Cloudflare deploy the current preview branch. No changes to the live domain or original homepage are needed.

1. At `/members/`, choose one MP3 up to 30 MB and save a draft or publish. Watch the progress indicator. If interrupted, select the same file again to resume.
2. Open the public link while signed out. A profile with a published track opens with **Click to enter**. Enter, check the audio and visualizer, then test mute and the volume slider.
3. Replace the track in a draft and check that the published page still uses its previous track. Publish the update. Remove the track and publish again, then confirm the page opens directly.
4. Check that an oversized or non-MP3 file is rejected. Test the allowed 30 MB boundary and ensure the Supabase project-wide Storage upload limit is at least 30 MB.
5. Confirm a different account cannot attach another member’s upload. Draft tracks are private. A signed playback URL issued while a track is published can remain usable for up to 15 minutes.

The editor checks the file extension, size, and MP3 frame header. Storage independently enforces the size, declared audio MIME type, and owner-only writes. Storage’s MIME restriction does not inspect the full audio stream.
