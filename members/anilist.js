(() => {
  const usernamePattern = /^[a-z0-9_-]{2,40}$/i;
  const pageSize = 12;
  const statuses = [
    ['ALL', 'All'], ['CURRENT', 'Watching'], ['COMPLETED', 'Completed'],
    ['PLANNING', 'Planning'], ['PAUSED', 'Paused'], ['DROPPED', 'Dropped']
  ];
  const group = status => status === 'REPEATING' ? 'CURRENT' : status;
  const title = entry => entry.media.title?.english || entry.media.title?.romaji || entry.media.title?.native || 'Untitled';
  let latest;
  const query = `query ($username: String!, $chunk: Int!) {
    MediaListCollection(userName: $username, type: ANIME, forceSingleCompletedList: true, chunk: $chunk, perChunk: 500) {
      hasNextChunk
      lists {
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

  function editor(form) {
    const enabled = form.querySelector('#show-anilist');
    const username = form.querySelector('#anilist-username');
    function update() {
      username.required = enabled.checked;
      username.disabled = !enabled.checked;
    }
    enabled.addEventListener('input', update);
    return {
      load(value) {
        const saved = settings(value);
        enabled.checked = saved.enabled;
        username.value = saved.username;
        update();
      },
      read() {
        return { enabled: enabled.checked, username: username.value.trim() };
      }
    };
  }

  async function fetchList(username) {
    const entries = new Map();
    let more = true;
    for (let chunk = 1; more && chunk <= 6; chunk++) {
      const response = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ query, variables: { username, chunk } }),
        signal: AbortSignal.timeout(8000)
      });
      if (response.status === 429) throw new Error('AniList is busy. Try again in a moment.');
      if (response.status === 404) throw new Error('This AniList profile is unavailable or private.');
      if (!response.ok) throw new Error('AniList could not be reached. Try again.');
      const result = await response.json().catch(() => null);
      if (!result) throw new Error('AniList could not be reached. Try again.');
      const collection = result.data?.MediaListCollection;
      if (!collection || result.errors?.length) throw new Error('This AniList profile is unavailable or private.');
      for (const list of collection.lists || []) {
        for (const entry of list.entries || []) {
          if (entry?.private !== true && Number.isSafeInteger(entry?.media?.id) && entry.media.id > 0) {
            entries.set(entry.media.id, entry);
          }
        }
      }
      more = collection.hasNextChunk;
    }
    return { entries: [...entries.values()], more };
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

  function render(username) {
    const section = document.createElement('section');
    section.id = 'anilist';
    section.className = 'member-anilist';
    section.dataset.sectionKind = 'anilist';
    section.dataset.anilistUsername = username;
    section.innerHTML = `
      <h2>AniList</h2>
      <div class="member-anilist-panel">
        <div class="member-anilist-summary"><span></span></div>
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
    const note = section.querySelector('.member-anilist-status');
    const grid = section.querySelector('.member-anilist-grid');
    const more = section.querySelector('.member-anilist-more');
    const retry = section.querySelector('.member-anilist-retry');
    let entries = [];
    let limit = pageSize;

    function paint() {
      const keyword = search.value.trim().toLowerCase();
      const available = entries.filter(entry => (filter.value === 'ALL' || group(entry.status) === filter.value)
        && Object.values(entry.media.title || {}).some(value => typeof value === 'string' && value.toLowerCase().includes(keyword)));
      const compare = {
        updated: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
        score: (a, b) => (b.score || 0) - (a.score || 0),
        title: (a, b) => title(a).localeCompare(title(b)),
        progress: (a, b) => (b.progress || 0) - (a.progress || 0)
      };
      available.sort(compare[sort.value]);
      grid.replaceChildren(...available.slice(0, limit).map(card));
      more.hidden = available.length <= limit;
      note.textContent = available.length ? '' : entries.length ? 'No titles match these filters.' : 'No public anime entries yet.';
    }

    function resetList() {
      limit = pageSize;
      paint();
    }
    filter.addEventListener('change', resetList);
    search.addEventListener('input', resetList);
    sort.addEventListener('change', resetList);
    more.addEventListener('click', () => {
      const firstAdded = limit;
      limit += pageSize;
      paint();
      grid.children[firstAdded]?.querySelector('a').focus();
    });

    async function showList() {
      retry.hidden = true;
      note.textContent = 'Loading anime list…';
      try {
        const result = await load(username);
        entries = result.entries;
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
          entries.length + (result.more ? '+' : '') + ' anime',
          (counts.COMPLETED || 0) + ' completed',
          (counts.CURRENT || 0) + ' watching',
          episodes.toLocaleString() + ' episodes',
          scored ? (totalScore / scored).toFixed(1) + ' mean score' : null
        ].filter(Boolean).join(' · ');
        filter.replaceChildren(...statuses.filter(([key]) => key === 'ALL' || counts[key])
          .map(([key, label]) => new Option(label + ' (' + counts[key] + ')', key)));
        controls.hidden = !entries.length;
        paint();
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

  window.dimensionAniList = { settings, editor, render };
})();
