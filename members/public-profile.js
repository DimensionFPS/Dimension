(() => {
  const page = document.querySelector('.member-page');
  const status = document.getElementById('profile-status');
  const retry = document.getElementById('retry-profile');
  const container = document.getElementById('member-profile');
  const { username, config, request, profile: profileRequest } = window.dimensionPublicProfileData;

  function finish(message = '') {
    status.textContent = message;
    page.removeAttribute('aria-busy');
  }

  if (!username) {
    finish('Profile not found.');
    return;
  }
  if (!config) {
    finish('Member profiles are not configured for this preview.');
    return;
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
    const profile = await profileRequest;
    if (profile === undefined) throw new Error('Profile request failed');
    if (!profile) {
      finish('This profile hasn’t been published or the link is incorrect.');
      return;
    }

    const profileNav = document.querySelector('.member-profile-nav');
    profileNav.querySelector('.member-profile-invite').hidden = profile.profileLayout?.showInvite === false;
    const track = profile.track ? loadTrack(profile.track).catch(() => null) : null;
    const background = window.dimensionBackground;
    if (profile.background && background) {
      const show = background.player(document.getElementById('public-background'));
      show(background.url(profile.background, username), background.format(profile.background));
    }
    const effects = window.dimensionProfileEffects;
    if (effects && effects.normalize(profile.backgroundEffect) !== 'none') {
      const showEffects = effects.player(document.getElementById('public-effects'));
      showEffects(profile.backgroundEffect);
    }
    const photoUrls = new Map();
    function loadSectionPhoto(path) {
      if (!photoUrls.has(path)) {
        const resource = path.split('/').map(encodeURIComponent).join('/');
        photoUrls.set(path, request('/storage/v1/object/dimension-section-photos/' + resource)
          .then(response => response.blob()).then(blob => URL.createObjectURL(blob)));
      }
      return photoUrls.get(path);
    }
    window.dimensionProfile.render(container, profile, undefined, loadSectionPhoto);
    document.title = profile.name + ' | Dimension';
    const kon = profile.openingAnimation === 'kon';
    const enter = document.getElementById('enter-profile');
    const view = window.dimensionProfile;
    if (kon) view.prepareEntrySurface(enter, 'kon');
    if (profile.avatar) void showAvatar(profile.avatar, container.querySelector('.member-profile-header'), kon ? enter : null);

    function showCursor() {
      if (profile.cursorSettings) window.dimensionCursor.player(document.body)(profile.cursorSettings);
    }

    if (track || kon) container.hidden = true;
    const openFragment = window.dimensionProfileNavigation.setup(container, profile.profileLayout?.showSections);
    const music = track && window.dimensionMusicPlayer.prepare(container, profile);
    let entered = false;

    function revealProfile() {
      profileNav.inert = false;
      document.body.classList.remove('member-entry-active');
      container.hidden = false;
      if (!openFragment()) container.querySelector('h1').focus({ preventScroll: true });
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
        music?.start();
      }, { once: true });
    }

    if (kon || track) {
      showEntrance();
    } else {
      showCursor();
      openFragment();
    }
    window.dimensionProfileLayout.applyPublic(profileNav, profile);
    finish();

    if (track) {
      const url = await track;
      if (url) music.load(url);
      else {
        music.unavailable();
        if (!kon && !entered) {
          enter.hidden = true;
          revealProfile();
        }
      }
    }
  }

  retry.addEventListener('click', () => location.reload());
  showProfile().catch(() => {
    finish('Could not load this profile. Please try again.');
    retry.hidden = false;
  });
})();
