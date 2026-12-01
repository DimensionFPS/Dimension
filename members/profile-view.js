(() => {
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
    const { platforms, icon, href } = window.dimensionSocialIcons;
    for (const [platform, { label }] of Object.entries(platforms)) {
      const destination = href(platform, profile.connections?.[platform]);
      if (!destination) continue;
      const anchor = document.createElement('a');
      anchor.href = destination;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.setAttribute('aria-label', label);
      anchor.title = label;
      anchor.append(icon(platform));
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

  window.dimensionProfile = { render, loadAvatar };
})();
