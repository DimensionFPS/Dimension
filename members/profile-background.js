(() => {
  const endpoint = '/api/background';
  const limits = { 'image/png': 12000000, 'image/gif': 12000000, 'video/mp4': 50000000 };
  const formats = { png: 'image/png', gif: 'image/gif', mp4: 'video/mp4' };
  const format = asset => formats[asset?.split('.').at(-1)] || 'image/png';
  const url = (asset, profile) => endpoint + '?' + new URLSearchParams({ asset, ...(profile && { profile }) });
  const ownerUrl = (asset, target) => url(asset, target.profile_username) + '&owner=1&published=' + (target.published_copy ? '1' : '0');

  function checkFile(file) {
    const limit = Object.hasOwn(limits, file.type) && limits[file.type];
    if (!limit || file.size < 12 || file.size > limit) {
      throw new Error('Choose a PNG or GIF up to 12 MB, or an MP4 up to 50 MB.');
    }
  }

  async function authorization(client) {
    const { data, error } = await client.auth.getSession();
    if (error || !data?.session) throw new Error('Sign in again to manage your background.');
    return 'Bearer ' + data.session.access_token;
  }

  async function upload(client, file, progress, target) {
    checkFile(file);
    const token = await authorization(client);
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('PUT', target ? ownerUrl('', target) : endpoint);
      request.timeout = 180000;
      request.responseType = 'json';
      request.setRequestHeader('Authorization', token);
      request.setRequestHeader('Content-Type', file.type);
      const failure = () => reject(new Error(request.response?.error || 'Could not upload the background. Try again.'));
      request.upload.onprogress = event => {
        if (event.lengthComputable) progress(Math.round(100 * event.loaded / event.total));
      };
      request.onload = () => {
        if (request.status === 200 && request.response?.asset) resolve(request.response.asset);
        else failure();
      };
      request.onerror = request.ontimeout = failure;
      request.send(file);
    });
  }

  async function load(client, asset, signal, target) {
    const response = await fetch(target ? ownerUrl(asset, target) : url(asset), {
      headers: { Authorization: await authorization(client) }, signal
    });
    if (!response.ok) throw new Error('Could not load the saved background.');
    return URL.createObjectURL(await response.blob());
  }

  async function discard(client, asset, target) {
    await fetch(target ? ownerUrl(asset, target) : url(asset), {
      method: 'DELETE', headers: { Authorization: await authorization(client) }
    });
  }

  function player(layer, toggle) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let src;
    let type;
    let media;
    let visible = true;
    let wantsPlayback = true;

    function syncPlayback() {
      if (!(media instanceof HTMLVideoElement)) return;
      if (visible && !document.hidden && wantsPlayback) void media.play().catch(() => {});
      else media.pause();
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        syncPlayback();
      }).observe(layer);
    }
    document.addEventListener('visibilitychange', syncPlayback);

    function apply() {
      if (media instanceof HTMLVideoElement) {
        media.pause();
        media.removeAttribute('src');
        media.load();
      }
      layer.replaceChildren();
      layer.hidden = !src || (motion.matches && (type === 'video/mp4' || type === 'image/gif'));
      if (toggle) toggle.hidden = true;
      media = null;
      if (layer.hidden) return;

      if (type === 'video/mp4') {
        const video = document.createElement('video');
        media = video;
        video.muted = video.loop = video.playsInline = true;
        if (toggle) {
          video.addEventListener('playing', () => { if (media === video) toggle.textContent = 'Pause background'; });
          video.addEventListener('pause', () => { if (media === video) toggle.textContent = 'Play background'; });
          toggle.hidden = false;
          toggle.textContent = 'Play background';
        }
        video.src = src;
        layer.append(video);
        syncPlayback();
      } else {
        media = new Image();
        media.alt = '';
        media.decoding = 'async';
        media.src = src;
        layer.append(media);
      }
      media.addEventListener('error', event => {
        if (event.currentTarget !== media) return;
        layer.hidden = true;
        if (toggle) toggle.hidden = true;
      });
    }

    toggle?.addEventListener('click', () => {
      if (!(media instanceof HTMLVideoElement)) return;
      wantsPlayback = media.paused;
      syncPlayback();
    });
    motion.addEventListener('change', apply);
    return function show(next, kind) {
      if (src === next && type === kind) return;
      src = next;
      type = kind;
      wantsPlayback = true;
      apply();
    };
  }

  window.dimensionBackground = { checkFile, upload, load, discard, player, url, format };
})();
