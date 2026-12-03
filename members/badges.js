(() => {
  const labels = Object.freeze({
    owner: 'Owner',
    staff: 'Staff',
    dev: 'Dev',
    trusted: 'Trusted',
    friend: 'Friend',
    'og-beta': 'OG/Beta'
  });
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

  function chip(id, label) {
    const badge = document.createElement('span');
    badge.className = 'member-badge member-badge--' + id;
    badge.textContent = label;
    return badge;
  }

  function render(profile) {
    const list = document.createElement('ul');
    list.className = 'member-badges';
    list.setAttribute('aria-label', 'Profile badges');
    const granted = Array.isArray(profile.badges) ? profile.badges : [];
    for (const [id, label] of Object.entries(labels)) {
      if (!granted.includes(id)) continue;
      const item = document.createElement('li');
      item.append(chip(id, label));
      list.append(item);
    }
    const age = accountAge(profile.memberSince);
    if (age) {
      const item = document.createElement('li');
      const badge = chip('age', age.label);
      badge.title = age.tooltip;
      item.append(badge);
      list.append(item);
    }
    return list.childElementCount ? list : null;
  }

  window.dimensionBadges = { labels, accountAge, chip, render };
})();
