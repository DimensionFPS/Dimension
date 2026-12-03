(() => {
  function prepare(profile, url, entryBackground, openingAnimation, openFragment, settings) {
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
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      if (!AudioContext || motion.matches) return;

      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      ring.append(canvas);
      const graphics = canvas.getContext('2d');
      if (!graphics) return;
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = .55;
      analyser.minDecibels = -85;
      analyser.maxDecibels = -20;
      context.createMediaElementSource(audio).connect(analyser);
      analyser.connect(context.destination);
      void context.resume().catch(() => {});

      const bins = new Uint8Array(analyser.frequencyBinCount);
      const bandCount = 28;
      const levels = new Float32Array(bandCount);
      const binHz = context.sampleRate / analyser.fftSize;
      const topHz = Math.min(12000, context.sampleRate / 2);
      const edges = Array.from({ length: bandCount + 1 }, (_, i) =>
        Math.min(bins.length, Math.floor(55 * (topHz / 55) ** (i / bandCount) / binHz)));
      const spokes = Array.from({ length: bandCount * 2 }, (_, i) => {
        const angle = (i / bandCount - .5) * Math.PI;
        return { x: Math.cos(angle), y: Math.sin(angle), band: Math.min(i, bandCount * 2 - 1 - i) };
      });
      const gain = settings.visualizerSensitivity === 'high' ? 1.45
        : settings.visualizerSensitivity === 'low' ? .75 : 1;
      const style = settings.visualizerStyle;
      const dots = style === 'dots';
      const samples = style === 'waveform' || style === 'pulse' ? new Float32Array(analyser.fftSize) : null;
      const waveform = style === 'waveform' ? Array.from({ length: 112 }, (_, i) => {
        const progress = i / 111;
        const angle = progress * Math.PI * 2 - Math.PI / 2;
        return {
          x: Math.cos(angle),
          y: Math.sin(angle),
          // Taper the displacement so the ends of the waveform meet.
          taper: Math.sin(progress * Math.PI) ** 2,
          sample: Math.round(progress * 720)
        };
      }) : null;
      let pulse = 0;
      let frame = 0;
      let last = 0;
      let visible = true;
      let playing = false;

      function drawWaveform(center, radius, size) {
        analyser.getFloatTimeDomainData(samples);
        graphics.beginPath();
        for (const { x, y, taper, sample } of waveform) {
          const displacement = Math.max(-1, Math.min(1, samples[sample] * gain * 3));
          const distance = radius + displacement * taper * size * .095;
          graphics.lineTo(center + x * distance, center + y * distance);
        }
        graphics.closePath();
        graphics.stroke();
      }

      function drawPulse(center, radius, size, attack, release) {
        analyser.getFloatTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += sample ** 2;
        const target = Math.min(1, Math.sqrt(sum / samples.length) * gain * 3.5);
        pulse += (target - pulse) * (target > pulse ? attack : release);
        graphics.beginPath();
        graphics.arc(center, center, radius + pulse * size * .045, 0, Math.PI * 2);
        graphics.stroke();
        graphics.strokeStyle = 'rgba(229, 188, 255, ' + (.2 + pulse * .55) + ')';
        graphics.lineWidth = 1.5;
        graphics.beginPath();
        graphics.arc(center, center, radius + size * (.024 + pulse * .065), 0, Math.PI * 2);
        graphics.stroke();
      }

      function draw(now) {
        frame = requestAnimationFrame(draw);
        const elapsed = now - last;
        if (elapsed < 32) return;
        last = now;
        const size = canvas.clientWidth;
        if (!size) return;
        const pixels = Math.round(size * Math.min(devicePixelRatio || 1, 2));
        if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
        graphics.setTransform(pixels / size, 0, 0, pixels / size, 0, 0);
        graphics.clearRect(0, 0, size, size);
        const center = size / 2;
        const radius = size * .38;
        graphics.lineWidth = 2.5;
        graphics.lineCap = 'round';
        graphics.strokeStyle = graphics.fillStyle = '#e5bcff';
        const attack = 1 - Math.exp(-elapsed / 45);
        const release = 1 - Math.exp(-elapsed / 180);
        if (style === 'waveform') return drawWaveform(center, radius, size);
        if (style === 'pulse') return drawPulse(center, radius, size, attack, release);

        analyser.getByteFrequencyData(bins);
        for (let i = 0; i < bandCount; i++) {
          const end = Math.max(edges[i] + 1, edges[i + 1]);
          let sum = 0;
          for (let j = edges[i]; j < end; j++) sum += bins[j] ** 2;
          const target = Math.min(1, gain * Math.sqrt(sum / (end - edges[i])) / 255);
          levels[i] += (target - levels[i]) * (target > levels[i] ? attack : release);
        }
        graphics.beginPath();
        for (const { x, y, band } of spokes) {
          const end = radius + 2 + levels[band] * size * .09;
          const tipX = center + x * end;
          const tipY = center + y * end;
          if (dots) {
            graphics.moveTo(tipX + 1.8, tipY);
            graphics.arc(tipX, tipY, 1.8, 0, Math.PI * 2);
          } else {
            graphics.moveTo(center + x * radius, center + y * radius);
            graphics.lineTo(tipX, tipY);
          }
        }
        if (dots) graphics.fill();
        else graphics.stroke();
      }

      function sync() {
        if (playing && visible && !motion.matches && !document.hidden && !audio.muted && audio.volume > 0) {
          if (!frame) frame = requestAnimationFrame(draw);
        } else {
          cancelAnimationFrame(frame);
          frame = last = 0;
          levels.fill(0);
          pulse = 0;
          graphics.clearRect(0, 0, canvas.width, canvas.height);
        }
      }
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(([entry]) => {
          visible = entry.isIntersecting;
          sync();
        }).observe(ring);
      }
      motion.addEventListener('change', sync);
      document.addEventListener('visibilitychange', sync);
      audio.addEventListener('volumechange', sync);
      for (const event of ['playing', 'waiting', 'pause', 'error']) {
        audio.addEventListener(event, () => {
          playing = event === 'playing';
          sync();
        });
      }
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
      try { if (settings.audioVisualizer !== false) visualize(); } catch { /* Playback can continue without the visualizer. */ }
      audio.addEventListener('error', playError, { once: true });
      audio.play().catch(playError);
    }, { once: true });
  }

  window.dimensionMusicPlayer = { prepare };
})();
