/* Discord presence via the Lanyard REST API. */
(function () {
  'use strict';

  const status = document.getElementById('discord-status');
  if (!status) return;

  const api = 'https://api.lanyard.rest/v1/users/712331491333636160';
  const labels = new Map([
    ['online', 'Online'],
    ['idle', 'Idle'],
    ['dnd', 'Do Not Disturb'],
    ['offline', 'Offline'],
    ['invisible', 'Offline']
  ]);

  async function refreshStatus() {
    let presence;
    try {
      const response = await fetch(api, {
        cache: 'no-store',
        signal: AbortSignal.timeout(10000)
      });
      if (response.ok) {
        const result = await response.json();
        if (result.success) presence = result.data?.discord_status;
      }
    } catch {
      // A failed request does not establish that Discord is offline.
    }

    const label = labels.get(presence) || 'Discord status unavailable';
    if (status.textContent !== label) status.textContent = label;
    status.dataset.presence = labels.has(presence) ? presence : 'unavailable';
  }

  refreshStatus();
  setInterval(refreshStatus, 60000);
})();
