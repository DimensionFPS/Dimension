/* Discord profile + live status via Lanyard REST API.
   User ID: 712331491333636160
   Docs: https://github.com/Phineas/lanyard
   Note: Live status only works if you're in a server with the Lanyard bot.
   Join https://discord.gg/lanyard to enable live tracking. */
(function () {
  'use strict';

  var USER_ID = '712331491333636160';
  var API = 'https://api.lanyard.rest/v1/users/' + USER_ID;
  var AVATAR_CDN = 'https://cdn.discordapp.com/avatars/' + USER_ID + '/';
  var LANYARD_INVITE = 'https://discord.gg/lanyard';

  // ==== CUSTOM IMAGES (set to null to use Discord's) ====
  var CUSTOM_AVATAR_URL = 'images/avatar.gif';
  var CUSTOM_BANNER_URL = 'images/banner.webp';

  var $ = function (sel) { return document.querySelector(sel); };

  /* ---------- Elements to update ---------- */
  var heroAvatar = $('.dc-av');
  var heroUsername = $('.dc-body h3');
  var heroDiscriminator = $('.dc-user');
  var heroStatus = $('.dc-sec p');
  var heroBanner = $('.dc-banner');
  var socialCard = $('#copy');
  var socialStatus = socialCard ? socialCard.querySelector('.rl') : null;
  var socialActivity = socialCard ? socialCard.querySelector('p') : null;

  /* ---------- Static fallback data ---------- */
  var STATIC_DATA = {
    username: 'dimensiongfx',
    globalName: 'Dimension',
    discriminator: '0',
    avatar: null,
    banner: null,
    accentColor: null
  };

  /* ---------- Status mapping ---------- */
  var STATUS_LABEL = {
    online: { label: 'Online', dot: '#3ba55c' },
    idle: { label: 'Idle', dot: '#faa61a' },
    dnd: { label: 'Do Not Disturb', dot: '#ed4245' },
    offline: { label: 'Offline', dot: '#747f8d' },
    invisible: { label: 'Invisible', dot: '#747f8d' }
  };

  var ACTIVITY_TYPE = {
    0: 'Playing',
    1: 'Streaming',
    2: 'Listening to',
    3: 'Watching',
    4: 'Custom status',
    5: 'Competing in'
  };

  /* ---------- Helpers ---------- */
  function setStatusUI(status, activities, isLive) {
    var info = STATUS_LABEL[status] || STATUS_LABEL.offline;

    // Hero card status line
    if (heroStatus) {
      heroStatus.innerHTML = '<span style="display:inline-flex;align-items:center;gap:6px;">' +
        '<i style="width:8px;height:8px;border-radius:50%;background:' + info.dot + ';box-shadow:0 0 8px ' + info.dot + '"></i>' +
        info.label + '</span>';
    }

    // Social card chip
    if (socialStatus) {
      socialStatus.textContent = info.label;
      socialStatus.style.background = 'rgba(168,85,247,.14)';
      socialStatus.style.borderColor = 'rgba(168,85,247,.4)';
    }

    // Activity
    var activity = activities && activities[0];
    if (activity && heroStatus) {
      var type = ACTIVITY_TYPE[activity.type] || 'Activity';
      var name = activity.name || '';
      var details = activity.details || '';
      var state = activity.state || '';

      var parts = [];
      if (name) parts.push(name);
      if (details) parts.push(details);
      if (state) parts.push(state);

      var activityText = type + (parts.length ? ': ' + parts.join(' · ') : '');

      // Add activity line to hero status
      var existingActivity = heroStatus.querySelector('.dc-activity');
      if (existingActivity) existingActivity.remove();

      var activityEl = document.createElement('p');
      activityEl.className = 'dc-activity';
      activityEl.style.margin = '8px 0 0';
      activityEl.style.fontSize = '.82rem';
      activityEl.style.color = 'var(--muted)';
      activityEl.style.fontFamily = 'var(--mono)';
      activityEl.textContent = activityText;
      heroStatus.parentNode.appendChild(activityEl);

      // Social card activity
      if (socialActivity) {
        socialActivity.textContent = activityText;
      }
    }
  }

  function setAvatar(avatarHash, discriminator) {
    // Use custom avatar if provided
    if (CUSTOM_AVATAR_URL) {
      heroAvatar.innerHTML = '<img src="' + CUSTOM_AVATAR_URL + '" alt="Dimension" style="width:100%;height:100%;object-fit:cover;border-radius:50%">';
      return;
    }

    if (!avatarHash) {
      var defaultIdx = (discriminator || 0) % 5;
      heroAvatar.innerHTML = '<img src="https://cdn.discordapp.com/embed/avatars/' + defaultIdx + '.png" alt="Dimension" style="width:100%;height:100%;object-fit:cover;border-radius:50%">';
      return;
    }

    var isAnimated = avatarHash.startsWith('a_');
    var ext = isAnimated ? 'gif' : 'png';
    var url = AVATAR_CDN + avatarHash + '.' + ext + '?size=256';
    heroAvatar.innerHTML = '<img src="' + url + '" alt="Dimension" style="width:100%;height:100%;object-fit:cover;border-radius:50%">';
  }

  function setUsername(username, globalName, discriminator) {
    var displayName = globalName || username;
    if (heroUsername) heroUsername.textContent = displayName;
    if (heroDiscriminator) {
      var tag = discriminator && discriminator !== '0' ? username + '#' + discriminator : username;
      heroDiscriminator.textContent = tag;
    }
  }

  function setBanner(bannerHash) {
    // Use custom banner if provided
    if (CUSTOM_BANNER_URL) {
      if (heroBanner) {
        heroBanner.style.backgroundImage = 'url(' + CUSTOM_BANNER_URL + ')';
        heroBanner.style.backgroundSize = 'cover';
        heroBanner.style.backgroundPosition = 'center';
      }
      return;
    }

    if (!bannerHash) return;
    var isAnimated = bannerHash.startsWith('a_');
    var ext = isAnimated ? 'gif' : 'png';
    var url = 'https://cdn.discordapp.com/banners/' + USER_ID + '/' + bannerHash + '.' + ext + '?size=1024';
    if (heroBanner) {
      heroBanner.style.backgroundImage = 'url(' + url + ')';
      heroBanner.style.backgroundSize = 'cover';
      heroBanner.style.backgroundPosition = 'center';
    }
  }

  function showLanyardNotice() {
    if (!heroStatus) return;
    var notice = document.createElement('p');
    notice.className = 'dc-notice';
    notice.style.margin = '8px 0 0';
    notice.style.fontSize = '.7rem';
    notice.style.color = 'var(--muted)';
    notice.style.fontFamily = 'var(--mono)';
    notice.innerHTML = 'Live status unavailable. <a href="' + LANYARD_INVITE + '" target="_blank" rel="noopener" style="color:var(--accent2);text-decoration:underline;">Join Lanyard</a> to enable.';
    heroStatus.parentNode.appendChild(notice);
  }

  /* ---------- Fetch & Render ---------- */
  function fetchProfile() {
    return fetch(API, { headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) {
          var err = new Error('HTTP ' + res.status);
          err.status = res.status;
          throw err;
        }
        return res.json();
      })
      .then(function (data) {
        if (!data.success || !data.data) throw new Error('Invalid response');
        return data.data;
      })
      .catch(function (err) {
        return null;
      });
  }

  function render(data) {
    var isLive = !!data;
    var discord = (data && data.discord_user) || STATIC_DATA;
    var status = (data && data.discord_status) || 'offline';
    var activities = (data && data.activities) || [];

    if (discord) {
      setUsername(discord.username, discord.global_name, discord.discriminator);
      setAvatar(discord.avatar, discord.discriminator);
      // Always call setBanner to handle custom banner
      setBanner(discord.banner, discord.accent_color);
    }

    setStatusUI(status, activities, isLive);

    // Remove only the "Also find me on" span, keep the status <p>
    var dcSec = document.querySelector('.dc-sec');
    if (dcSec) {
      var alsoFindMe = dcSec.querySelector('span');
      if (alsoFindMe && alsoFindMe.textContent.includes('Also find me on')) {
        alsoFindMe.remove();
      }
    }

    if (!isLive) {
      showLanyardNotice();
    }
  }

  /* ---------- Boot ---------- */
  function init() {
    if (!heroAvatar || !heroUsername) return;
    fetchProfile().then(render);
    setInterval(function () { fetchProfile().then(render); }, 60000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();