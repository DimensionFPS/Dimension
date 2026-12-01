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
    const rows = Object.entries(platforms).map(([platform, { label }]) => {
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

  function open(client, onChange) {
    const current = { client, onChange, connections: {} };
    active = current;
    refresh(current).then(() => {
      if (current !== active) return;
      const query = new URLSearchParams(location.search);
      const outcome = query.get('connection');
      const platform = query.get('platform');
      if (!outcome || !Object.hasOwn(platforms, platform)) return;
      history.replaceState(null, '', location.pathname);
      const label = platforms[platform].label;
      const messages = {
        connected: label + ' connected.',
        cancelled: 'Connection cancelled.',
        expired: 'This connection request expired. Try again.',
        unavailable: label + ' is not configured on the preview yet.',
        'no-profile': 'The provider did not return a single profile. Try the account or channel you want to link.',
        'already-connected': 'That account is connected to another member profile.'
      };
      status.textContent = Object.hasOwn(messages, outcome) ? messages[outcome] : 'Could not verify this account. Try again.';
    }).catch(() => {
      if (current === active) status.textContent = 'Could not load your connections. Try refreshing.';
    });
  }

  window.dimensionSocialEditor = { open, close };
})();
