(() => {
  const page = document.querySelector('.member-page');
  const status = document.getElementById('profile-status');
  const container = document.getElementById('member-profile');
  const match = location.pathname.match(/^\/u\/([a-z0-9][a-z0-9_-]{2,23})\/?$/);
  const config = window.dimensionMembersConfig;

  function finish(message = '') {
    status.textContent = message;
    page.removeAttribute('aria-busy');
  }

  if (!match || match[1] === 'dimension') {
    finish('Profile not found.');
    return;
  }
  if (!config) {
    finish('Member profiles are not configured for this preview.');
    return;
  }

  function request(path, { timeout = 12000, ...options } = {}) {
    return fetch(config.url + path, {
      ...options,
      signal: AbortSignal.timeout(timeout),
      headers: { apikey: config.publishableKey, ...options.headers }
    }).then(response => {
      if (!response.ok) throw new Error('Profile request failed');
      return response;
    });
  }

  async function showAvatar(path, header, entrance) {
    header.classList.add('is-waiting-for-avatar');
    try {
      const response = await request('/storage/v1/object/dimension-avatars/' + encodeURIComponent(path));
      const url = URL.createObjectURL(await response.blob());
      try {
        const avatar = window.dimensionProfile.createAvatar(url);
        await avatar.decode();
        const ring = header.querySelector('.member-avatar-ring');
        (ring || header).prepend(avatar);
        if (entrance) await window.dimensionProfile.setEntryAvatar(entrance, url);
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      // A missing image should not prevent the profile from opening.
    } finally {
      header.classList.remove('is-waiting-for-avatar');
    }
  }

  async function loadTrack(path) {
    const response = await request('/storage/v1/object/sign/dimension-tracks/' + encodeURIComponent(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiresIn: 900 }),
      timeout: 6000
    });
    const { signedURL } = await response.json();
    return typeof signedURL === 'string' && signedURL.startsWith('/object/sign/')
      ? config.url + '/storage/v1' + signedURL
      : null;
  }

  async function showProfile() {
    const query = new URLSearchParams({ profile_username: match[1] });
    const response = await request('/rest/v1/rpc/dimension_public_profile?' + query, { cache: 'no-store' });
    const profile = await response.json();
    if (!profile) {
      finish('This profile hasn’t been published or the link is incorrect.');
      return;
    }

    const profileNav = document.querySelector('.member-profile-nav');
    profileNav.querySelector('.member-profile-invite').hidden = profile.profileLayout?.showInvite === false;
    const track = profile.track ? loadTrack(profile.track).catch(() => null) : null;
    window.dimensionProfile.render(container, profile);
    document.title = profile.name + ' | Dimension';
    const kon = profile.openingAnimation === 'kon';
    const enter = document.getElementById('enter-profile');
    const view = window.dimensionProfile;
    if (kon) view.prepareEntrySurface(enter, 'kon');
    if (profile.avatar) void showAvatar(profile.avatar, container.querySelector('.member-profile-header'), kon ? enter : null);

    function showCursor() {
      if (profile.cursorSettings) window.dimensionCursor.player(document.body)(profile.cursorSettings);
    }

    function showBackground() {
      if (!profile.background) return;
      const background = window.dimensionBackground;
      const show = background.player(document.getElementById('public-background'));
      show(background.url(profile.background, match[1]), background.format(profile.background));
    }

    // Kon can open while music is still being signed.
    if (track || kon) container.hidden = true;
    const openFragment = window.dimensionProfileNavigation.setup(container, profile.profileLayout?.showSections);
    let startMusic;
    let entered = false;

    function revealProfile() {
      profileNav.inert = false;
      document.body.classList.remove('member-entry-active');
      container.hidden = false;
      if (!openFragment()) container.querySelector('h1').focus({ preventScroll: true });
      if (!kon) showBackground();
      showCursor();
    }

    function showEntrance() {
      view.setEntryColor(enter, profile.entryBackground);
      if (!kon) view.prepareEntrySurface(enter, profile.openingAnimation);
      profileNav.inert = true;
      document.body.classList.add('member-entry-active');
      enter.hidden = false;
      enter.addEventListener('click', () => {
        enter.disabled = true;
        entered = true;
        try {
          view.revealEntry(enter, profile.openingAnimation, revealProfile);
        } catch {
          enter.hidden = true;
          revealProfile();
        }
        if (startMusic) startMusic();
      }, { once: true });
    }

    if (kon) {
      showEntrance();
      showBackground();
      finish();
    }

    const trackUrl = track && await track;
    startMusic = trackUrl && window.dimensionMusicPlayer.prepare(container, trackUrl, profile);
    if (kon) {
      if (entered && startMusic) startMusic();
    } else if (startMusic) {
      showEntrance();
    } else {
      container.hidden = false;
      showBackground();
      showCursor();
      openFragment();
    }
    window.dimensionProfileLayout.applyPublic(profileNav, profile.profileLayout, profile.navigationColor);
    finish(track && !trackUrl ? 'The profile music is unavailable.' : '');
  }

  showProfile().catch(() => { finish('Could not load this profile. Please try again.'); });
})();
