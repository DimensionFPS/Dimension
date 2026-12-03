(() => {
  function prepare(profile, url, entryBackground, openingAnimation, openFragment, showVisualizer) {
    const enter = document.getElementById('enter-profile');
    window.dimensionProfile.setEntryColor(enter, entryBackground);
    const status = document.getElementById('profile-status');
    const nav = document.querySelector('.member-profile-nav');
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'none';
    audio.loop = true;
    audio.volume = .7;
    audio.src = url;

    const controls = document.createElement('div');
    controls.className = 'member-music';
    controls.hidden = true;
    const mute = document.createElement('button');
    mute.type = 'button';
    mute.setAttribute('aria-label', 'Mute music');
    mute.setAttribute('aria-pressed', 'false');
    mute.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4V5z"/><path class="member-waves" d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/><path class="member-muted" d="m16 10 5 5m0-5-5 5"/></svg>';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '1';
    slider.step = '0.01';
    slider.value = '.7';
    slider.setAttribute('aria-label', 'Music volume');
    controls.append(mute, slider);
    nav.prepend(controls);

    let lastVolume = audio.volume;
    mute.addEventListener('click', () => {
      if (!audio.volume) {
        audio.volume = lastVolume;
        slider.value = String(lastVolume);
        audio.muted = false;
      } else audio.muted = !audio.muted;
      mute.setAttribute('aria-pressed', String(audio.muted));
      mute.focus();
    });
    slider.addEventListener('input', () => {
      audio.volume = Number(slider.value);
      if (audio.volume) lastVolume = audio.volume;
      audio.muted = false;
      mute.setAttribute('aria-pressed', String(!audio.volume));
    });

    function playError() {
      controls.hidden = true;
      status.textContent = 'The profile music could not play.';
      status.hidden = false;
    }

    function visualize() {
      const header = profile.querySelector('.member-profile-header');
      const avatar = header.querySelector('.member-avatar');
      const ring = document.createElement('div');
      ring.className = 'member-avatar-ring';
      if (avatar) ring.append(avatar);
      header.prepend(ring);

      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 128;
      context.createMediaElementSource(audio).connect(analyser);
      analyser.connect(context.destination);
      void context.resume().catch(() => {});

      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      ring.append(canvas);
      const graphics = canvas.getContext('2d');
      if (!graphics) return;

      const bins = new Uint8Array(analyser.frequencyBinCount);
      let frame = 0;
      function stop() {
        cancelAnimationFrame(frame);
        frame = 0;
        graphics.clearRect(0, 0, canvas.width, canvas.height);
      }

      function draw() {
        const size = canvas.clientWidth;
        const dpr = window.devicePixelRatio || 1;
        const pixels = Math.round(size * dpr);
        if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
        graphics.setTransform(dpr, 0, 0, dpr, 0, 0);
        graphics.clearRect(0, 0, size, size);
        analyser.getByteFrequencyData(bins);
        const center = size / 2;
        const radius = center - 22;
        graphics.lineWidth = 2.5
        graphics.lineCap = 'round';
        for (let i = 0; i < bins.length; i++) {
          const energy = audio.muted ? 0 : bins[i] / 255;
          const angle = (i / bins.length) * Math.PI * 2;
          const x = Math.cos(angle);
          const y = Math.sin(angle);
          const end = radius + 5 + energy * 15;
          graphics.strokeStyle = 'rgba(216, 167, 255, ' + (.65 + energy * .35) + ')';
          graphics.beginPath();
          graphics.moveTo(center + x * radius, center + y * radius);
          graphics.lineTo(center + x * end, center + y * end);
          graphics.stroke();
        }
        frame = requestAnimationFrame(draw);
      }

      audio.addEventListener('playing', () => {
        if (!frame) frame = requestAnimationFrame(draw);
      });
      audio.addEventListener('pause', stop);
      audio.addEventListener('error', stop);
    }

    profile.hidden = true;
    nav.inert = true;
    document.body.classList.add('member-entry-active');
    enter.hidden = false;
    enter.addEventListener('click', () => {
      enter.disabled = true;
      nav.inert = false;
      controls.hidden = false;
      document.body.classList.remove('member-entry-active');
      profile.hidden = false;
      window.dimensionProfile.revealEntry(enter, openingAnimation);
      if (!openFragment()) profile.querySelector('h1').focus({ preventScroll: true });
      try { if (showVisualizer) visualize(); } catch { /* Playback can continue without the visualizer. */ }
      audio.addEventListener('error', playError, { once: true });
      audio.play().catch(playError);
    }, { once: true });
  }

  window.dimensionMusicPlayer = { prepare };
})();
