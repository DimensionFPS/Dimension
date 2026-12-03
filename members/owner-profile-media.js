(() => {
  const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
  const bucketNames = { avatar: 'dimension-avatars', track: 'dimension-tracks' };
  const background = window.dimensionBackground;
  const preview = document.getElementById('owner-preview-profile');
  const showBackground = background.player(document.getElementById('owner-preview-background'), document.getElementById('owner-background-toggle'));
  const musicButton = document.getElementById('owner-preview-music');
  const audio = window.dimensionMusicPlayer.createAudio();
  const visualizer = window.dimensionMusicPlayer.visualizer(audio);

  function setup(client, onChange) {
    let target;
    let active;
    const fields = Object.fromEntries(Array.from(document.querySelectorAll('[data-owner-media]'), group => {
      const input = group.querySelector('input');
      const note = group.querySelector('p');
      const remove = group.querySelector('button');
      return [group.dataset.ownerMedia, { input, note, remove }];
    }));

    function setAudio(url) {
      if (audio.getAttribute('src') !== (url || null)) {
        audio.pause();
        if (url) audio.src = url;
        else audio.removeAttribute('src');
        audio.load();
      }
      musicButton.hidden = !url;
    }

    function playLabel() {
      musicButton.textContent = audio.paused ? 'Play preview music' : 'Pause preview music';
    }
    audio.addEventListener('play', playLabel);
    audio.addEventListener('pause', playLabel);
    musicButton.addEventListener('click', () => {
      if (!audio.paused) {
        audio.pause();
        return;
      }
      visualizer.resume();
      void audio.play().catch(() => { fields.track.note.textContent = 'Could not play this track.'; });
    });

    function currentUrl(kind) {
      const item = active?.[kind];
      return item?.removed ? null : item?.file ? item.localUrl : item?.savedUrl;
    }

    function update(kind) {
      const item = active[kind];
      const { note, remove } = fields[kind];
      note.textContent = item.file?.name || (item.removed ? 'Marked for removal.' : item.path ? 'Saved file' : 'No file selected.');
      remove.hidden = item.removed || !(item.file || item.path);
      if (kind === 'track') setAudio(currentUrl(kind));
      if (kind === 'background') showBackground(currentUrl(kind), item.file?.type || background.format(item.path));
      onChange();
    }

    function validate(kind, file) {
      if (kind === 'track') return window.dimensionMusicUpload.checkFile(file);
      if (kind === 'background') return background.checkFile(file);
      if (!Object.hasOwn(extensions, file.type) || file.size < 1 || file.size > 5000000) {
        throw new Error('Choose a JPG, PNG, WebP, or GIF up to 5 MB.');
      }
    }

    for (const [kind, { input, note, remove }] of Object.entries(fields)) {
      input.addEventListener('change', async () => {
        const file = input.files[0];
        input.value = '';
        if (!active || !file) return;
        const item = active[kind];
        const request = ++item.request;
        item.pending = (async () => {
          try {
            await validate(kind, file);
            if (active[kind] !== item || request !== item.request) return;
            if (item.localUrl) URL.revokeObjectURL(item.localUrl);
            item.file = file;
            item.localUrl = URL.createObjectURL(file);
            item.removed = false;
            update(kind);
          } catch (error) {
            if (active[kind] === item && request === item.request) note.textContent = error.message;
          }
        })();
      });

      remove.addEventListener('click', () => {
        const item = active[kind];
        ++item.request;
        if (item.localUrl) URL.revokeObjectURL(item.localUrl);
        item.localUrl = null;
        item.file = null;
        item.removed = true;
        update(kind);
      });
    }

    async function savedUrl(kind, path, params, signal) {
      if (kind === 'background') return background.load(client, path, signal, params);
      if (kind === 'avatar') return window.dimensionProfile.loadAvatar(client, path);
      const { data, error } = await client.storage.from(bucketNames.track).createSignedUrl(path, 3600);
      if (error || !data?.signedUrl) throw error || new Error('Missing music URL.');
      return data.signedUrl;
    }

    function load(profile, params) {
      setAudio(null);
      showBackground(null);
      for (const item of Object.values(active || {})) {
        item.abort?.abort();
        if (item.localUrl) URL.revokeObjectURL(item.localUrl);
        if (item.savedUrl?.startsWith('blob:')) URL.revokeObjectURL(item.savedUrl);
      }
      target = params;
      active = Object.fromEntries(Object.keys(fields).map(kind => [kind, { path: profile[kind], request: 0 }]));
      const current = active;
      for (const [kind, item] of Object.entries(current)) {
        fields[kind].input.value = '';
        update(kind);
        const path = item.path;
        if (!path) continue;
        item.abort = new AbortController();
        void savedUrl(kind, path, params, item.abort.signal).then(url => {
          if (active !== current || item.path !== path) {
            if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
            return;
          }
          if (!url) throw new Error('Missing media URL.');
          item.savedUrl = url;
          if (!item.file && !item.removed) update(kind);
        }).catch(() => {
          if (active === current && item.path === path && !item.removed && !item.file) {
            fields[kind].note.textContent = 'Could not load the saved file.';
          }
        });
      }
    }

    async function uploadChanges(details, uploaded, progress) {
      await Promise.all(Object.values(active).map(item => item.pending));
      for (const [kind, item] of Object.entries(active)) {
        if (item.removed) {
          details[kind] = null;
          continue;
        }
        if (!item.file) continue;
        const report = percent => progress('Uploading ' + (kind === 'track' ? 'music' : kind === 'avatar' ? 'photo' : 'background') + '… ' + percent + '%');
        report(0);
        let path;
        if (kind === 'track') path = await window.dimensionMusicUpload.upload(client, item.file, report);
        else if (kind === 'background') path = await background.upload(client, item.file, report, target);
        else {
          path = crypto.randomUUID() + '.' + extensions[item.file.type];
          const { error } = await client.storage.from(bucketNames.avatar).upload(path, item.file, { cacheControl: '60' });
          if (error) throw error;
        }
        uploaded[kind] = details[kind] = path;
      }
    }

    function discard(assets, params) {
      for (const [kind, path] of Object.entries(assets)) {
        const remove = kind === 'background' ? background.discard(client, path, params)
          : client.storage.from(bucketNames[kind]).remove([path]);
        void remove.catch(() => {});
      }
    }

    function commit(details) {
      for (const [kind, item] of Object.entries(active)) {
        if (!Object.hasOwn(details, kind)) continue;
        item.abort?.abort();
        if (item.path && item.path !== details[kind]) discard({ [kind]: item.path }, target);
        if (item.savedUrl?.startsWith('blob:')) URL.revokeObjectURL(item.savedUrl);
        item.path = details[kind];
        item.savedUrl = item.localUrl;
        item.localUrl = null;
        item.file = null;
        item.removed = false;
        update(kind);
      }
    }

    return {
      load, uploadChanges, discard, commit,
      avatar: () => currentUrl('avatar'),
      changes: () => Object.values(active || {}).some(item => item.file || item.removed),
      updateVisualizer(settings) {
        visualizer.attach(preview, { ...settings, audioVisualizer: Boolean(currentUrl('track')) && settings.audioVisualizer });
        if (!audio.paused) visualizer.resume();
      }
    };
  }

  window.dimensionOwnerMedia = { setup };
})();
