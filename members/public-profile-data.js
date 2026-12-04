(() => {
  const match = location.pathname.match(/^\/u\/([a-z0-9][a-z0-9_-]{2,23})\/?$/);
  const username = match?.[1] === 'dimension' ? null : match?.[1];
  const config = window.dimensionMembersConfig;

  function request(path, { timeout = 12000, ...options } = {}) {
    return fetch(config.url + path, {
      ...options,
      signal: AbortSignal.timeout(timeout),
      headers: { apikey: config.publishableKey, ...options.headers }
    }).then(response => {
      if (!response.ok) {
        const error = new Error('Profile request failed');
        error.status = response.status;
        throw error;
      }
      return response;
    });
  }

  async function readProfile() {
    const path = '/rest/v1/rpc/dimension_public_profile?' + new URLSearchParams({ profile_username: username });
    for (const timeout of [5000, 7000]) {
      try {
        const response = await request(path, { cache: 'no-store', timeout });
        return await response.json();
      } catch (error) {
        if (error.status && error.status < 500) return;
      }
    }
  }

  const profile = username && config ? readProfile() : null;
  window.dimensionPublicProfileData = { username, config, request, profile };
})();
