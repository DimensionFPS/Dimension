(() => {
  const imagePattern = /^data:image\/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAg[A-Za-z0-9+/]+={0,2}$/;
  const lifetime = 360;
  const maxPoints = 72;

  function settings(value) {
    return {
      trail: ['comet', 'sparkles', 'dots'].includes(value?.trail) ? value.trail : 'none',
      color: typeof value?.color === 'string' && /^#[0-9a-f]{6}$/i.test(value.color) ? value.color : '#ffd18a',
      image: typeof value?.image === 'string' && value.image.length <= 6400 && imagePattern.test(value.image) ? value.image : null,
      hotspot: value?.hotspot === 'center' ? 'center' : 'tip'
    };
  }

  async function resizeImage(file) {
    if (!file || !['image/png', 'image/webp'].includes(file.type) || file.size > 1000000) {
      throw new Error('Choose a PNG or WebP cursor up to 1 MB.');
    }
    const bitmap = await createImageBitmap(file).catch(() => {
      throw new Error('Could not read that cursor image.');
    });
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 32;
      const scale = 32 / Math.max(bitmap.width, bitmap.height);
      const width = bitmap.width * scale;
      const height = bitmap.height * scale;
      canvas.getContext('2d').drawImage(bitmap, (32 - width) / 2, (32 - height) / 2, width, height);
      const image = canvas.toDataURL('image/png');
      if (!settings({ image }).image) throw new Error('Could not resize that cursor image.');
      return image;
    } finally {
      bitmap.close();
    }
  }

  function player(target) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const points = [];
    let config = settings();
    let canvas;
    let graphics;
    let frame = 0;

    function clear() {
      points.length = 0;
      cancelAnimationFrame(frame);
      frame = 0;
      if (graphics) graphics.clearRect(0, 0, canvas.width, canvas.height);
    }

    function draw(now) {
      frame = 0;
      while (points.length && now - points[0].time >= lifetime) points.shift();
      const rect = target === document.body ? null : target.getBoundingClientRect();
      const width = innerWidth;
      const height = innerHeight;
      const density = Math.min(devicePixelRatio || 1, 1.5);
      const pixelsWide = Math.round(width * density);
      const pixelsHigh = Math.round(height * density);
      if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
        canvas.width = pixelsWide;
        canvas.height = pixelsHigh;
      }
      graphics.setTransform(density, 0, 0, density, 0, 0);
      graphics.clearRect(0, 0, width, height);
      if (!points.length) return;

      graphics.save();
      if (rect) {
        graphics.beginPath();
        graphics.rect(rect.left, rect.top, rect.width, rect.height);
        graphics.clip();
      }
      graphics.strokeStyle = graphics.fillStyle = graphics.shadowColor = config.color;
      graphics.shadowBlur = config.trail === 'comet' ? 8 : 4;
      graphics.lineCap = 'round';
      for (let i = 0; i < points.length; i++) {
        const point = points[i];
        const alpha = Math.max(0, 1 - (now - point.time) / lifetime);
        graphics.globalAlpha = alpha;
        graphics.beginPath();
        if (config.trail === 'comet') {
          const next = points[i + 1];
          if (!next) continue;
          const previous = points[i - 1] || point;
          graphics.lineWidth = .45 + alpha * 1.7;
          graphics.moveTo((previous.x + point.x) / 2, (previous.y + point.y) / 2);
          graphics.quadraticCurveTo(point.x, point.y, (point.x + next.x) / 2, (point.y + next.y) / 2);
          if (i === points.length - 2) graphics.lineTo(next.x, next.y);
          graphics.stroke();
        } else if (config.trail === 'dots') {
          graphics.arc(point.x, point.y, 1 + alpha * 2.3, 0, Math.PI * 2);
          graphics.fill();
        } else {
          const radius = 1 + alpha * 4;
          for (let vertex = 0; vertex < 8; vertex++) {
            const angle = vertex * Math.PI / 4;
            const distance = vertex % 2 ? radius / 3 : radius;
            graphics.lineTo(point.x + Math.cos(angle) * distance, point.y + Math.sin(angle) * distance);
          }
          graphics.closePath();
          graphics.fill();
        }
      }
      if (config.trail === 'comet') {
        const head = points.at(-1);
        graphics.globalAlpha = Math.max(0, 1 - (now - head.time) / lifetime);
        graphics.beginPath();
        graphics.arc(head.x, head.y, 1.6, 0, Math.PI * 2);
        graphics.fill();
      }
      graphics.restore();
      frame = requestAnimationFrame(draw);
    }

    target.addEventListener('pointermove', event => {
      if (config.trail === 'none' || motion.matches || event.pointerType === 'touch') return;
      if (!canvas) {
        canvas = document.createElement('canvas');
        graphics = canvas.getContext('2d');
        if (!graphics) return;
        canvas.className = 'member-cursor-trail';
        canvas.setAttribute('aria-hidden', 'true');
        document.body.append(canvas);
      }
      if (!graphics) return;
      const last = points.at(-1);
      const now = performance.now();
      if (last && now - last.time < 70 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 4) return;
      points.push({ x: event.clientX, y: event.clientY, time: now });
      if (points.length > maxPoints) points.shift();
      if (!frame) frame = requestAnimationFrame(draw);
    }, { passive: true });
    target.addEventListener('pointerleave', clear);
    target.addEventListener('pointercancel', clear);
    motion.addEventListener('change', clear);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });

    return function configure(value) {
      config = settings(value);
      clear();
      target.classList.toggle('has-member-cursor', Boolean(config.image));
      if (config.image) {
        const hotspot = config.hotspot === 'center' ? '16 16' : '0 0';
        target.style.setProperty('--member-cursor', 'url("' + config.image + '") ' + hotspot);
      } else {
        target.style.removeProperty('--member-cursor');
      }
    };
  }

  window.dimensionCursor = { settings, resizeImage, player };
})();
