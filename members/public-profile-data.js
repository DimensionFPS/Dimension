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
      if (!response.ok) throw new Error('Profile request failed');
      return response;
    });
  }

  const profile = username && config
    ? request('/rest/v1/rpc/dimension_public_profile?' + new URLSearchParams({ profile_username: username }), { cache: 'no-store' })
      .then(response => response.json()).catch(() => undefined)
    : null;
  window.dimensionPublicProfileData = { username, config, request, profile };
})();
