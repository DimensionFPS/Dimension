(() => {
  const options = [
    ['none', 'None'], ['rain', 'Rain'], ['snow', 'Snow'], ['storm', 'Thunderstorm'],
    ['fog', 'Fog'], ['fireflies', 'Fireflies'], ['stars', 'Stars']
  ];
  const particleCounts = { rain: 35, snow: 28, storm: 44, fireflies: 18, stars: 24 };

  function normalize(value) {
    return options.some(([id]) => id === value) ? value : 'none';
  }

  function player(layer) {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    let effect = 'none';
    let visible = true;
    let mounted = 'none';

    function sync() {
      layer.toggleAttribute('data-effects-paused', document.hidden || !visible);
      const next = motion.matches ? 'none' : effect;
      if (mounted === next) return;
      mounted = next;
      layer.hidden = next === 'none';
      layer.dataset.effect = next;
      const count = particleCounts[next] || 0;
      const limit = window.dimensionProfile.liteEffects ? Math.ceil(count / 2) : count;

      layer.replaceChildren(...Array.from({ length: limit }, (_, index) => {
        const particle = document.createElement('span');
        particle.style.setProperty('--weather-x', (index * 43 % 97 + 1) + '%');
        particle.style.setProperty('--weather-y', (index * 29 % 89 + 4) + '%');
        particle.style.setProperty('--weather-size', (index * 7 % 4 + 2) + 'px');
        particle.style.setProperty('--weather-speed', (index * 173 % 1800) + 'ms');
        particle.style.setProperty('--weather-delay', -(index * 863 % 10500) + 'ms');
        return particle;
      }));
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        sync();
      }).observe(layer);
    }
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);

    return value => {
      effect = normalize(value);
      sync();
    };
  }

  window.dimensionProfileEffects = { options, normalize, player };
})();
