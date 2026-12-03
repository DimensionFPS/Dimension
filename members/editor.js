(() => {
  const editor = document.getElementById('editor');
  const form = document.getElementById('profile-form');
  const status = document.getElementById('editor-status');
  const preview = document.getElementById('profile-preview');
  const publicLink = document.getElementById('public-profile-link');
  const unpublish = document.getElementById('unpublish-profile');
  const username = document.getElementById('username');
  const displayName = document.getElementById('display-name');
  const nameEffect = document.getElementById('name-effect');
  const nameParticles = document.getElementById('name-particles');
  const nameGlow = document.getElementById('name-glow');
  const visualizerStyle = document.getElementById('visualizer-style');
  const visualizerSensitivity = document.getElementById('visualizer-sensitivity');
  const bio = document.getElementById('bio');
  const fileInput = document.getElementById('avatar');
  const trackInput = document.getElementById('track');
  const removeTrack = document.getElementById('remove-track');
  const removePhoto = document.getElementById('remove-avatar');
  const photoThumbnail = document.getElementById('avatar-thumbnail');
  const photoStatus = document.getElementById('avatar-status');
  const photoAction = document.getElementById('avatar-action');
  const trackStatus = document.getElementById('track-status');
  const trackAction = document.getElementById('track-action');
  const entryBackground = document.getElementById('entry-background');
  const entryColorValue = document.getElementById('entry-color-value');
  const entryPreview = document.getElementById('entry-preview');
  const resetEntryColor = document.getElementById('reset-entry-color');
  const openingAnimation = document.getElementById('opening-animation');
  const audioVisualizer = document.getElementById('audio-visualizer');
  const sectionIconColor = document.getElementById('section-icon-color');
  const previewOpening = document.getElementById('preview-opening');
  const entryPreviewName = document.getElementById('entry-preview-name');
  const sectionsEditor = window.dimensionSectionsEditor;
  const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
  let state = null;
  let previewUrl = null;
  let savedPhotoUrl = null;
  let photoRequest = 0;

  function close() {
    state = null;
    window.dimensionSocialEditor.close();
    editor.hidden = true;
    preview.hidden = true;
    publicLink.hidden = true;
    unpublish.hidden = true;
    form.reset();
    updateEntryPreview();
    sectionsEditor.load([]);
    username.readOnly = false;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    if (savedPhotoUrl) URL.revokeObjectURL(savedPhotoUrl);
    savedPhotoUrl = null;
    photoRequest++;
    updatePhotoPicker(null);
    updateTrackPicker();
  }

  function updateLinks(profile) {
    username.readOnly = Boolean(profile);
    publicLink.hidden = !profile?.published;
    unpublish.hidden = !profile?.published;
    if (profile?.published) publicLink.href = '/u/' + profile.username;
    else publicLink.removeAttribute('href');
  }

  async function open(client, hasDiscord) {
    const current = { client, profile: null, removeAvatar: false, removeTrack: false };
    state = current;
    try {
      const { data, error } = await client.rpc('dimension_my_profile');
      if (error) throw error;
      if (state !== current) return;
      current.profile = data;
      current.badges = data?.badges;
      current.memberSince = data?.memberSince;
      if (data) {
        username.value = data.username;
        displayName.value = data.draft.name;
        bio.value = data.draft.bio;
      }
      entryBackground.value = data?.draft.entryBackground || entryBackground.defaultValue;
      openingAnimation.value = data?.draft.openingAnimation || 'fade';
      audioVisualizer.checked = data?.draft.audioVisualizer !== false;
      nameEffect.value = data?.draft.nameEffect || 'none';
      if (!nameEffect.value) nameEffect.value = 'none';
      nameParticles.value = window.dimensionProfile.nameParticleStyle(data?.draft);
      nameGlow.checked = data?.draft.nameGlow === true;
      visualizerStyle.value = data?.draft.visualizerStyle || 'bars';
      if (!visualizerStyle.value) visualizerStyle.value = 'bars';
      visualizerSensitivity.value = data?.draft.visualizerSensitivity || 'balanced';
      if (!visualizerSensitivity.value) visualizerSensitivity.value = 'balanced';
      if (!openingAnimation.value) openingAnimation.value = 'fade';
      updateVisualizerControls();
      updateEntryPreview();
      sectionIconColor.value = data?.draft.sectionIconColor || sectionIconColor.defaultValue;
      sectionsEditor.load(data?.draft.sections, data?.draft.customLinks);
      updateLinks(data);
      updateTrackPicker();
      status.textContent = '';
      editor.hidden = false;
      refreshSavedPhoto(current);
      window.dimensionSocialEditor.open(client, connections => {
        if (state !== current) return;
        current.connections = connections;
        renderPreview();
      }, hasDiscord);
    } catch {
      document.getElementById('status').textContent = 'Signed in, but the profile editor could not load. Ask the site owner to check the profile setup.';
    }
  }

  function readForm() {
    if (!form.reportValidity()) return null;
    const avatar = state.removeAvatar ? null : state.profile?.draft.avatar || null;
    const track = state.removeTrack ? null : state.profile?.draft.track || null;
    const { sections, customLinks } = sectionsEditor.readForSave();
    return {
      name: displayName.value.trim(), bio: bio.value.trim(), avatar, track, sections, customLinks,
      entryBackground: entryBackground.value, openingAnimation: openingAnimation.value,
      nameEffect: nameEffect.value,
      nameParticles: nameParticles.value,
      nameGlow: nameGlow.checked,
      visualizerStyle: visualizerStyle.value,
      visualizerSensitivity: visualizerSensitivity.value,
      audioVisualizer: audioVisualizer.checked,
      sectionIconColor: sectionIconColor.value
    };
  }

  function updateVisualizerControls() {
    visualizerStyle.disabled = visualizerSensitivity.disabled = !audioVisualizer.checked;
  }
  audioVisualizer.addEventListener('change', updateVisualizerControls);

  function updateEntryPreview() {
    for (const animation of entryPreview.getAnimations()) animation.cancel();
    entryPreview.hidden = false;
    window.dimensionProfile.setEntryColor(entryPreview, entryBackground.value);
    entryColorValue.value = entryBackground.value;
    resetEntryColor.disabled = entryBackground.value === entryBackground.defaultValue;
  }

  entryBackground.addEventListener('input', updateEntryPreview);
  openingAnimation.addEventListener('change', updateEntryPreview);
  previewOpening.addEventListener('click', () => {
    if (entryPreview.getAnimations().length) return;
    entryPreviewName.textContent = displayName.value.trim() || 'Your profile';
    entryPreview.hidden = false;
    window.dimensionProfile.revealEntry(entryPreview, openingAnimation.value);
  });
  resetEntryColor.addEventListener('click', () => {
    entryBackground.value = entryBackground.defaultValue;
    updateEntryPreview();
    entryBackground.focus();
  });

  function selectedPhoto() {
    const file = fileInput.files[0];
    if (file && (!Object.hasOwn(extensions, file.type) || file.size > 5000000 || file.size === 0)) {
      throw new Error('Choose a JPG, PNG, WebP, or GIF up to 5 MB.');
    }
    return file;
  }

  fileInput.addEventListener('change', () => {
    if (!state) return;
    if (fileInput.files.length) state.removeAvatar = false;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    try {
      const file = selectedPhoto();
      if (file) previewUrl = URL.createObjectURL(file);
    } catch (error) {
      status.textContent = error.message;
    }
    renderPreview();
  });

  trackInput.addEventListener('change', () => {
    if (!state) return;
    if (trackInput.files.length) state.removeTrack = false;
    updateTrackPicker();
  });

  removeTrack.addEventListener('click', () => {
    if (!state) return;
    state.removeTrack = true;
    trackInput.value = '';
    updateTrackPicker();
    status.textContent = 'Track marked for removal. Save your draft or publish when ready.';
  });

  removePhoto.addEventListener('click', () => {
    if (!state) return;
    state.removeAvatar = true;
    fileInput.value = '';
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    renderPreview();
    status.textContent = 'Photo marked for removal. Save your draft or publish when ready.';
  });

  function updatePhotoPicker(url) {
    const selected = fileInput.files[0];
    const saved = state?.profile?.draft.avatar;
    const hasPhoto = !state?.removeAvatar && Boolean(selected || saved);
    photoThumbnail.hidden = !url;
    if (!url) photoThumbnail.removeAttribute('src');
    else if (photoThumbnail.getAttribute('src') !== url) photoThumbnail.src = url;
    const label = selected?.name || (hasPhoto ? 'Current photo' : 'No photo selected');
    if (photoStatus.textContent !== label) photoStatus.textContent = label;
    photoAction.textContent = hasPhoto ? 'Replace photo' : 'Choose photo';
    removePhoto.hidden = !hasPhoto;
  }

  function updateTrackPicker() {
    const selected = trackInput.files[0];
    const hasTrack = !state?.removeTrack && Boolean(selected || state?.profile?.draft.track);
    trackStatus.textContent = selected?.name || (hasTrack ? 'MP3 uploaded' : 'No track selected');
    trackAction.textContent = hasTrack ? 'Replace MP3' : 'Choose MP3';
    removeTrack.hidden = !hasTrack;
  }

  function renderPreview() {
    if (!state) return;
    const avatarUrl = state.removeAvatar ? null : previewUrl || savedPhotoUrl;
    updatePhotoPicker(avatarUrl);
    window.dimensionProfile.render(preview, {
      name: displayName.value.trim() || 'Your display name',
      nameEffect: nameEffect.value,
      nameParticles: nameParticles.value,
      nameGlow: nameGlow.checked,
      bio: bio.value.trim(),
      connections: state.connections,
      badges: state.badges,
      memberSince: state.memberSince,
      ...sectionsEditor.read(),
      sectionIconColor: sectionIconColor.value
    }, avatarUrl);
  }

  async function refreshSavedPhoto(current) {
    const request = ++photoRequest;
    if (savedPhotoUrl) URL.revokeObjectURL(savedPhotoUrl);
    savedPhotoUrl = null;
    renderPreview();
    const url = await window.dimensionProfile.loadAvatar(current.client, current.profile?.draft.avatar).catch(() => null);
    if (state !== current || request !== photoRequest) {
      if (url) URL.revokeObjectURL(url);
      return;
    }
    savedPhotoUrl = url;
    renderPreview();
  }

  form.addEventListener('input', event => {
    if (event.target !== fileInput) renderPreview();
  });

  async function save(action) {
    if (!state || form.inert) return;
    const current = state;
    const bucket = current.client.storage.from('dimension-avatars');
    const tracks = current.client.storage.from('dimension-tracks');
    let uploaded = null;
    let uploadedTrack = null;
    try {
      const details = action === 'unpublish' ? null : readForm();
      if (!details && action !== 'unpublish') return;
      form.inert = true;
      status.textContent = 'Saving…';
      const file = details && selectedPhoto();
      const track = details && trackInput.files[0];
      if (track) await window.dimensionMusicUpload.checkFile(track);
      if (file) {
        const path = crypto.randomUUID() + '.' + extensions[file.type];
        const { error } = await bucket.upload(path, file, { cacheControl: '60', contentType: file.type });
        if (error) throw new Error('Could not upload that photo.');
        uploaded = path;
        details.avatar = path;
      }

      if (track) {
        uploadedTrack = await window.dimensionMusicUpload.upload(current.client, track, percent => {
          status.textContent = 'Uploading music… ' + percent + '%';
        });
        details.track = uploadedTrack;
      }

      const { data, error } = await current.client.rpc('dimension_save_profile', {
        profile_username: username.value.trim(),
        details,
        action
      });
      if (error) {
        const message = error.code === '23505' ? 'That username is already taken.'
          : error.code === '22023' || error.code === '42501' ? error.message
          : 'Could not save the profile. Try again.';
        throw new Error(message);
      }

      const abandonedPhotos = new Set([current.profile?.draft.avatar, current.profile?.publicAvatar]);
      const abandonedTracks = new Set([current.profile?.draft.track, current.profile?.publicTrack]);
      current.profile = data;
      uploaded = null;
      uploadedTrack = null;
      if (state !== current) return;
      if (action !== 'unpublish') {
        current.removeAvatar = false;
        fileInput.value = '';
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = null;
        refreshSavedPhoto(current);
        current.removeTrack = false;
        trackInput.value = '';
        updateTrackPicker();
      }
      if (data) username.value = data.username;
      updateLinks(data);
      status.textContent = action === 'publish' ? 'Your profile is published.'
        : action === 'unpublish' ? 'Profile unpublished.' : 'Draft saved.';
      abandonedPhotos.delete(undefined);
      abandonedPhotos.delete(null);
      abandonedPhotos.delete(data?.draft.avatar);
      abandonedPhotos.delete(data?.publicAvatar);
      if (abandonedPhotos.size) void bucket.remove([...abandonedPhotos]).catch(() => {});
      for (const path of abandonedTracks) {
        if (path && path !== data?.draft.track && path !== data?.publicTrack) void tracks.remove([path]).catch(() => {});
      }
    } catch (error) {
      if (uploaded) void bucket.remove([uploaded]).catch(() => {});
      if (uploadedTrack) void tracks.remove([uploadedTrack]).catch(() => {});
      if (state === current) status.textContent = error.message;
    } finally {
      form.inert = false;
    }
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    void save(event.submitter?.value === 'publish' ? 'publish' : 'draft');
  });
  unpublish.addEventListener('click', () => { void save('unpublish'); });
  window.dimensionEditor = { open, close };
})();
