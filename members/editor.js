(() => {
  const editor = document.getElementById('editor');
  const form = document.getElementById('profile-form');
  const status = document.getElementById('editor-status');
  const preview = document.getElementById('profile-preview');
  const publicLink = document.getElementById('public-profile-link');
  const unpublish = document.getElementById('unpublish-profile');
  const username = document.getElementById('username');
  const displayName = document.getElementById('display-name');
  const bio = document.getElementById('bio');
  const fileInput = document.getElementById('avatar');
  const trackInput = document.getElementById('track');
  const removeTrack = document.getElementById('remove-track');
  const removePhoto = document.getElementById('remove-avatar');
  const linkFields = [...form.querySelectorAll('.link-fields input')];
  const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  let state = null;
  let previewUrl = null;
  let savedPhotoUrl = null;
  let photoRequest = 0;

  function close() {
    state = null;
    editor.hidden = true;
    preview.hidden = true;
    publicLink.hidden = true;
    unpublish.hidden = true;
    form.reset();
    username.readOnly = false;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    if (savedPhotoUrl) URL.revokeObjectURL(savedPhotoUrl);
    savedPhotoUrl = null;
    photoRequest++;
  }

  function updateLinks(profile) {
    username.readOnly = Boolean(profile);
    publicLink.hidden = !profile?.published;
    unpublish.hidden = !profile?.published;
    if (profile?.published) publicLink.href = '/u/' + profile.username;
    else publicLink.removeAttribute('href');
  }

  async function open(client) {
    const current = { client, profile: null, removeAvatar: false, removeTrack: false };
    state = current;
    try {
      const { data, error } = await client.rpc('dimension_my_profile');
      if (error) throw error;
      if (state !== current) return;
      current.profile = data;
      if (data) {
        username.value = data.username;
        displayName.value = data.draft.name;
        bio.value = data.draft.bio;
        (data.draft.links || []).forEach((link, index) => {
          linkFields[index * 2].value = link.label;
          linkFields[index * 2 + 1].value = link.url;
        });
      }
      updateLinks(data);
      removePhoto.hidden = !data?.draft.avatar;
      removeTrack.hidden = !data?.draft.track;
      status.textContent = '';
      editor.hidden = false;
      refreshSavedPhoto(current);
    } catch {
      document.getElementById('status').textContent = 'Signed in, but the profile editor could not load. Ask the site owner to check the profile setup.';
    }
  }

  function readForm() {
    if (!form.reportValidity()) return null;
    const links = [];
    for (let i = 0; i < linkFields.length; i += 2) {
      const label = linkFields[i].value.trim();
      const url = linkFields[i + 1].value.trim();
      if (!label && !url) continue;
      const href = window.dimensionProfile.httpsLink(url);
      if (!label || !href) throw new Error('Each social link needs a label and an HTTPS URL.');
      links.push({ label, url: href });
    }
    const avatar = state.removeAvatar ? null : state.profile?.draft.avatar || null;
    const track = state.removeTrack ? null : state.profile?.draft.track || null;
    return { name: displayName.value.trim(), bio: bio.value.trim(), links, avatar, track };
  }

  function selectedPhoto() {
    const file = fileInput.files[0];
    if (file && (!Object.hasOwn(extensions, file.type) || file.size > 5000000 || file.size === 0)) {
      throw new Error('Choose a JPG, PNG, or WebP photo up to 5 MB.');
    }
    return file;
  }

  fileInput.addEventListener('change', () => {
    if (!state) return;
    if (fileInput.files.length) state.removeAvatar = false;
    removePhoto.hidden = !fileInput.files.length && !state.profile?.draft.avatar;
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
    removeTrack.hidden = !trackInput.files.length && !state.profile?.draft.track;
  });

  removeTrack.addEventListener('click', () => {
    if (!state) return;
    state.removeTrack = true;
    trackInput.value = '';
    removeTrack.hidden = true;
    status.textContent = 'Track marked for removal. Save your draft or publish when ready.';
  });

  removePhoto.addEventListener('click', () => {
    if (!state) return;
    state.removeAvatar = true;
    fileInput.value = '';
    removePhoto.hidden = true;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    renderPreview();
    status.textContent = 'Photo marked for removal. Save your draft or publish when ready.';
  });

  function renderPreview() {
    if (!state) return;
    const links = [];
    for (let i = 0; i < linkFields.length; i += 2) {
      const label = linkFields[i].value.trim();
      const url = window.dimensionProfile.httpsLink(linkFields[i + 1].value.trim());
      if (label && url) links.push({ label, url });
    }
    window.dimensionProfile.render(preview, {
      name: displayName.value.trim() || 'Your display name',
      bio: bio.value.trim(),
      links
    }, state.removeAvatar ? null : previewUrl || savedPhotoUrl);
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
        removePhoto.hidden = !data?.draft.avatar;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = null;
        refreshSavedPhoto(current);
        current.removeTrack = false;
        trackInput.value = '';
        removeTrack.hidden = !data?.draft.track;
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
