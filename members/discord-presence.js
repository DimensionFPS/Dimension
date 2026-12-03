/* Discord presence via the Lanyard REST API. */
(() => {
  const labels = new Map([
    ['online', 'Online'],
    ['idle', 'Idle'],
    ['dnd', 'Do Not Disturb'],
    ['offline', 'Offline'],
    ['invisible', 'Offline']
  ]);
  const refreshMs = 60000;
  // Keep only the most recent lookup so edits and preview redraws share one request.
  let latest;

  async function lookup(id) {
    try {
      const response = await fetch('https://api.lanyard.rest/v1/users/' + id, {
        cache: 'no-store',
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) return null;
      const result = await response.json();
      const presence = result.data?.discord_status;
      return result.success && labels.has(presence) ? presence : null;
    } catch {
      return null;
    }
  }

  async function refresh(status) {
    const id = status.dataset.discordId;
    if (!/^\d{17,20}$/.test(id)) return;
    if (latest?.id !== id || Date.now() >= latest.expires) {
      latest = { id, expires: Date.now() + refreshMs, result: lookup(id) };
    }
    const presence = await latest.result;
    if (!status.isConnected || status.dataset.discordId !== id) return;
    if (!presence && status.id !== 'discord-status') {
      status.hidden = true;
      return;
    }
    const label = labels.get(presence) || 'Discord status unavailable';
    if (status.textContent !== label) status.textContent = label;
    status.dataset.presence = presence || 'unavailable';
    status.hidden = false;
  }

  function refreshPage() {
    if (!document.hidden) document.querySelectorAll('[data-discord-id]').forEach(refresh);
  }

  window.dimensionDiscordPresence = { refresh };
  refreshPage();
  setInterval(refreshPage, refreshMs);
  document.addEventListener('visibilitychange', refreshPage);
})();
