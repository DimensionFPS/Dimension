(() => {
  const labels = Object.freeze({
    owner: 'Owner',
    staff: 'Staff',
    dev: 'Dev',
    trusted: 'Trusted',
    friend: 'Friend',
    'og-beta': 'OG/Beta'
  });
  const iconPaths = {
    owner: 'M3 6l4.5 4L12 4l4.5 6L21 6l-2 12H5L3 6zm2.5 9h13',
    staff: 'M12 3l7 3v5c0 4.5-2.7 7.1-7 10-4.3-2.9-7-5.5-7-10V6l7-3zm0 5v6m-3-3h6',
    dev: 'M8 6l-5 6 5 6m8-12l5 6-5 6m-3-14l-2 16',
    trusted: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM8 12l2.5 2.5L16 9',
    friend: 'M12 20 4.7 13a4.8 4.8 0 0 1 6.8-6.8l.5.5.5-.5a4.8 4.8 0 0 1 6.8 6.8L12 20z',
    'og-beta': 'M12 3l2.5 5.7 6.2.6-4.7 4.1 1.4 6.1-5.4-3.2-5.4 3.2 1.4-6.1-4.7-4.1 6.2-.6L12 3z',
    age: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0zM12 7v5l3 2'
  };
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'long', timeZone: 'UTC' });

  function accountAge(since) {
    if (typeof since !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(since)) return null;
    const joined = new Date(since + 'T00:00:00Z');
    const now = new Date();
    if (Number.isNaN(joined.getTime()) || joined > now) return null;

    let months = (now.getUTCFullYear() - joined.getUTCFullYear()) * 12
      + now.getUTCMonth() - joined.getUTCMonth();
    if (now.getUTCDate() < joined.getUTCDate()) months--;
    const days = Math.floor((now - joined) / 86400000);
    const [count, unit] = months >= 12 ? [Math.floor(months / 12), 'year']
      : months > 0 ? [months, 'month'] : [days, 'day'];
    const duration = new Intl.NumberFormat(undefined, { style: 'unit', unit, unitDisplay: 'long' }).format(count);
    return {
      label: count ? 'Member for ' + duration : 'Joined today',
      tooltip: 'Joined Vortex on ' + dateFormat.format(joined)
    };
  }

  function icon(id) {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    const path = document.createElementNS(namespace, 'path');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '18');
    svg.setAttribute('height', '18');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.75');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', iconPaths[id]);
    svg.append(path);
    return svg;
  }

  function styleBadge(element, id) {
    element.classList.add('member-badge', 'member-badge--' + id);
    element.append(icon(id));
  }

  function chip(id, label) {
    const badge = document.createElement('span');
    styleBadge(badge, id);
    badge.append(label);
    return badge;
  }

  function iconBadge(id, label, detail) {
    const item = document.createElement('li');
    const trigger = document.createElement('button');
    const tip = document.createElement('span');
    trigger.type = 'button';
    styleBadge(trigger, id);
    trigger.classList.add('member-badge-trigger');
    trigger.setAttribute('aria-label', detail ? label + '. ' + detail : label);
    tip.className = 'member-badge-tip';
    tip.setAttribute('aria-hidden', 'true');
    tip.textContent = detail ? label + ' · ' + detail : label;

    trigger.addEventListener('click', () => {
      trigger.focus({ preventScroll: true });
      const opened = item.classList.toggle('is-open');
      item.classList.toggle('is-dismissed', !opened);
    });
    trigger.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        item.classList.remove('is-open');
        item.classList.add('is-dismissed');
      }
    });
    trigger.addEventListener('blur', () => item.classList.remove('is-open', 'is-dismissed'));
    item.addEventListener('pointerenter', () => item.classList.remove('is-dismissed'));
    item.append(trigger, tip);
    return item;
  }

  function render(profile) {
    const list = document.createElement('ul');
    list.className = 'member-badges';
    list.setAttribute('aria-label', 'Profile badges');
    const granted = Array.isArray(profile.badges) ? profile.badges : [];
    for (const [id, label] of Object.entries(labels)) {
      if (granted.includes(id)) list.append(iconBadge(id, label));
    }
    const age = accountAge(profile.memberSince);
    if (age) list.append(iconBadge('age', age.label, age.tooltip));
    return list.childElementCount ? list : null;
  }

  window.dimensionBadges = { labels, accountAge, chip, render };
})();
