(() => {
  const status = document.getElementById('owner-access-status');
  const dashboard = document.getElementById('owner-dashboard');
  const config = window.dimensionMembersConfig;
  if (!config || !window.supabase) {
    status.textContent = 'Owner access is unavailable on this preview.';
    return;
  }

  const client = window.supabase.createClient(config.url, config.publishableKey, {
    auth: { detectSessionInUrl: false }
  });
  const createKey = document.getElementById('create-key');
  const keyStatus = document.getElementById('key-status');
  const newKey = document.getElementById('new-key');
  const keyValue = document.getElementById('new-key-value');
  const search = document.getElementById('find-profiles');
  const profileStatus = document.getElementById('profiles-status');
  const editCard = document.getElementById('owner-profile');
  const editForm = document.getElementById('edit-profile');
  const editStatus = document.getElementById('edit-status');
  const badgeCard = document.getElementById('owner-badges');
  const badgeOptions = document.getElementById('owner-badge-options');
  const badgeStatus = document.getElementById('owner-badge-status');
  const sections = window.dimensionSectionsEditor;
  const badges = window.dimensionBadges;
  const view = window.dimensionProfile;
  const settings = window.dimensionOwnerSettings;
  const preview = document.getElementById('owner-preview-profile');
  const showEffects = window.dimensionProfileEffects.player(document.getElementById('owner-preview-effects'));
  const entry = document.getElementById('owner-preview-entry');
  const configureCursor = window.dimensionCursor.player(preview);
  const media = window.dimensionOwnerMedia.setup(client, renderPreview);
  const dates = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  let selected;
  let dirty = false;
  let saving = false;
  let profileRequest = 0;
  let badgeRequest = 0;
  let entryPreset;
  let anilistPreview;

  async function rpc(name, data) {
    const result = await client.rpc(name, data);
    if (result.error) throw result.error;
    return result.data;
  }

  function button(label, onClick) {
    const node = document.createElement('button');
    node.type = 'button';
    node.textContent = label;
    node.addEventListener('click', onClick);
    return node;
  }

  function row(title, description) {
    const item = document.createElement('li');
    item.className = 'owner-row';
    const text = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = title;
    const note = document.createElement('small');
    note.textContent = description;
    const actions = document.createElement('div');
    actions.className = 'owner-row-actions';
    text.append(name, note);
    item.append(text, actions);
    return { item, actions };
  }

  function paginatedList({ listId, pagesId, feedback, fetchRows, render, empty, failure }) {
    const list = document.getElementById(listId);
    const pages = document.getElementById(pagesId);
    const [previous, next] = pages.querySelectorAll('button');
    const size = 25;
    let offset = 0;
    let latest = 0;

    async function load(start = offset) {
      const request = ++latest;
      previous.disabled = next.disabled = true;
      try {
        const rows = await fetchRows(start);
        if (request !== latest) return;
        offset = start;
        list.replaceChildren(...rows.slice(0, size).map(render));
        pages.hidden = !offset && rows.length <= size;
        previous.disabled = !offset;
        next.disabled = rows.length <= size;
        return rows.length ? '' : empty;
      } catch {
        if (request !== latest) return;
        previous.disabled = !offset;
        next.disabled = false;
        return failure;
      }
    }

    async function go(start) {
      const message = await load(start);
      if (message !== undefined) feedback.textContent = message;
    }

    previous.addEventListener('click', () => { void go(offset - size); });
    next.addEventListener('click', () => { void go(offset + size); });
    return { load, go };
  }

  async function revokeKey(key, control) {
    control.disabled = true;
    try {
      const revoked = await rpc('dimension_owner_revoke_key', { key_id: key.id });
      const refresh = await keys.load();
      keyStatus.textContent = refresh || (revoked ? 'Invite key revoked.' : 'This key is no longer active.');
    } catch {
      keyStatus.textContent = 'Could not revoke this key. Try again.';
    } finally {
      control.disabled = false;
    }
  }

  const keys = paginatedList({
    listId: 'key-list', pagesId: 'key-pages', feedback: keyStatus,
    fetchRows: start => rpc('dimension_owner_keys', { start_at: start }),
    render: key => {
      const { item, actions } = row(key.label || 'Key ' + key.id.slice(0, 8),
        key.status + ' · Created ' + dates.format(new Date(key.created_at)) +
        ' · Expires ' + dates.format(new Date(key.expires_at)));
      if (key.status === 'Active') {
        const revoke = button('Revoke', () => { void revokeKey(key, revoke); });
        revoke.setAttribute('aria-label', 'Revoke ' + (key.label || 'key ' + key.id.slice(0, 8)));
        actions.append(revoke);
      }
      return item;
    },
    empty: 'No invite keys here.',
    failure: 'Could not load invite keys.'
  });

  createKey.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = createKey.querySelector('button');
    submit.disabled = true;
    keyStatus.textContent = '';
    try {
      const value = await rpc('dimension_owner_create_key', { key_label: createKey.elements.label.value.trim() });
      keyValue.value = value;
      newKey.hidden = false;
      keyValue.focus();
      keyValue.select();
      createKey.reset();
      const refresh = await keys.load(0);
      keyStatus.textContent = refresh || 'Invite key created.';
    } catch {
      keyStatus.textContent = 'Could not create an invite key. Try again.';
    } finally {
      submit.disabled = false;
    }
  });

  document.getElementById('copy-key').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(keyValue.value);
      keyStatus.textContent = 'Invite key copied.';
    } catch {
      keyValue.focus();
      keyValue.select();
      keyStatus.textContent = 'Use your device’s copy command to copy the selected key.';
    }
  });

  async function openProfile(username, published) {
    if (saving || (selected && (dirty || media.changes() || Object.keys(settings.changes()).length)
      && !window.confirm('Discard unsaved profile changes?'))) return;
    const request = ++profileRequest;
    const params = { profile_username: username, published_copy: published };
    editForm.inert = true;
    try {
      const data = await rpc('dimension_owner_profile', params);
      if (request !== profileRequest) return;
      if (!data) {
        profileStatus.textContent = 'That profile version is no longer available.';
        return;
      }

      selected = { params, version: data.version, data };
      clearTimeout(anilistPreview);
      editForm.elements.displayName.value = data.name || '';
      sections.load(view.profileSections(data), data.customLinks, client);
      settings.load(data);
      for (const animation of entry.getAnimations()) animation.cancel();
      view.prepareEntrySurface(entry, 'none');
      entryPreset = null;
      entry.hidden = true;
      media.load(data, params);
      document.getElementById('profile-scope').textContent = published
        ? 'Changes appear immediately on the public profile. The member’s draft stays separate.'
        : 'Changes are saved to the member’s private draft.';
      const title = document.getElementById('profile-title');
      title.textContent = '@' + username + (published ? ' · Published profile' : ' · Draft');
      editStatus.textContent = '';
      profileStatus.textContent = '';
      dirty = false;
      editCard.hidden = false;
      title.focus();
    } catch {
      if (request === profileRequest) profileStatus.textContent = 'Could not open this profile.';
    } finally {
      if (request === profileRequest) editForm.inert = false;
    }
  }

  function renderPreview() {
    if (!selected) return;
    const controls = settings.read();
    showEffects(controls.backgroundEffect);
    view.render(preview, {
      ...selected.data, ...sections.read(), ...controls,
      name: editForm.elements.displayName.value.trim() || 'Display name',
      bio: ''
    }, media.avatar(), sections.loadPhoto);
    configureCursor(controls.cursorSettings);
    media.updateVisualizer(controls);
    if (entryPreset !== controls.openingAnimation) {
      entryPreset = controls.openingAnimation;
      view.prepareEntrySurface(entry, entryPreset);
      entry.hidden = true;
    }
    view.setEntryColor(entry, controls.entryBackground);
    void view.setEntryAvatar(entry, media.avatar());
  }

  document.getElementById('owner-replay-entry').addEventListener('click', () => {
    if (!entry.hidden) return;
    entry.hidden = false;
    view.revealEntry(entry, entryPreset);
  });

  async function openBadges(username) {
    const request = ++badgeRequest;
    const title = document.getElementById('owner-badges-title');
    title.textContent = 'Badges for @' + username;
    badgeCard.hidden = false;
    badgeOptions.replaceChildren();
    document.getElementById('owner-badge-age').textContent = '';
    badgeStatus.textContent = 'Loading badges…';
    title.focus();
    try {
      const profile = await rpc('dimension_owner_profile_badges', { profile_username: username });
      if (request !== badgeRequest) return;
      if (!profile) {
        badgeStatus.textContent = 'That profile is no longer available.';
        return;
      }
      for (const [id, name] of Object.entries(badges.labels)) {
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = profile.badges.includes(id);
        checkbox.addEventListener('change', async () => {
          const assigned = checkbox.checked;
          checkbox.disabled = true;
          badgeStatus.textContent = '';
          try {
            await rpc('dimension_owner_set_badge', { profile_username: username, badge_id: id, assigned });
            if (request === badgeRequest) badgeStatus.textContent = name + (assigned ? ' added.' : ' removed.');
          } catch {
            checkbox.checked = !assigned;
            if (request === badgeRequest) badgeStatus.textContent = 'Could not update the badge. Try again.';
          } finally {
            checkbox.disabled = false;
          }
        });
        label.append(checkbox, badges.chip(id, name));
        badgeOptions.append(label);
      }
      const age = badges.accountAge(profile.memberSince);
      if (age) document.getElementById('owner-badge-age').textContent = 'Automatic badge · ' + age.label;
      badgeStatus.textContent = '';
    } catch {
      if (request === badgeRequest) badgeStatus.textContent = 'Could not load badges. Try again.';
    }
  }

  let profileQuery = '';
  const profiles = paginatedList({
    listId: 'profiles-list', pagesId: 'profile-pages', feedback: profileStatus,
    fetchRows: start => rpc('dimension_owner_profiles', { search_text: profileQuery, start_at: start }),
    render: profile => {
      const { item, actions } = row('@' + profile.username,
        (profile.name ? profile.name + ' · ' : '') + (profile.published ? 'Published' : 'Draft only'));
      const draft = button('Edit draft', () => { void openProfile(profile.username, false); });
      draft.setAttribute('aria-label', 'Edit draft for @' + profile.username);
      actions.append(draft);
      if (profile.published) {
        const published = button('Edit published', () => { void openProfile(profile.username, true); });
        published.setAttribute('aria-label', 'Edit published profile for @' + profile.username);
        actions.append(published);
      }
      const manageBadges = button('Badges', () => { void openBadges(profile.username); });
      manageBadges.setAttribute('aria-label', 'Manage badges for @' + profile.username);
      actions.append(manageBadges);
      return item;
    },
    empty: 'No matching profiles.',
    failure: 'Could not load member profiles.'
  });

  search.addEventListener('submit', event => {
    event.preventDefault();
    profileQuery = search.elements.query.value.trim();
    void profiles.go(0);
  });

  editForm.addEventListener('input', event => {
    dirty = true;
    if (event.target.id === 'anilist-note') {
      window.dimensionAniList.applyNote(preview.querySelector('.member-anilist'), event.target.value);
      return;
    }
    if (event.target.closest('.member-anilist-appearance')) {
      const { anilistAppearance, anilistTitleColors } = settings.read();
      window.dimensionAniList.applyAppearance(preview.querySelector('.member-anilist'), anilistAppearance, anilistTitleColors);
      return;
    }
    if (['anilistUsername', 'anilistCustomList'].includes(event.target.name)) {
      clearTimeout(anilistPreview);
      anilistPreview = setTimeout(renderPreview, 400);
      return;
    }
    if (event.target.name?.startsWith('visualizer') || event.target.name === 'audioVisualizer') {
      media.updateVisualizer(settings.read());
    } else if (event.target.type !== 'file') renderPreview();
  });
  editForm.addEventListener('submit', async event => {
    event.preventDefault();
    if (!selected || saving) return;
    const current = selected;
    let details;
    try {
      details = {
        name: editForm.elements.displayName.value.trim(),
        ...(current.data.bio && { bio: '' }),
        ...sections.readForSave()
      };
    } catch (error) {
      editStatus.textContent = error.message;
      return;
    }

    ++profileRequest;
    saving = true;
    dirty = false;
    editForm.inert = true;
    editStatus.textContent = '';
    const uploaded = {};
    const uploadedSectionPhotos = [];
    try {
      await settings.ready();
      Object.assign(details, settings.changes());
      await media.uploadChanges(details, uploaded, message => { editStatus.textContent = message; });
      await sections.uploadPhotos(client, current.data.memberId, details.sections, uploadedSectionPhotos);
      editStatus.textContent = 'Saving…';
      current.version = await rpc('dimension_owner_save_profile', {
        ...current.params, expected_version: current.version, details
      });
      const savedPaths = new Set(sections.photoPaths(details.sections));
      sections.discardPhotos(client, sections.photoPaths(current.data.sections).filter(path => !savedPaths.has(path)));
      uploadedSectionPhotos.length = 0;
      sections.commitPhotos(details.sections);
      Object.assign(current.data, details);
      settings.markSaved();
      media.commit(details);
      dirty = false;
      editStatus.textContent = current.params.published_copy ? 'Published profile saved.' : 'Draft saved.';
      if (!current.params.published_copy) void profiles.load();
    } catch (error) {
      sections.discardPhotos(client, uploadedSectionPhotos);
      media.discard(uploaded, current.params);
      dirty = true;
      editStatus.textContent = error instanceof Error || ['22023', '40001'].includes(error.code)
        ? error.message : 'Could not save this profile. Try again.';
    } finally {
      saving = false;
      editForm.inert = false;
    }
  });

  async function initialize() {
    try {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (!data.session) {
        status.textContent = 'Sign in on the members page to open your dashboard.';
        return;
      }
      if (await rpc('dimension_is_owner') !== true) {
        status.textContent = 'This dashboard is only available to the Vortex owner.';
        return;
      }
      status.hidden = true;
      dashboard.hidden = false;
      await Promise.all([keys.go(0), profiles.go(0)]);
    } catch {
      status.textContent = 'Could not verify owner access. Try again.';
    }
  }

  void initialize();
})();
