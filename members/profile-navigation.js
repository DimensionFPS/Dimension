(() => {
  function setup(profile, showBar = true) {
    const nav = document.querySelector('.member-section-nav');
    const header = nav.parentElement;
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let sectionNumber = 0;
    const stops = Array.from(profile.children).map((section, index) => {
      const heading = section.querySelector(index === 0 ? '.member-profile-name' : ':scope > :is(h1, h2)');
      const isAbout = section.dataset.sectionKind === 'about';
      const id = index === 0 ? 'profile' : isAbout ? 'about' : 'section-' + (++sectionNumber);
      section.id = id;
      section.classList.add('member-profile-stop');
      heading.tabIndex = -1;
      const link = document.createElement('a');
      link.href = '#' + id;
      link.textContent = index === 0 ? 'Profile' : heading.textContent;
      nav.append(link);
      return { section, heading, link };
    });
    profile.closest('main').classList.add('has-profile-sections');
    nav.hidden = !showBar;

    let headerHeight = 0;
    let active;
    let scrollFrame = 0;
    let revealObserver;
    let transition;

    function updateActive() {
      scrollFrame = 0;
      if (profile.hidden) return;
      let current = stops[0];
      for (const stop of stops) {
        if (stop.section.getBoundingClientRect().top > headerHeight + 2) break;
        current = stop;
      }
      if (current === active) return;
      active?.link.removeAttribute('aria-current');
      active = current;
      active.link.setAttribute('aria-current', 'location');
    }

    function measureHeader() {
      headerHeight = Math.ceil(header.getBoundingClientRect().height);
      if (!nav.hidden && nav.classList.contains('member-positioned-control')) {
        const rect = nav.getBoundingClientRect();
        if (rect.top <= headerHeight + 16) headerHeight = Math.max(headerHeight, Math.ceil(rect.bottom));
      }
      document.documentElement.style.setProperty('--member-nav-height', headerHeight + 'px');
      updateActive();
    }

    function jump(stop, animate) {
      measureHeader();
      const moving = animate && !reduceMotion.matches;
      revealObserver?.disconnect();
      transition?.cancel();
      stop.heading.focus({ preventScroll: true });
      stop.section.scrollIntoView({ block: 'start', behavior: moving ? 'smooth' : 'instant' });

      if (!moving) return;
      revealObserver = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        revealObserver.disconnect();
        transition = stop.heading.animate(
          [{ opacity: .45, transform: 'translateY(9px)' }, { opacity: 1, transform: 'translateY(0)' }],
          { duration: 380, easing: 'cubic-bezier(.2,.8,.2,1)' }
        );
      });
      revealObserver.observe(stop.heading);
    }

    for (const stop of stops) {
      stop.link.addEventListener('click', event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (location.hash !== stop.link.hash) history.pushState(null, '', stop.link.hash);
        jump(stop, true);
      });
    }

    function openFragment() {
      if (profile.hidden) return false;
      const stop = stops.find(item => item.link.hash === location.hash);
      if (stop) jump(stop, false);
      updateActive();
      return Boolean(stop);
    }

    window.addEventListener('hashchange', () => {
      if (!profile.hidden && !openFragment()) jump(stops[0], false);
    });
    window.addEventListener('scroll', () => {
      if (!scrollFrame) scrollFrame = requestAnimationFrame(updateActive);
    }, { passive: true });
    const observer = new ResizeObserver(measureHeader);
    observer.observe(header);
    observer.observe(nav);
    window.addEventListener('resize', () => requestAnimationFrame(measureHeader));
    measureHeader();
    return openFragment;
  }

  window.dimensionProfileNavigation = { setup };
})();
