(() => {
  function httpsLink(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }

  function render(container, profile, avatarUrl) {
    const header = document.createElement('div');
    header.className = 'member-profile-header';
    if (avatarUrl) {
      const avatar = new Image();
      avatar.className = 'member-avatar';
      avatar.alt = '';
      avatar.src = avatarUrl;
      header.append(avatar);
    }
    const title = document.createElement('h1');
    title.className = 'member-profile-name';
    title.textContent = profile.name;
    header.append(title);

    const links = document.createElement('div');
    links.className = 'member-links';
    for (const link of profile.links || []) {
      const href = httpsLink(link.url);
      if (!href) continue;
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.textContent = link.label;
      links.append(anchor);
    }
    if (links.childElementCount) header.append(links);
    container.replaceChildren(header);

    if (profile.bio) {
      const about = document.createElement('section');
      about.className = 'member-about';
      const heading = document.createElement('h2');
      heading.textContent = 'About me';
      const bio = document.createElement('p');
      bio.textContent = profile.bio;
      about.append(heading, bio);
      container.append(about);
    }
    container.hidden = false;
  }

  async function loadAvatar(client, path) {
    if (!path) return null;
    const { data, error } = await client.storage.from('dimension-avatars').download(path);
    return !error && data ? URL.createObjectURL(data) : null;
  }

  window.dimensionProfile = { httpsLink, render, loadAvatar };
})();
