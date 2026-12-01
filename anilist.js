/* AniList anime list — fetched live from AniList's public GraphQL API.
   Change ANILIST_USER if the AniList username ever changes. */
(function () {
  'use strict';

  var ANILIST_USER = 'DimensionFPS';
  var API = 'https://graphql.anilist.co';
  var CACHE_KEY = 'anilist:' + ANILIST_USER + ':v1';
  var NOTES_KEY = 'dimension:anime-notes:v1';
  var PAGE_SIZE = 48;
  var STALE_MS = 5 * 60 * 1000; // re-sync when the tab is revisited after this long

  var section = document.getElementById('anime');
  if (!section) return;

  var $ = function (id) { return document.getElementById(id); };
  var elStats = $('al-stats'), elTabs = $('al-tabs'), elSearch = $('al-search'),
      elSort = $('al-sort'), elGrid = $('al-grid'), elMore = $('al-more'),
      elStatus = $('al-status');

  var TABS = [
    { key: 'ALL', label: 'All' },
    { key: 'CURRENT', label: 'Watching' },
    { key: 'COMPLETED', label: 'Completed' },
    { key: 'PLANNING', label: 'Planning' },
    { key: 'PAUSED', label: 'Paused' },
    { key: 'DROPPED', label: 'Dropped' }
  ];

  var state = { entries: [], tab: 'ALL', q: '', sort: 'updated', shown: PAGE_SIZE, loadedAt: 0, loading: false };

  var QUERY =
    'query($u:String,$c:Int){' +
    'MediaListCollection(userName:$u,type:ANIME,forceSingleCompletedList:true,chunk:$c,perChunk:500){' +
    'hasNextChunk ' +
    'lists{entries{status score(format:POINT_10_DECIMAL) progress updatedAt ' +
    'media{id siteUrl format episodes title{romaji english native} coverImage{large color}}}}' +
    '}}';

  /* ---------- helpers ---------- */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function group(status) { return status === 'REPEATING' ? 'CURRENT' : status; }
  function titleOf(e) { var t = e.media.title; return t.english || t.romaji || t.native || 'Untitled'; }
  function fmtScore(n) { return n % 1 ? n.toFixed(1) : String(n); }
  function fmtFormat(f) {
    if (!f) return '';
    return f === 'TV' || f === 'OVA' || f === 'ONA' ? f : f.charAt(0) + f.slice(1).toLowerCase().replace(/_/g, ' ');
  }
  function setStatus(msg, kind) {
    elStatus.textContent = msg;
    elStatus.className = 'al-status' + (kind ? ' ' + kind : '');
  }

  /* ---------- data ---------- */
  function post(chunk) {
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ query: QUERY, variables: { u: ANILIST_USER, c: chunk } })
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (json) {
        if (!res.ok || json.errors) {
          var msg = (json.errors && json.errors[0] && json.errors[0].message) || ('HTTP ' + res.status);
          var err = new Error(msg);
          err.status = res.status;
          throw err;
        }
        return json.data.MediaListCollection;
      });
    });
  }

  function fetchAll() {
    var byId = {};
    function step(chunk) {
      return post(chunk).then(function (col) {
        (col.lists || []).forEach(function (l) {
          (l.entries || []).forEach(function (e) { byId[e.media.id] = e; });
        });
        if (col.hasNextChunk && chunk < 20) return step(chunk + 1);
      });
    }
    return step(1).then(function () {
      return Object.keys(byId).map(function (k) { return byId[k]; });
    });
  }

  function readCache() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY));
      return c && Array.isArray(c.entries) ? c : null;
    } catch (e) { return null; }
  }
  function writeCache(entries) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), entries: entries })); } catch (e) { /* storage full or blocked */ }
  }
  function readNotes() {
    try { var n = JSON.parse(localStorage.getItem(NOTES_KEY)); return n && typeof n === 'object' ? n : {}; }
    catch (e) { return {}; }
  }
  var animeNotes = readNotes();
  function saveNote(mediaId, value) {
    animeNotes[mediaId] = value;
    try { localStorage.setItem(NOTES_KEY, JSON.stringify(animeNotes)); return true; }
    catch (e) { return false; }
  }

  /* ---------- rendering ---------- */
  function renderStats() {
    var list = state.entries, done = 0, eps = 0, sum = 0, scored = 0;
    list.forEach(function (e) {
      if (e.status === 'COMPLETED') done++;
      eps += e.status === 'COMPLETED' && e.media.episodes ? Math.max(e.progress, e.media.episodes) : e.progress;
      if (e.score > 0) { sum += e.score; scored++; }
    });
    var items = [
      [list.length.toLocaleString(), 'Anime on my list'],
      [done.toLocaleString(), 'Completed'],
      [eps.toLocaleString(), 'Episodes watched'],
      [scored ? (sum / scored).toFixed(1) : '–', 'Mean score']
    ];
    elStats.textContent = '';
    items.forEach(function (it) {
      var s = el('div', 'stat');
      s.appendChild(el('b', null, it[0]));
      s.appendChild(el('span', null, it[1]));
      elStats.appendChild(s);
    });
  }

  function renderTabs() {
    var counts = { ALL: state.entries.length };
    state.entries.forEach(function (e) { var g = group(e.status); counts[g] = (counts[g] || 0) + 1; });
    elTabs.textContent = '';
    TABS.forEach(function (t) {
      if (t.key !== 'ALL' && !counts[t.key]) return;
      var b = el('button', 'al-tab' + (state.tab === t.key ? ' on' : ''));
      b.type = 'button';
      b.setAttribute('aria-pressed', state.tab === t.key ? 'true' : 'false');
      b.appendChild(document.createTextNode(t.label + ' '));
      b.appendChild(el('i', null, String(counts[t.key] || 0)));
      b.addEventListener('click', function () { state.tab = t.key; state.shown = PAGE_SIZE; renderTabs(); renderGrid(); });
      elTabs.appendChild(b);
    });
  }

  function visibleEntries() {
    var q = state.q.trim().toLowerCase();
    var out = state.entries.filter(function (e) {
      if (state.tab !== 'ALL' && group(e.status) !== state.tab) return false;
      if (!q) return true;
      var t = e.media.title;
      return [t.english, t.romaji, t.native].some(function (s) { return s && s.toLowerCase().indexOf(q) !== -1; });
    });
    var sorters = {
      updated: function (a, b) { return b.updatedAt - a.updatedAt; },
      score: function (a, b) { return b.score - a.score || b.updatedAt - a.updatedAt; },
      title: function (a, b) { return titleOf(a).localeCompare(titleOf(b)); },
      progress: function (a, b) { return b.progress - a.progress; }
    };
    return out.sort(sorters[state.sort] || sorters.updated);
  }

  function card(e) {
    var m = e.media, title = titleOf(e);
    var a = el('article', 'al-card');
    a.title = title;

    var cover = el('div', 'al-cover');
    if (m.coverImage.color) cover.style.backgroundColor = m.coverImage.color;
    var img = document.createElement('img');
    img.src = m.coverImage.large;
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    cover.appendChild(img);
    if (e.score > 0) cover.appendChild(el('span', 'al-score', '★ ' + fmtScore(e.score)));
    cover.appendChild(el('span', 'al-dot s-' + group(e.status)));

    var pct = e.status === 'COMPLETED' ? 100 : (m.episodes ? Math.min(100, e.progress / m.episodes * 100) : 0);
    if (state.tab === 'ALL' || group(e.status) === 'CURRENT') {
      var bar = el('i', 'al-bar'), fill = el('b');
      fill.style.width = pct + '%';
      bar.appendChild(fill);
      cover.appendChild(bar);
    }

    var info = el('div', 'al-info');
    var titleLink = el('a', 'al-title-link', title);
    titleLink.href = m.siteUrl;
    titleLink.target = '_blank';
    titleLink.rel = 'noopener';
    var titleHeading = el('h4', null);
    titleHeading.appendChild(titleLink);
    info.appendChild(titleHeading);
    var eps = m.episodes ? Math.min(e.progress, m.episodes) + ' / ' + m.episodes + ' eps' : e.progress + ' eps';
    if (e.status === 'COMPLETED' && m.episodes) eps = m.episodes + ' eps';
    info.appendChild(el('p', null, [fmtFormat(m.format), eps].filter(Boolean).join(' · ')));

    a.appendChild(cover);
    a.appendChild(info);

    var notes = el('div', 'al-notes');
    notes.appendChild(el('label', 'al-notes-label', 'My notes'));
    var textarea = el('textarea', 'al-notes-input');
    textarea.setAttribute('aria-label', 'Personal notes for ' + title);
    textarea.setAttribute('placeholder', 'Thoughts, favorite moments, characters, etc…');
    textarea.value = animeNotes[m.id] || '';
    var status = el('span', 'al-notes-status', 'Saved locally');
    textarea.addEventListener('input', function () {
      var saved = saveNote(m.id, textarea.value);
      status.textContent = saved ? 'Saved locally' : 'Could not save (storage unavailable)';
      status.classList.toggle('unsaved', !saved);
    });
    notes.appendChild(textarea);
    notes.appendChild(status);
    a.appendChild(notes);
    return a;
  }

  function renderGrid() {
    var list = visibleEntries();
    elGrid.textContent = '';
    elGrid.classList.remove('al-loading');
    if (!list.length) {
      elGrid.appendChild(el('p', 'al-empty', state.entries.length ? 'Nothing matches that filter.' : 'No anime on this list yet.'));
      elMore.hidden = true;
      return;
    }
    var frag = document.createDocumentFragment();
    list.slice(0, state.shown).forEach(function (e) { frag.appendChild(card(e)); });
    elGrid.appendChild(frag);
    var left = list.length - state.shown;
    elMore.hidden = left <= 0;
    if (left > 0) elMore.textContent = 'Show more (' + left + ' left)';
  }

  function renderAll() { renderStats(); renderTabs(); renderGrid(); }

  function renderSkeleton() {
    elGrid.classList.add('al-loading');
    elGrid.textContent = '';
    for (var i = 0; i < 12; i++) {
      var c = el('div', 'al-card sk-card');
      c.appendChild(el('div', 'al-cover'));
      var info = el('div', 'al-info');
      info.appendChild(el('h4', null, '\u00a0'));
      c.appendChild(info);
      elGrid.appendChild(c);
    }
  }

  /* ---------- load / sync ---------- */
  function load() {
    if (state.loading) return;
    state.loading = true;
    setStatus('Syncing with AniList…');
    fetchAll().then(function (entries) {
      state.entries = entries;
      state.loadedAt = Date.now();
      writeCache(entries);
      renderAll();
      setStatus('Live from AniList · synced ' + new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), 'ok');
    }).catch(function (err) {
      if (state.entries.length) {
        setStatus('Couldn’t reach AniList, so this is a saved copy.', 'warn');
      } else {
        elGrid.classList.remove('al-loading');
        elGrid.textContent = '';
        var msg = err.status === 404
          ? 'AniList couldn’t find that profile, or the list is private.'
          : err.status === 429
            ? 'AniList is rate-limiting requests right now. Try again in a minute.'
            : 'Couldn’t load the list from AniList. Try again in a moment.';
        elGrid.appendChild(el('p', 'al-empty', msg));
        elStats.textContent = '';
        elTabs.textContent = '';
        setStatus('', '');
      }
    }).then(function () { state.loading = false; });
  }

  /* ---------- events ---------- */
  elSearch.addEventListener('input', function () { state.q = elSearch.value; state.shown = PAGE_SIZE; renderGrid(); });
  elSort.addEventListener('change', function () { state.sort = elSort.value; state.shown = PAGE_SIZE; renderGrid(); });
  elMore.addEventListener('click', function () { state.shown += PAGE_SIZE; renderGrid(); });
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && state.loadedAt && Date.now() - state.loadedAt > STALE_MS) load();
  });

  /* ---------- boot ---------- */
  var cached = readCache();
  if (cached) {
    state.entries = cached.entries;
    renderAll();
  } else {
    renderSkeleton();
  }
  load();
})();
