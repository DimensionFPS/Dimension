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
    owner: 'M2 6.5a1 1 0 0 1 1.6-.9l4.2 3 3.4-5a1 1 0 0 1 1.6 0l3.4 5 4.2-3a1 1 0 0 1 1.6.9L20 16H4L2 6.5ZM4.5 18h15l-.3 1.4a1 1 0 0 1-1 .8H5.8a1 1 0 0 1-1-.8l-.3-1.4ZM12 8.5 9.5 12l2.5 2 2.5-2L12 8.5Z',
    staff: 'M12 2 21 6v5.2c0 4.8-3.2 8.5-9 10.8-5.8-2.3-9-6-9-10.8V6l9-4Zm0 4.7 1.35 2.95 3.23.34-2.4 2.16.67 3.18L12 13.7l-2.85 1.63.67-3.18-2.4-2.16 3.23-.34L12 6.7Z',
    dev: 'M4 3.5h16A2.5 2.5 0 0 1 22.5 6v12a2.5 2.5 0 0 1-2.5 2.5H4A2.5 2.5 0 0 1 1.5 18V6A2.5 2.5 0 0 1 4 3.5ZM6.6 7.6 5.2 9l3 3-3 3 1.4 1.4L11 12 6.6 7.6ZM12 15v2h6v-2h-6Z',
    trusted: 'm12 2 2.6 2.2 3.4-.1 1 3.2 2.9 1.9-.9 3.3.9 3.3-2.9 1.9-1 3.2-3.4-.1L12 23l-2.6-2.2-3.4.1-1-3.2-2.9-1.9.9-3.3-.9-3.3L5 7.3l1-3.2 3.4.1L12 2Zm-1.5 12L8 11.5l-1.4 1.4 3.9 3.9 7-7-1.4-1.4-5.6 5.6Z',
    friend: 'M12 21C8.2 17.8 2 13.8 2 8.9a5.4 5.4 0 0 1 10-2.8 5.4 5.4 0 0 1 10 2.8c0 4.9-6.2 8.9-10 12.1ZM6.3 7.1A3 3 0 0 0 5 9.5h1.7c0-.5.2-.9.6-1.2l-1-1.2Z',
    'og-beta': 'M6.5 3.5h11L23 10l-11 11L1 10l5.5-6.5ZM4.3 9h4.1l1.1-3.5H7.4L4.3 9Zm6.2 0h3l-1.1-3.5h-.8L10.5 9Zm5.1 0h4.1l-3.1-3.5h-2.1L15.6 9ZM4.9 11l4.4 4.4L8.1 11H4.9Zm6 0 1.1 5.6 1.1-5.6h-2.2Zm3.8 4.4 4.4-4.4h-3.2l-1.2 4.4Z',
    age: 'M7 2h2v3h6V2h2v3h2a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2V2Zm-2 9h14V9H5v2Zm7 1.5-1.1 2.1-2.4.4 1.7 1.7-.4 2.4 2.2-1.1 2.2 1.1-.4-2.4 1.7-1.7-2.4-.4-1.1-2.1Z'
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
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('fill-rule', 'evenodd');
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
