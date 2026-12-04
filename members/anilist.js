(() => {
  const usernamePattern = /^[a-z0-9_-]{2,40}$/i;
  const pageSize = 12;
  const statuses = [
    ['ALL', 'All'], ['CURRENT', 'Watching'], ['COMPLETED', 'Completed'],
    ['PLANNING', 'Planning'], ['PAUSED', 'Paused'], ['DROPPED', 'Dropped']
  ];
  const statusLabels = new Map(statuses);
  const colorPattern = /^#[0-9a-f]{6}$/i;
  const group = status => status === 'REPEATING' ? 'CURRENT' : status;
  const title = entry => entry.media.title?.english || entry.media.title?.romaji || entry.media.title?.native || 'Untitled';
  let latest;
  const query = `query ($username: String!, $chunk: Int!) {
    MediaListCollection(userName: $username, type: ANIME, forceSingleCompletedList: true, chunk: $chunk, perChunk: 500) {
      hasNextChunk
      lists {
        name isCustomList
        entries {
          private status score(format: POINT_10_DECIMAL) progress updatedAt notes
          media { id episodes title { english romaji native } coverImage { large } }
        }
      }
    }
  }`;

  function settings(value) {
    const username = typeof value?.username === 'string' && usernamePattern.test(value.username) ? value.username : '';
    return { enabled: value?.enabled === true, username };
  }

  function visibleStatus(value) {
    return value === 'CUSTOM' || statusLabels.has(value) ? value : 'ALL';
  }

  function customListName(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function titleColors(value) {
    return {
      background: typeof value?.background === 'string' && colorPattern.test(value.background) ? value.background.toLowerCase() : '#221a30',
      text: typeof value?.text === 'string' && colorPattern.test(value.text) ? value.text.toLowerCase() : '#d6adff'
    };
  }

  function appearance(value) {
    return {
      color: typeof value?.color === 'string' && colorPattern.test(value.color) ? value.color : '#140e21',
      opacity: Number.isInteger(value?.opacity) && value.opacity >= 0 && value.opacity <= 100 ? value.opacity : 91,
      blur: Number.isInteger(value?.blur) && value.blur >= 0 && value.blur <= 24 ? value.blur : 0
    };
  }

  function isLight(color) {
    const [red, green, blue] = color.slice(1).match(/../g).map(hex => {
      const srgb = parseInt(hex, 16) / 255;
      return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4;
    });
    return red * .2126 + green * .7152 + blue * .0722 >= .3;
  }

  function applyAppearance(section, value, cardColors) {
    if (!section) return;
    const { color, opacity, blur } = appearance(value);
    const { background, text } = titleColors(cardColors);
    const light = opacity >= 65 && isLight(color);
    section.style.setProperty('--anilist-panel-color', color);
    section.style.setProperty('--anilist-panel-opacity', opacity + '%');
    section.style.setProperty('--anilist-panel-filter', blur ? 'blur(' + blur + 'px)' : 'none');
    section.style.setProperty('--anilist-panel-ink', light ? '#160f20' : '#f6f0ff');
    section.style.setProperty('--anilist-card-background', background);
    section.style.setProperty('--anilist-title-color', text);
    section.style.setProperty('--anilist-card-ink', isLight(background) ? '#160f20' : '#d4c7e6');
  }

  function applyNote(section, value) {
    if (!section) return;
    const note = section.querySelector('.member-anilist-intro');
    note.textContent = typeof value === 'string' ? value.trim() : '';
    note.hidden = !note.textContent;
  }

  function editor(form) {
    const enabled = form.querySelector('#show-anilist');
    const username = form.querySelector('#anilist-username');
    const statusField = form.querySelector('#anilist-status-field');
    const status = form.querySelector('#anilist-visible-status');
    const customField = form.querySelector('#anilist-custom-list-field');
    const customList = form.querySelector('#anilist-custom-list');
    const noteField = form.querySelector('#anilist-note-field');
    const note = form.querySelector('#anilist-note');
    const panel = form.querySelector('.member-anilist-appearance');
    const color = form.querySelector('#anilist-color');
    const opacity = form.querySelector('#anilist-opacity');
    const blur = form.querySelector('#anilist-blur');
    const cardBackground = form.querySelector('#anilist-title-background');
    const titleText = form.querySelector('#anilist-title-color');
    status.replaceChildren(
      ...statuses.map(([key, label]) => new Option(key === 'ALL' ? 'All anime' : label, key)),
      new Option('Custom list', 'CUSTOM')
    );
    function updateReadout(input, unit) {
      const value = input.value + unit;
      input.labels[0].querySelector('output').value = value;
      input.setAttribute('aria-valuetext', value);
    }
    function update() {
      username.required = enabled.checked;
      username.disabled = !enabled.checked;
      statusField.hidden = !enabled.checked;
      const showCustom = enabled.checked && status.value === 'CUSTOM';
      customField.hidden = !showCustom;
      customList.disabled = !showCustom;
      customList.required = showCustom;
      noteField.hidden = !enabled.checked;
      panel.hidden = !enabled.checked;
    }
    enabled.addEventListener('input', update);
    status.addEventListener('input', update);
    opacity.addEventListener('input', () => updateReadout(opacity, '%'));
    blur.addEventListener('input', () => updateReadout(blur, ' px'));
    return {
      load(profile) {
        const saved = settings(profile?.anilist);
        const style = appearance(profile?.anilistAppearance);
        const colors = titleColors(profile?.anilistTitleColors);
        enabled.checked = saved.enabled;
        status.value = visibleStatus(profile?.anilistStatus);
        customList.value = customListName(profile?.anilistCustomList);
        cardBackground.value = colors.background;
        titleText.value = colors.text;
        username.value = saved.username;
        note.value = profile?.anilistNote || '';
        color.value = style.color;
        opacity.value = style.opacity;
        blur.value = style.blur;
        updateReadout(opacity, '%');
        updateReadout(blur, ' px');
        update();
      },
      read() {
        const listName = status.value === 'CUSTOM' ? customListName(customList.value) : '';
        return {
          anilist: { enabled: enabled.checked, username: username.value.trim() },
          anilistNote: note.value.trim(),
          anilistStatus: !enabled.checked && status.value === 'CUSTOM' && !listName ? 'ALL' : status.value,
          anilistCustomList: listName,
          anilistTitleColors: { background: cardBackground.value, text: titleText.value },
          anilistAppearance: { color: color.value, opacity: opacity.valueAsNumber, blur: blur.valueAsNumber }
        };
      }
    };
  }

  async function fetchList(username) {
    const entries = new Map();
    const customLists = new Map();
    const profile = window.dimensionPublicProfileData?.username;
    let useSiteRoute = false;
    let more = true;
    for (let chunk = 1; more && chunk <= 6; chunk++) {
      let response;
      if (!useSiteRoute) {
        response = await fetch('https://graphql.anilist.co', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ query, variables: { username, chunk } }),
          signal: AbortSignal.timeout(8000)
        }).catch(() => null);
        useSiteRoute = Boolean(profile && (!response || response.status === 403));
      }
      if (useSiteRoute) {
        response = await fetch('/api/anilist?' + new URLSearchParams({ profile, chunk }), {
          signal: AbortSignal.timeout(13000)
        });
      }
      if (!response) throw new Error('AniList could not be reached. Try again.');
      if (response.status === 429) throw new Error('AniList is busy. Try again in a moment.');
      if (response.status === 404) throw new Error('This AniList profile is unavailable or private.');
      if (!response.ok) throw new Error('AniList could not be reached. Try again.');
      const result = await response.json().catch(() => null);
      if (!result) throw new Error('AniList could not be reached. Try again.');
      const collection = result.data?.MediaListCollection;
      if (!collection || result.errors?.length) throw new Error('This AniList profile is unavailable or private.');
      for (const list of collection.lists || []) {
        const name = list.isCustomList === true ? customListName(list.name) : '';
        if (name && !customLists.has(name)) customLists.set(name, new Map());
        const members = customLists.get(name);
        for (const entry of list.entries || []) {
          if (entry?.private !== true && Number.isSafeInteger(entry?.media?.id) && entry.media.id > 0) {
            entries.set(entry.media.id, entry);
            members?.set(entry.media.id, entry);
          }
        }
      }
      more = collection.hasNextChunk;
    }
    return { entries: [...entries.values()], customLists, more };
  }

  function load(username) {
    const key = username.toLowerCase();
    if (latest?.key !== key || latest.expires < Date.now()) {
      const request = { key, expires: Date.now() + 300000 };
      latest = request;
      request.result = fetchList(username).catch(error => {
        if (latest === request) latest = null;
        throw error;
      });
    }
    return latest.result;
  }

  function externalLink(address, label) {
    const link = document.createElement('a');
    link.href = address;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = label;
    return link;
  }

  function card(entry) {
    const item = document.createElement('article');
    const cover = document.createElement('div');
    cover.className = 'member-anilist-cover';
    const url = entry.media.coverImage?.large;
    if (typeof url === 'string' && /^https:\/\/(?:[a-z0-9-]+\.)*anilist\.co\//i.test(url)) {
      const image = new Image();
      image.src = url;
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.addEventListener('error', () => image.remove(), { once: true });
      cover.append(image);
    }
    const name = document.createElement('h3');
    name.append(externalLink('https://anilist.co/anime/' + entry.media.id, title(entry)));
    const progress = document.createElement('p');
    const episodes = entry.media.episodes;
    const watched = entry.status === 'COMPLETED' && Number.isInteger(episodes) ? episodes : entry.progress || 0;
    const score = Number.isFinite(entry.score) && entry.score > 0 ? ' · ★ ' + entry.score : '';
    progress.textContent = watched + (episodes ? ' / ' + episodes : '') + ' episodes' + score;
    item.append(cover, name, progress);
    if (typeof entry.notes === 'string' && entry.notes.trim()) {
      const note = document.createElement('p');
      note.className = 'member-anilist-note';
      note.textContent = entry.notes;
      item.append(note);
    }
    return item;
  }

  function render(username, status, customList) {
    const section = document.createElement('section');
    section.id = 'anilist';
    section.className = 'member-anilist';
    section.dataset.sectionKind = 'anilist';
    section.dataset.anilistUsername = username;
    section.dataset.anilistStatus = status;
    section.dataset.anilistCustomList = customList;
    section.innerHTML = `
      <h2>AniList</h2>
      <div class="member-anilist-panel">
        <div class="member-anilist-summary"><span></span></div>
        <p class="member-anilist-intro" hidden></p>
        <div class="member-anilist-controls" hidden>
          <label>Status <select aria-label="Anime status"></select></label>
          <label>Search <input type="search" placeholder="Search titles" aria-label="Search anime" autocomplete="off"></label>
          <label>Sort <select aria-label="Sort anime">
            <option value="updated">Recently updated</option>
            <option value="score">Highest score</option>
            <option value="title">Title A–Z</option>
            <option value="progress">Most episodes</option>
          </select></label>
        </div>
        <p class="member-anilist-status" role="status"></p>
        <div class="member-anilist-grid"></div>
        <button type="button" class="member-anilist-more" hidden>Show more</button>
        <button type="button" class="member-anilist-retry" hidden>Retry</button>
      </div>`;
    const summary = section.querySelector('.member-anilist-summary');
    summary.prepend(externalLink('https://anilist.co/user/' + encodeURIComponent(username) + '/animelist', 'View @' + username + ' on AniList'));
    const controls = section.querySelector('.member-anilist-controls');
    const [filter, search, sort] = controls.querySelectorAll('input, select');
    const restricted = status !== 'ALL';
    const custom = status === 'CUSTOM';
    filter.closest('label').hidden = restricted;
    const note = section.querySelector('.member-anilist-status');
    const grid = section.querySelector('.member-anilist-grid');
    const more = section.querySelector('.member-anilist-more');
    const retry = section.querySelector('.member-anilist-retry');
    let entries = [];
    let available = [];
    const pagination = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !more.hidden && document.activeElement !== more) appendNext();
    }, { rootMargin: '0px 0px 220px' }) : null;

    function appendNext() {
      const start = grid.childElementCount;
      grid.append(...available.slice(start, start + pageSize).map(card));
      more.hidden = available.length <= grid.childElementCount;
      pagination?.unobserve(more);
      if (!more.hidden) pagination?.observe(more);
    }

    function resetList() {
      const keyword = search.value.trim().toLowerCase();
      available = entries.filter(entry => (filter.value === 'ALL' || group(entry.status) === filter.value)
        && Object.values(entry.media.title || {}).some(value => typeof value === 'string' && value.toLowerCase().includes(keyword)));
      const compare = {
        updated: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
        score: (a, b) => (b.score || 0) - (a.score || 0),
        title: (a, b) => title(a).localeCompare(title(b)),
        progress: (a, b) => (b.progress || 0) - (a.progress || 0)
      };
      available.sort(compare[sort.value]);
      grid.replaceChildren();
      appendNext();
      const emptyMessage = custom ? 'No public anime entries in this list yet.'
        : restricted ? 'No public anime entries in this status yet.' : 'No public anime entries yet.';
      note.textContent = available.length ? '' : entries.length ? 'No titles match these filters.' : emptyMessage;
    }

    filter.addEventListener('change', resetList);
    search.addEventListener('input', resetList);
    sort.addEventListener('change', resetList);
    more.addEventListener('click', () => {
      const firstAdded = grid.childElementCount;
      appendNext();
      grid.children[firstAdded]?.querySelector('a').focus();
    });

    async function showList() {
      retry.hidden = true;
      if (custom && !customList) {
        note.textContent = 'Enter the name of a custom AniList list.';
        return;
      }
      note.textContent = 'Loading anime list…';
      try {
        const result = await load(username);
        if (custom) {
          const list = result.customLists.get(customList);
          if (!list) {
            note.textContent = 'Could not find a public AniList list named “' + customList + '”.';
            return;
          }
          entries = [...list.values()];
        } else {
          entries = restricted ? result.entries.filter(entry => group(entry.status) === status) : result.entries;
        }
        const counts = { ALL: entries.length };
        let episodes = 0;
        let totalScore = 0;
        let scored = 0;
        for (const entry of entries) {
          counts[group(entry.status)] = (counts[group(entry.status)] || 0) + 1;
          episodes += entry.status === 'COMPLETED' ? Math.max(entry.media.episodes || 0, entry.progress || 0) : entry.progress || 0;
          if (Number.isFinite(entry.score) && entry.score > 0) {
            totalScore += entry.score;
            scored++;
          }
        }
        summary.querySelector('span').textContent = [
          restricted ? (custom ? customList : statusLabels.get(status)) : null,
          entries.length + (result.more ? '+' : '') + ' anime',
          restricted ? null : (counts.COMPLETED || 0) + ' completed',
          restricted ? null : (counts.CURRENT || 0) + ' watching',
          episodes.toLocaleString() + ' episodes',
          scored ? (totalScore / scored).toFixed(1) + ' mean score' : null
        ].filter(Boolean).join(' · ');
        filter.replaceChildren(...statuses.filter(([key]) => key === 'ALL' || counts[key])
          .map(([key, label]) => new Option(label + ' (' + counts[key] + ')', key)));
        controls.hidden = !entries.length;
        resetList();
      } catch (error) {
        note.textContent = error instanceof Error && !['TimeoutError', 'TypeError'].includes(error.name)
          ? error.message : 'AniList could not be reached. Try again.';
        retry.hidden = false;
      }
    }
    retry.addEventListener('click', showList);
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        void showList();
      }, { rootMargin: '120px 0px' });
      observer.observe(section);
    } else {
      void showList();
    }
    return section;
  }

  window.dimensionAniList = { settings, editor, render, visibleStatus, customListName, applyAppearance, applyNote };
})();
