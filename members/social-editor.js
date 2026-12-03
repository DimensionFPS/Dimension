(() => {
  const list = document.getElementById('social-connections');
  const status = document.getElementById('connection-status');
  const { platforms, icon } = window.dimensionSocialIcons;
  let active = null;

  function close() {
    active = null;
    list.replaceChildren();
    status.textContent = '';
  }

  async function refresh(current) {
    const { data, error } = await current.client.rpc('dimension_my_socials');
    if (error) throw error;
    if (current !== active) return;
    current.connections = data || {};
    current.onChange(current.connections);
    render(current);
  }

  function render(current) {
    const available = Object.entries(platforms).filter(([platform]) =>
      platform !== 'discord' || current.hasDiscord || current.connections.discord
    );
    const rows = available.map(([platform, { label }]) => {
      const row = document.createElement('div');
      row.className = 'connection-row';
      const heading = document.createElement('span');
      heading.className = 'connection-platform';
      heading.append(icon(platform), label);
      const connected = Boolean(current.connections[platform]);
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = connected ? 'Disconnect' : 'Connect';
      button.setAttribute('aria-label', button.textContent + ' ' + label);
      button.addEventListener('click', () => { void change(current, platform, button); });
      row.append(heading, button);
      return row;
    });
    list.replaceChildren(...rows);
  }

  async function change(current, platform, button) {
    button.disabled = true;
    status.textContent = '';
    let leaving = false;
    try {
      if (current.connections[platform]) {
        const { error } = await current.client.rpc('dimension_disconnect_social', { target: platform });
        if (error) throw new Error('Could not disconnect this account. Try again.');
        await refresh(current);
        if (current === active) status.textContent = platforms[platform].label + ' disconnected.';
      } else if (platform === 'discord') {
        const { error } = await current.client.rpc('dimension_connect_discord');
        if (error) throw new Error('Could not connect your signed-in Discord account.');
        await refresh(current);
        if (current === active) status.textContent = 'Discord connected.';
      } else {
        const { data, error } = await current.client.auth.getSession();
        if (error || !data.session) throw new Error('Sign in again to connect an account.');
        const response = await fetch('/api/social/' + platform + '/start', {
          method: 'POST', headers: { authorization: 'Bearer ' + data.session.access_token }
        });
        const result = await response.json();
        if (!response.ok || !result.url) throw new Error(result.error || 'Could not start the connection.');
        if (current !== active) return;
        location.assign(result.url);
        leaving = true;
      }
    } catch (error) {
      if (current === active) status.textContent = error.message;
    } finally {
      if (!leaving) button.disabled = false;
    }
  }

  function open(client, onChange, hasDiscord) {
    const current = { client, onChange, hasDiscord, connections: {} };
    active = current;
    refresh(current).then(() => {
      if (current !== active) return;
      const query = new URLSearchParams(location.search);
      const outcome = query.get('connection');
      const platform = query.get('platform');
      const providerStatus = query.get('status');
      if (!outcome || !Object.hasOwn(platforms, platform)) return;
      history.replaceState(null, '', location.pathname);
      const label = platforms[platform].label;
      const messages = {
        connected: label + ' connected.',
        cancelled: 'Connection cancelled.',
        expired: 'This connection request expired. Try again.',
        unavailable: label + ' is not configured on the preview yet.',
        'no-profile': 'The provider did not return a single profile. Try the account or channel you want to link.',
        'redeem-failed': 'Could not retrieve the connection request. Try connecting again.',
        'token-failed': label + ' did not return an access token. Try connecting again.',
        'profile-failed': 'Could not look up your ' + label + ' profile. Try connecting again.',
        'save-failed': 'Could not save the verified connection. Try connecting again.',
        'tiktok-invalid-client': 'TikTok rejected the sandbox credentials. Check that the client key and secret are from the same sandbox.',
        'tiktok-invalid-grant': 'TikTok rejected the authorization code. Start a new connection and check the sandbox redirect URI if it happens again.',
        'tiktok-invalid-scope': 'TikTok rejected the requested scopes. Check user.info.basic and user.info.profile in the sandbox.',
        'tiktok-redirect-mismatch': 'TikTok rejected the token request because the callback URL did not match the authorization request.',
        'tiktok-invalid-request': 'TikTok rejected the token request as invalid.',
        'tiktok-unauthorized-client': 'TikTok did not authorize this app to exchange codes. Check Login Kit in the sandbox.',
        'tiktok-token-unavailable': 'TikTok reported a temporary token service error. Try connecting again.',
        'tiktok-token-format': 'TikTok returned an unreadable token response.',
        'youtube-api-disabled': 'YouTube Data API v3 is disabled for the Google project used by Vortex. Enable it in Google Cloud and try again.',
        'youtube-permission': 'Google did not grant access to read your YouTube channel. Reconnect and allow YouTube access on the consent screen.',
        'youtube-no-channel': 'YouTube found no channel for the account you selected. Retry with the Google account or Brand Account that owns your channel.',
        'youtube-multiple-channels': 'YouTube returned multiple channels. Retry and select the specific channel or Brand Account you want to link.',
        'youtube-lookup-failed': 'YouTube could not complete the channel lookup. Try again.',
        'youtube-response-unreadable': 'The YouTube lookup returned a response Vortex could not read.',
        'youtube-response-unexpected': 'The YouTube lookup returned an unexpected response without a channel list.',
        'youtube-channel-id-missing': 'The YouTube lookup returned a channel without a valid channel ID.',
        'already-connected': 'That account is connected to another member profile.'
      };
      const message = Object.hasOwn(messages, outcome) ? messages[outcome] : 'Could not verify this account. Try again.';
      status.textContent = /^[1-5][0-9]{2}$/.test(providerStatus)
        ? message + ' (HTTP ' + providerStatus + ')'
        : message;
    }).catch(() => {
      if (current === active) status.textContent = 'Could not load your connections. Try refreshing.';
    });
  }

  window.dimensionSocialEditor = { open, close };
})();
