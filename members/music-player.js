(() => {
  function createAudio() {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.preload = 'none';
    audio.loop = true;
    audio.volume = .7;
    return audio;
  }

  function visualizer(audio) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const lite = window.dimensionProfile.liteEffects;
    const spokes = Array.from({ length: 64 }, (_, index) => {
      const angle = index / 64 * Math.PI * 2 - Math.PI / 2;
      return { x: Math.cos(angle), y: Math.sin(angle) };
    });
    const waveformPoints = lite ? 64 : 112;
    const waveform = Array.from({ length: waveformPoints }, (_, index) => {
      const progress = index / (waveformPoints - 1);
      const angle = progress * Math.PI * 2 - Math.PI / 2;
      return { x: Math.cos(angle), y: Math.sin(angle),
        taper: Math.sin(progress * Math.PI) ** 2, sample: Math.round(progress * 720) };
    });
    const bins = new Uint8Array(64);
    const samples = new Float32Array(2048);
    let canvas;
    let graphics;
    let context;
    let analyser;
    let ring;
    let style;
    let color;
    let dots;
    let gain;
    let pulse = 0;
    let frame = 0;
    let last = 0;
    let visible = false;
    let playing = false;
    const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.target !== ring) continue;
        visible = entry.isIntersecting;
        sync();
      }
    }) : null;

    function updateAnalysis() {
      if (analyser) analyser.fftSize = style === 'waveform' || style === 'pulse' ? 2048 : 128;
    }

    function stopDrawing() {
      cancelAnimationFrame(frame);
      frame = last = 0;
      pulse = 0;
      if (graphics) {
        graphics.resetTransform();
        graphics.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    function sync() {
      if (ring && analyser && graphics && playing && visible && !motion.matches
        && !document.hidden && !audio.muted && audio.volume > 0) {
        if (!frame) frame = requestAnimationFrame(draw);
      } else {
        stopDrawing();
      }
    }

    function attach(profile, settings) {
      const header = profile.querySelector('.member-profile-header');
      const previous = ring;
      if (!header || settings.audioVisualizer === false) {
        if (ring) {
          const avatar = ring.querySelector('.member-avatar');
          if (avatar) ring.before(avatar);
          ring.remove();
        }
        ring = null;
      } else if (ring?.parentElement !== header) {
        ring = document.createElement('div');
        ring.className = 'member-avatar-ring';
        const avatar = header.querySelector('.member-avatar');
        if (avatar) ring.append(avatar);
        if (canvas) ring.append(canvas);
        header.prepend(ring);
      }

      if (style !== settings.visualizerStyle) {
        style = settings.visualizerStyle;
        dots = style === 'dots';
        updateAnalysis();
        pulse = 0;
      }
      gain = settings.visualizerSensitivity === 'high' ? 1.45
        : settings.visualizerSensitivity === 'low' ? .75 : 1;
      color = typeof settings.visualizerColor === 'string' && /^#[0-9a-f]{6}$/i.test(settings.visualizerColor)
        ? settings.visualizerColor : '#e5bcff';
      if (previous !== ring) {
        if (previous) observer?.unobserve(previous);
        visible = !observer;
        if (ring) observer?.observe(ring);
      }
      sync();
    }

    function resume() {
      if (!analyser && (!ring || motion.matches)) return;
      try {
        if (!analyser) {
          const AudioContext = window.AudioContext || window.webkitAudioContext;
          if (!AudioContext) return;
          canvas = document.createElement('canvas');
          canvas.setAttribute('aria-hidden', 'true');
          graphics = canvas.getContext('2d');
          if (!graphics) return;
          context = new AudioContext();
          analyser = context.createAnalyser();
          updateAnalysis();
          analyser.connect(context.destination);
          context.createMediaElementSource(audio).connect(analyser);
          ring.append(canvas);
        }
        void context.resume().catch(() => {});
        sync();
      } catch {
        // Keep audio playback available when Web Audio is unavailable.
      }
    }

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
      graphics.globalAlpha = .2 + pulse * .55;
      graphics.lineWidth = 1.5;
      graphics.beginPath();
      graphics.arc(center, center, radius + size * (.024 + pulse * .065), 0, Math.PI * 2);
      graphics.stroke();
      graphics.globalAlpha = 1;
    }

    function draw(now) {
      frame = requestAnimationFrame(draw);
      const elapsed = now - last;
      if (elapsed < (lite ? 32 : 15)) return;
      last = now;
      const size = canvas.clientWidth;
      if (!size) return;
      const pixels = Math.round(size * Math.min(devicePixelRatio || 1, lite ? 1 : 2));
      if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
      graphics.setTransform(pixels / size, 0, 0, pixels / size, 0, 0);
      graphics.clearRect(0, 0, size, size);
      const center = size / 2;
      const radius = size * .38;
      graphics.lineWidth = 2.5;
      graphics.lineCap = 'round';
      graphics.strokeStyle = graphics.fillStyle = color;
      if (style === 'waveform') return drawWaveform(center, radius, size);
      if (style === 'pulse') {
        const attack = 1 - Math.exp(-elapsed / 45);
        const release = 1 - Math.exp(-elapsed / 180);
        return drawPulse(center, radius, size, attack, release);
      }

      analyser.getByteFrequencyData(bins);
      // Anchor the spokes just outside the photo, including avatars loaded after entry.
      const avatarRadius = (ring.querySelector('.member-avatar')?.offsetWidth || 104) / 2 + 1;
      for (let i = 0; i < spokes.length; i += lite ? 2 : 1) {
        const { x, y } = spokes[i];
        const energy = Math.min(1, bins[i] / 255 * gain);
        const tip = avatarRadius + 2 + energy * size * .105;
        const tipX = center + x * tip;
        const tipY = center + y * tip;
        graphics.globalAlpha = .45 + energy * .55;
        graphics.beginPath();
        if (dots) {
          graphics.arc(tipX, tipY, 1.8, 0, Math.PI * 2);
          graphics.fill();
        } else {
          graphics.moveTo(center + x * avatarRadius, center + y * avatarRadius);
          graphics.lineTo(tipX, tipY);
          graphics.stroke();
        }
      }
      graphics.globalAlpha = 1;
    }

    motion.addEventListener('change', () => {
      if (!motion.matches && !audio.paused) resume();
      sync();
    });
    document.addEventListener('visibilitychange', sync);
    audio.addEventListener('volumechange', sync);
    for (const event of ['playing', 'waiting', 'pause', 'error', 'emptied']) {
      audio.addEventListener(event, () => {
        playing = event === 'playing';
        if (event === 'pause' && audio.paused && context?.state === 'running') {
          void context.suspend().catch(() => {});
        }
        sync();
      });
    }

    return { attach, resume };
  }

  function prepare(profile, settings) {
    const status = document.getElementById('profile-status');
    const nav = document.querySelector('.member-profile-nav');
    const audio = createAudio();
    const visual = visualizer(audio);
    let entered = false;
    let needsPlay = false;
    let unavailable = false;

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
      if (needsPlay) {
        play();
        return;
      }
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
      unavailable = true;
      controls.hidden = true;
      status.textContent = 'The profile music is unavailable.';
    }

    function play() {
      controls.hidden = false;
      visual.resume();
      audio.play().then(() => {
        needsPlay = false;
        mute.setAttribute('aria-label', 'Mute music');
        mute.setAttribute('aria-pressed', String(audio.muted || !audio.volume));
      }).catch(error => {
        if (error.name !== 'NotAllowedError') {
          playError();
          return;
        }
        needsPlay = true;
        mute.setAttribute('aria-label', 'Play music');
        mute.setAttribute('aria-pressed', 'true');
      });
    }

    audio.addEventListener('error', playError, { once: true });
    return {
      load(url) {
        audio.src = url;
        if (entered) play();
      },
      start() {
        if (unavailable) return;
        entered = true;
        visual.attach(profile, settings);
        if (audio.src) play();
        else visual.resume();
      },
      unavailable: playError
    };
  }

  window.dimensionMusicPlayer = { prepare, createAudio, visualizer };
})();
