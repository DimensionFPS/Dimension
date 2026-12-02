(() => {
  function prepare(profile, url, entryBackground) {
    const enter = document.getElementById('enter-profile');
    window.dimensionProfile.setEntryColor(enter, entryBackground);
    const status = document.getElementById('profile-status');
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'none';
    audio.loop = true;
    audio.volume = .7;
    audio.src = url;

    const controls = document.createElement('div');
    controls.className = 'member-music';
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
    profile.querySelector('.member-profile-header').append(controls);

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
      const avatar = profile.querySelector('.member-avatar');
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!avatar || !AudioContext || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 64;
      context.createMediaElementSource(audio).connect(analyser);
      analyser.connect(context.destination);
      void context.resume().catch(() => {});

      const wrapper = document.createElement('div');
      wrapper.className = 'member-avatar-ring';
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 260;
      canvas.setAttribute('aria-hidden', 'true');
      avatar.replaceWith(wrapper);
      wrapper.append(canvas, avatar);
      const graphics = canvas.getContext('2d');
      if (!graphics) return;
      const bins = new Uint8Array(analyser.frequencyBinCount);

      function draw() {
        if (audio.paused) return;
        analyser.getByteFrequencyData(bins);
        graphics.clearRect(0, 0, 260, 260);
        graphics.lineWidth = 3;
        graphics.lineCap = 'round';
        // The avatar is 104px wide inside the 138px canvas.
        for (let i = 0; i < bins.length; i++) {
          const angle = i / bins.length * Math.PI * 2;
          const x = Math.cos(angle);
          const y = Math.sin(angle);
          const end = 104 + bins[i] / 255 * 21;
          graphics.strokeStyle = 'hsl(' + (265 + i / bins.length * 40) + ' 90% 72%)';
          graphics.beginPath();
          graphics.moveTo(130 + x * 101, 130 + y * 101);
          graphics.lineTo(130 + x * end, 130 + y * end);
          graphics.stroke();
        }
        requestAnimationFrame(draw);
      }
      audio.addEventListener('playing', draw, { once: true });
    }

    const nav = document.querySelector('.member-nav');
    profile.hidden = true;
    nav.inert = true;
    document.body.classList.add('member-entry-active');
    enter.hidden = false;
    enter.addEventListener('click', () => {
      enter.classList.add('leaving');
      enter.disabled = true;
      nav.inert = false;
      document.body.classList.remove('member-entry-active');
      profile.hidden = false;
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) enter.hidden = true;
      else window.setTimeout(() => { enter.hidden = true; }, 650);
      const heading = profile.querySelector('h1');
      heading.tabIndex = -1;
      heading.focus();
      try { visualize(); } catch { /* Playback can continue without the visualizer. */ }
      audio.addEventListener('error', playError, { once: true });
      audio.play().catch(playError);
    }, { once: true });
  }

  window.dimensionMusicPlayer = { prepare };
})();
