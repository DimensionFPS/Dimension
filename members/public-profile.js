(() => {
  const status = document.getElementById('profile-status');
  const container = document.getElementById('member-profile');
  const match = location.pathname.match(/^\/u\/([a-z0-9][a-z0-9_-]{2,23})\/?$/);
  const config = window.dimensionMembersConfig;
  if (!match || match[1] === 'dimension') {
    status.textContent = 'Profile not found.';
    return;
  }
  if (!config || !window.supabase) {
    status.textContent = 'Member profiles are not configured for this preview.';
    return;
  }

  const client = window.supabase.createClient(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });

  async function showProfile() {
    const { data: profile, error } = await client.rpc('dimension_public_profile', { profile_username: match[1] });
    if (error) throw error;
    if (!profile) {
      status.textContent = 'This profile hasn’t been published or the link is incorrect.';
      return;
    }

    const [avatar, track] = await Promise.all([
      window.dimensionProfile.loadAvatar(client, profile.avatar).catch(() => null),
      profile.track ? client.storage.from('dimension-tracks').createSignedUrl(profile.track, 900).catch(() => null) : null
    ]);
    window.dimensionProfile.render(container, profile, avatar);
    document.title = profile.name + ' | Dimension';
    status.hidden = true;
    if (track?.data?.signedUrl) {
      window.dimensionMusicPlayer.prepare(container, track.data.signedUrl, profile.entryBackground, profile.openingAnimation);
    } else if (profile.track) {
      status.textContent = 'The profile music is unavailable.';
      status.hidden = false;
    }
  }

  showProfile().catch(() => { status.textContent = 'Could not load this profile. Please try again.'; });
})();
