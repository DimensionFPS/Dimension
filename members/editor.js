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
  const removePhoto = document.getElementById('remove-avatar');
  const linkFields = [...form.querySelectorAll('.link-fields input')];
  const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  let state = null;
  let previewUrl = null;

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
  }

  function updateLinks(profile) {
    username.readOnly = Boolean(profile);
    publicLink.hidden = !profile?.published;
    unpublish.hidden = !profile?.published;
    if (profile?.published) publicLink.href = '/u/' + profile.username;
    else publicLink.removeAttribute('href');
  }

  async function open(client) {
    const current = { client, profile: null, removeAvatar: false };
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
      status.textContent = '';
      editor.hidden = false;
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
    return { name: displayName.value.trim(), bio: bio.value.trim(), links, avatar };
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
  });

  removePhoto.addEventListener('click', () => {
    if (!state) return;
    state.removeAvatar = true;
    fileInput.value = '';
    removePhoto.hidden = true;
    status.textContent = 'Photo marked for removal. Save your draft or publish when ready.';
  });

  document.getElementById('preview-profile').addEventListener('click', async () => {
    if (!state) return;
    const current = state;
    try {
      const details = readForm();
      if (!details) return;
      const file = selectedPhoto();
      const avatar = file ? URL.createObjectURL(file) : await window.dimensionProfile.loadAvatar(current.client, details.avatar);
      if (state !== current) {
        if (avatar) URL.revokeObjectURL(avatar);
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = avatar;
      window.dimensionProfile.render(preview, details, avatar);
      status.textContent = 'Private preview.';
    } catch (error) {
      status.textContent = error.message;
    }
  });

  async function save(action) {
    if (!state || form.inert) return;
    const current = state;
    const bucket = current.client.storage.from('dimension-avatars');
    let uploaded = null;
    try {
      const details = action === 'unpublish' ? null : readForm();
      if (!details && action !== 'unpublish') return;
      form.inert = true;
      status.textContent = 'Saving…';
      const file = details && selectedPhoto();
      if (file) {
        const path = crypto.randomUUID() + '.' + extensions[file.type];
        const { error } = await bucket.upload(path, file, { cacheControl: '60', contentType: file.type });
        if (error) throw new Error('Could not upload that photo.');
        uploaded = path;
        details.avatar = path;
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
      current.profile = data;
      uploaded = null;
      if (state !== current) return;
      if (action !== 'unpublish') {
        current.removeAvatar = false;
        fileInput.value = '';
        removePhoto.hidden = !data?.draft.avatar;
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
    } catch (error) {
      if (uploaded) void bucket.remove([uploaded]).catch(() => {});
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
