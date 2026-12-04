(() => {
  const editor = document.getElementById('editor');
  const form = document.getElementById('profile-form');
  const status = document.getElementById('editor-status');
  const preview = document.getElementById('profile-preview');
  const previewMusic = document.getElementById('preview-music');
  const previewAudio = window.dimensionMusicPlayer.createAudio();
  const previewVisualizer = window.dimensionMusicPlayer.visualizer(previewAudio);
  const publicLink = document.getElementById('public-profile-link');
  const unpublish = document.getElementById('unpublish-profile');
  const username = document.getElementById('username');
  const displayName = document.getElementById('display-name');
  const nameEffect = document.getElementById('name-effect');
  const nameParticles = document.getElementById('name-particles');
  const anilist = window.dimensionAniList?.editor(form);
  if (!anilist) form.querySelector('.member-anilist-settings').hidden = true;
  const emberColor = document.getElementById('ember-color');
  const emberSettings = document.getElementById('ember-settings');
  const backgroundEffect = document.getElementById('background-effect');
  const effects = window.dimensionProfileEffects;
  const showEffects = effects.player(document.getElementById('preview-effects'));
  for (const [value, label] of effects.options) backgroundEffect.add(new Option(label, value));
  const typingSettings = document.getElementById('typing-settings');
  const typingSpeed = document.getElementById('typing-speed');
  const typingSpeedValue = document.getElementById('typing-speed-value');
  const glowParts = document.getElementById('glow-parts');
  const profileView = window.dimensionProfile;
  const frameStyle = document.getElementById('photo-frame-style');
  const frameColor = document.getElementById('photo-frame-color');
  const frameWidth = document.getElementById('photo-frame-width');
  const frameOptions = document.getElementById('photo-frame-options');
  const frameWidthValue = document.getElementById('photo-frame-width-value');
  const frameFields = frameStyle.closest('.editor-frame-fields');
  const visualizerStyle = document.getElementById('visualizer-style');
  const visualizerSensitivity = document.getElementById('visualizer-sensitivity');
  const visualizerColor = document.getElementById('visualizer-color');
  const layout = window.dimensionProfileLayout.editor(document.getElementById('profile-layout-settings'));
  const cursor = window.dimensionCursor;
  const cursorPanel = document.getElementById('cursor-settings');
  const cursorTrail = document.getElementById('cursor-trail');
  const cursorColor = document.getElementById('cursor-color');
  const cursorHotspot = document.getElementById('cursor-hotspot');
  const cursorFile = document.getElementById('cursor-file');
  const cursorImage = document.getElementById('cursor-image');
  const removeCursor = document.getElementById('remove-cursor');
  const cursorHotspotRow = document.getElementById('cursor-hotspot-row');
  const previewCursor = cursor.player(preview);
  const fileInput = document.getElementById('avatar');
  const trackInput = document.getElementById('track');
  const backgroundInput = document.getElementById('background');
  const backgroundStatus = document.getElementById('background-status');
  const backgroundAction = document.getElementById('background-action');
  const removeBackground = document.getElementById('remove-background');
  const backgrounds = window.dimensionBackground;
  const showBackground = backgrounds.player(
    document.getElementById('preview-background'), document.getElementById('preview-background-toggle')
  );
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
  let anilistPreview;

  function glowControl(label, input) {
    const wrapper = document.createElement('label');
    wrapper.append(label, input);
    return wrapper;
  }

  const glowInputs = new Map(profileView.glowParts.map(({ key, label }) => {
    const group = document.createElement('fieldset');
    group.className = 'editor-glow-part';
    const legend = document.createElement('legend');
    legend.textContent = label;
    const color = document.createElement('input');
    color.type = 'color';
    color.setAttribute('aria-label', label + ' glow color');
    const intensity = document.createElement('input');
    intensity.type = 'range';
    intensity.min = 0;
    intensity.max = 100;
    intensity.setAttribute('aria-label', label + ' glow intensity');
    const value = document.createElement('span');
    value.className = 'editor-glow-value';
    const intensityField = glowControl('Intensity', intensity);
    intensityField.prepend(value);
    group.append(legend, glowControl('Color', color), intensityField);
    glowParts.append(group);
    return [key, { color, intensity, value }];
  }));

  function updateGlowValues() {
    for (const { intensity, value } of glowInputs.values()) {
      value.textContent = intensity.value === '0' ? 'Off' : intensity.value + '%';
      intensity.setAttribute('aria-valuetext', value.textContent);
    }
  }

  function loadGlows(profile) {
    for (const [key, setting] of Object.entries(profileView.glowSettings(profile))) {
      const controls = glowInputs.get(key);
      controls.color.value = setting.color;
      controls.intensity.value = setting.intensity;
    }
    updateGlowValues();
  }

  function readGlows() {
    return Object.fromEntries(Array.from(glowInputs, ([key, { color, intensity }]) =>
      [key, { color: color.value, intensity: intensity.valueAsNumber }]));
  }

  function updateFrameSettings() {
    frameOptions.hidden = frameStyle.value === 'none';
    frameWidthValue.value = frameWidth.value + ' px';
    frameWidth.setAttribute('aria-valuetext', frameWidth.value + ' pixels');
  }

  function readFrame() {
    return { style: frameStyle.value, color: frameColor.value, width: frameWidth.valueAsNumber };
  }

  function updateTypingSettings() {
    typingSettings.hidden = nameEffect.value !== 'typing';
    typingSpeedValue.value = typingSpeed.value + ' ms per character';
    typingSpeed.setAttribute('aria-valuetext', typingSpeed.value + ' milliseconds per character');
  }

  nameEffect.addEventListener('input', updateTypingSettings);
  typingSpeed.addEventListener('input', updateTypingSettings);
  document.getElementById('replay-typing').addEventListener('click', renderPreview);

  function readCursor() {
    return {
      trail: cursorTrail.value, color: cursorColor.value,
      hotspot: cursorHotspot.value, image: state?.cursorImage || null
    };
  }

  function updateCursor() {
    const config = readCursor();
    cursorColor.disabled = config.trail === 'none';
    cursorImage.hidden = removeCursor.hidden = cursorHotspotRow.hidden = !config.image;
    if (config.image) {
      if (cursorImage.getAttribute('src') !== config.image) cursorImage.src = config.image;
    } else {
      cursorImage.removeAttribute('src');
    }
    previewCursor(config);
  }

  function loadCursor(value) {
    const config = cursor.settings(value);
    cursorTrail.value = config.trail;
    cursorColor.value = config.color;
    cursorHotspot.value = config.hotspot;
    state.cursorImage = config.image;
    updateCursor();
  }

  cursorFile.addEventListener('change', () => {
    const file = cursorFile.files[0];
    const current = state;
    if (!current || !file) return;
    status.textContent = 'Preparing cursor…';
    const upload = cursor.resizeImage(file).then(image => {
      if (state !== current || current.cursorUpload !== upload) return false;
      current.cursorImage = image;
      status.textContent = 'Cursor ready. Save your draft or publish to keep it.';
      updateCursor();
      return true;
    }).catch(error => {
      if (state === current && current.cursorUpload === upload) status.textContent = error.message;
      return false;
    }).finally(() => {
      if (current.cursorUpload === upload) {
        current.cursorUpload = null;
        if (state === current) cursorFile.value = '';
      }
    });
    current.cursorUpload = upload;
  });

  removeCursor.addEventListener('click', () => {
    if (!state) return;
    state.cursorUpload = null;
    state.cursorImage = null;
    cursorFile.value = '';
    updateCursor();
    status.textContent = 'Cursor marked for removal. Save your draft or publish to apply it.';
  });

  let previewTrack;
  let previewTrackUrl;
  let previewTrackRequest = 0;

  function refreshPreviewRing() {
    previewVisualizer.attach(preview, {
      audioVisualizer: Boolean(previewTrack) && audioVisualizer.checked,
      visualizerStyle: visualizerStyle.value,
      visualizerSensitivity: visualizerSensitivity.value,
      visualizerColor: visualizerColor.value
    });
  }

  function updatePreviewMusicButton() {
    previewMusic.textContent = previewAudio.paused ? 'Play preview music' : 'Pause preview music';
  }

  async function setPreviewTrack(source) {
    if (source === previewTrack) return;
    const request = ++previewTrackRequest;
    const current = state;
    previewTrack = source;
    previewAudio.pause();
    if (previewTrackUrl) URL.revokeObjectURL(previewTrackUrl);
    previewTrackUrl = null;
    previewAudio.removeAttribute('src');
    previewAudio.load();
    previewMusic.hidden = !source;
    previewMusic.disabled = true;
    refreshPreviewRing();
    updatePreviewMusicButton();
    if (!source) return;

    try {
      if (source instanceof File) {
        previewTrackUrl = URL.createObjectURL(source);
        previewAudio.src = previewTrackUrl;
      } else {
        const { data, error } = await current.client.storage.from('dimension-tracks').createSignedUrl(source, 3600);
        if (request !== previewTrackRequest || current !== state) return;
        if (error || !data?.signedUrl) throw error || new Error('Missing preview URL.');
        previewAudio.src = data.signedUrl;
      }
      previewMusic.disabled = false;
    } catch {
      if (request !== previewTrackRequest || current !== state) return;
      previewMusic.textContent = 'Music preview unavailable';
    }
  }

  previewMusic.addEventListener('click', () => {
    if (!previewAudio.paused) {
      previewAudio.pause();
      return;
    }
    previewVisualizer.resume();
    previewAudio.play().catch(() => { status.textContent = 'Could not play that track in the preview.'; });
  });
  previewAudio.addEventListener('playing', updatePreviewMusicButton);
  previewAudio.addEventListener('pause', updatePreviewMusicButton);
  previewAudio.addEventListener('error', () => {
    if (previewTrack) status.textContent = 'Could not play that track in the preview.';
  });

  let backgroundSelection;
  let savedBackground;
  let backgroundLoad;

  function clearBackgroundSelection(current) {
    if (!backgroundSelection) return;
    URL.revokeObjectURL(backgroundSelection.url);
    if (current && backgroundSelection.asset) {
      void backgrounds.discard(current.client, backgroundSelection.asset).catch(() => {});
    }
    backgroundSelection = undefined;
  }

  function clearSavedBackground() {
    backgroundLoad?.abort();
    if (savedBackground) URL.revokeObjectURL(savedBackground.url);
    savedBackground = undefined;
  }

  function updateBackgroundPicker() {
    const asset = state?.profile?.draft?.background;
    const selected = state?.removeBackground ? null : backgroundSelection || savedBackground;
    showBackground(selected?.url, selected?.type);
    const hasBackground = !state?.removeBackground && Boolean(backgroundSelection || asset);
    backgroundStatus.textContent = backgroundSelection?.file.name || (hasBackground ? 'Current background' : 'No background selected');
    backgroundAction.textContent = hasBackground ? 'Replace background' : 'Choose background';
    removeBackground.hidden = !hasBackground;
  }

  async function loadSavedBackground(current) {
    const asset = current.profile?.draft?.background;
    if (!asset) return;
    const controller = new AbortController();
    backgroundLoad = controller;
    try {
      const url = await backgrounds.load(current.client, asset, controller.signal);
      if (state !== current || controller.signal.aborted) {
        URL.revokeObjectURL(url);
        return;
      }
      savedBackground = { url, type: backgrounds.format(asset) };
      updateBackgroundPicker();
    } catch {
      if (state === current && !controller.signal.aborted && !backgroundSelection && !current.removeBackground) {
        backgroundStatus.textContent = 'Saved background preview unavailable';
      }
    }
  }

  backgroundInput.addEventListener('change', () => {
    if (!state || !backgroundInput.files.length) return;
    clearBackgroundSelection(state);
    const file = backgroundInput.files[0];
    try {
      backgrounds.checkFile(file);
      backgroundSelection = { file, url: URL.createObjectURL(file), type: file.type };
      state.removeBackground = false;
      status.textContent = '';
    } catch (error) {
      backgroundInput.value = '';
      status.textContent = error.message;
    }
    updateBackgroundPicker();
  });

  removeBackground.addEventListener('click', () => {
    if (!state) return;
    state.removeBackground = true;
    backgroundInput.value = '';
    clearBackgroundSelection(state);
    updateBackgroundPicker();
    status.textContent = 'Background marked for removal. Save your draft or publish when ready.';
  });

  function close() {
    clearTimeout(anilistPreview);
    void setPreviewTrack(null);
    showEffects('none');
    clearBackgroundSelection(state);
    clearSavedBackground();
    state = null;
    updateBackgroundPicker();
    window.dimensionSocialEditor.close();
    editor.hidden = true;
    preview.hidden = true;
    publicLink.hidden = true;
    unpublish.hidden = true;
    form.reset();
    updateCursor();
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

  async function open(client, hasDiscord, profile) {
    const current = { client, profile: null, removeAvatar: false, removeTrack: false };
    state = current;
    try {
      const { data, error } = await profile;
      if (error) throw error;
      if (state !== current) return;
      current.profile = data;
      current.badges = data?.badges;
      current.memberSince = data?.memberSince;
      if (data) {
        username.value = data.username;
        displayName.value = data.draft.name;
      }
      entryBackground.value = data?.draft.entryBackground || entryBackground.defaultValue;
      openingAnimation.value = data?.draft.openingAnimation || 'fade';
      audioVisualizer.checked = data?.draft.audioVisualizer !== false;
      nameEffect.value = data?.draft.nameEffect || 'none';
      if (!nameEffect.value) nameEffect.value = 'none';
      nameParticles.value = window.dimensionProfile.nameParticleStyle(data?.draft);
      anilist?.load(data?.draft);
      emberColor.value = profileView.emberColor(data?.draft.emberColor);
      emberSettings.hidden = nameParticles.value !== 'embers';
      backgroundEffect.value = effects.normalize(data?.draft.backgroundEffect);
      showEffects(backgroundEffect.value);
      typingSpeed.value = profileView.typingSpeed(data?.draft.typingSpeed);
      updateTypingSettings();
      loadGlows(data?.draft);
      const frame = profileView.photoFrameSettings(data?.draft?.profileBorder);
      frameStyle.value = frame.style;
      frameColor.value = frame.color;
      frameWidth.value = frame.width;
      updateFrameSettings();
      loadCursor(data?.draft.cursorSettings);
      layout.load(data?.draft);
      visualizerStyle.value = data?.draft.visualizerStyle || 'bars';
      if (!visualizerStyle.value) visualizerStyle.value = 'bars';
      visualizerSensitivity.value = data?.draft.visualizerSensitivity || 'balanced';
      if (!visualizerSensitivity.value) visualizerSensitivity.value = 'balanced';
      visualizerColor.value = data?.draft.visualizerColor || visualizerColor.defaultValue;
      if (!openingAnimation.value) openingAnimation.value = 'fade';
      updateVisualizerControls();
      updateEntryPreview();
      sectionIconColor.value = data?.draft.sectionIconColor || sectionIconColor.defaultValue;
      sectionsEditor.load(window.dimensionProfile.profileSections(data?.draft), data?.draft.customLinks, client);
      updateLinks(data);
      updateTrackPicker();
      status.textContent = '';
      editor.hidden = false;
      refreshSavedPhoto(current);
      updateBackgroundPicker();
      void loadSavedBackground(current);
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
      name: displayName.value.trim(), avatar, track, sections, customLinks,
      entryBackground: entryBackground.value, openingAnimation: openingAnimation.value,
      nameEffect: nameEffect.value,
      nameParticles: nameParticles.value,
      ...anilist?.read(),
      emberColor: emberColor.value,
      backgroundEffect: backgroundEffect.value,
      glows: readGlows(),
      profileBorder: readFrame(),
      typingSpeed: typingSpeed.valueAsNumber,
      cursorSettings: readCursor(),
      profileLayout: layout.read(),
      ...layout.readColors(),
      visualizerStyle: visualizerStyle.value,
      visualizerSensitivity: visualizerSensitivity.value,
      visualizerColor: visualizerColor.value,
      audioVisualizer: audioVisualizer.checked,
      sectionIconColor: sectionIconColor.value
    };
  }

  function updateVisualizerControls() {
    visualizerStyle.disabled = visualizerSensitivity.disabled = visualizerColor.disabled = !audioVisualizer.checked;
  }
  audioVisualizer.addEventListener('change', updateVisualizerControls);

  function updateEntryPreview() {
    for (const animation of entryPreview.getAnimations()) animation.cancel();
    window.dimensionProfile.prepareEntrySurface(entryPreview, openingAnimation.value);
    void window.dimensionProfile.setEntryAvatar(entryPreview, state?.removeAvatar ? null : previewUrl || savedPhotoUrl);
    entryPreview.hidden = false;
    window.dimensionProfile.setEntryColor(entryPreview, entryBackground.value);
    entryColorValue.value = entryBackground.value;
    entryBackground.disabled = openingAnimation.value === 'kon';
    resetEntryColor.disabled = entryBackground.disabled || entryBackground.value === entryBackground.defaultValue;
  }

  entryBackground.addEventListener('input', updateEntryPreview);
  openingAnimation.addEventListener('change', updateEntryPreview);
  previewOpening.addEventListener('click', () => {
    if (entryPreview.getAnimations().length || entryPreview.hasAttribute('data-entry-playing')) return;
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
    void setPreviewTrack(hasTrack ? selected || state.profile.draft.track : null);
  }

  function renderPreview() {
    if (!state) return;
    const avatarUrl = state.removeAvatar ? null : previewUrl || savedPhotoUrl;
    updatePhotoPicker(avatarUrl);
    void window.dimensionProfile.setEntryAvatar(entryPreview, avatarUrl);
    window.dimensionProfile.render(preview, {
      name: displayName.value.trim() || 'Your display name',
      nameEffect: nameEffect.value,
      nameParticles: nameParticles.value,
      ...anilist?.read(),
      emberColor: emberColor.value,
      glows: readGlows(),
      profileBorder: readFrame(),
      typingSpeed: typingSpeed.valueAsNumber,
      profileLayout: layout.read(),
      connections: state.connections,
      badges: state.badges,
      memberSince: state.memberSince,
      ...sectionsEditor.read(),
      sectionIconColor: sectionIconColor.value
    }, avatarUrl, sectionsEditor.loadPhoto);
    refreshPreviewRing();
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
    if (event.target.id === 'anilist-note') {
      window.dimensionAniList.applyNote(preview.querySelector('.member-anilist'), event.target.value);
      return;
    }
    if (event.target.closest('.member-anilist-appearance')) {
      const { anilistAppearance, anilistTitleColors } = anilist.read();
      window.dimensionAniList.applyAppearance(preview.querySelector('.member-anilist'), anilistAppearance, anilistTitleColors);
      return;
    }
    if (['anilistUsername', 'anilistCustomList'].includes(event.target.name)) {
      clearTimeout(anilistPreview);
      anilistPreview = setTimeout(renderPreview, 400);
      return;
    }
    if (event.target === nameParticles) emberSettings.hidden = nameParticles.value !== 'embers';
    if (event.target === emberColor) {
      preview.style.setProperty('--ember-color', emberColor.value);
      return;
    }
    if (event.target === backgroundEffect) {
      showEffects(backgroundEffect.value);
      return;
    }
    if ([audioVisualizer, visualizerStyle, visualizerSensitivity, visualizerColor].includes(event.target)) {
      refreshPreviewRing();
      if (!previewAudio.paused) previewVisualizer.resume();
    } else if (cursorPanel.contains(event.target)) {
      if (event.target !== cursorFile) updateCursor();
    } else if (glowParts.contains(event.target)) {
      updateGlowValues();
      profileView.applyGlows(preview, { glows: readGlows() });
    } else if (frameFields.contains(event.target)) {
      updateFrameSettings();
      const header = preview.querySelector('.member-profile-header');
      if (header) profileView.applyPhotoFrame(header, readFrame());
    } else if (event.target !== fileInput) renderPreview();
  });

  async function save(action) {
    if (!state || form.inert) return;
    const current = state;
    const bucket = current.client.storage.from('dimension-avatars');
    const tracks = current.client.storage.from('dimension-tracks');
    let uploaded = null;
    let uploadedTrack = null;
    const uploadedSectionPhotos = [];
    try {
      if (action !== 'unpublish' && current.cursorUpload) {
        form.inert = true;
        const ready = await current.cursorUpload;
        form.inert = false;
        if (!ready || state !== current) return;
      }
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

      if (details && current.removeBackground) details.background = null;
      if (details && backgroundSelection) {
        const selection = backgroundSelection;
        selection.asset ||= await backgrounds.upload(current.client, selection.file, percent => {
          status.textContent = percent === 100 ? 'Finishing background upload…' : 'Uploading background… ' + percent + '%';
        });
        details.background = selection.asset;
      }

      if (details) await sectionsEditor.uploadPhotos(current.client, null, details.sections, uploadedSectionPhotos);
      const previousSectionPhotos = sectionsEditor.photoPaths(current.profile?.draft?.sections);
      if (current.profile?.published && action !== 'draft') {
        const { data: publicProfile } = await Promise.resolve(current.client.rpc('dimension_public_profile', {
          profile_username: current.profile.username
        })).catch(() => ({}));
        previousSectionPhotos.push(...sectionsEditor.photoPaths(publicProfile?.sections));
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
      const abandonedBackgrounds = new Set([current.profile?.draft?.background, current.profile?.publicBackground]);
      current.profile = data;
      const savedSectionPhotos = new Set(sectionsEditor.photoPaths(data?.draft?.sections));
      sectionsEditor.discardPhotos(current.client, previousSectionPhotos.filter(path => !savedSectionPhotos.has(path)));
      uploadedSectionPhotos.length = 0;
      uploaded = null;
      uploadedTrack = null;
      if (state !== current) return;
      if (action !== 'unpublish') {
        sectionsEditor.commitPhotos(details.sections);
        if (backgroundSelection || current.removeBackground) {
          clearSavedBackground();
          savedBackground = backgroundSelection;
          backgroundSelection = undefined;
          current.removeBackground = false;
          backgroundInput.value = '';
          updateBackgroundPicker();
        }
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
      for (const asset of abandonedBackgrounds) {
        if (asset && asset !== data?.draft?.background && asset !== data?.publicBackground) {
          void backgrounds.discard(current.client, asset).catch(() => {});
        }
      }
    } catch (error) {
      sectionsEditor.discardPhotos(current.client, uploadedSectionPhotos);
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
