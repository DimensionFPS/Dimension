(() => {
  const signIn = document.getElementById('discord-sign-in');
  const signOut = document.getElementById('sign-out');
  const status = document.getElementById('status');
  const welcome = document.getElementById('member-welcome');
  const ownerDashboard = document.getElementById('owner-dashboard-link');
  const config = window.dimensionMembersConfig;

  if (!config || !window.supabase) {
    status.textContent = 'Member sign-in is not configured for this preview.';
    return;
  }

  const client = window.supabase.createClient(config.url, config.publishableKey, {
    auth: { flowType: 'pkce', detectSessionInUrl: false }
  });

  async function showSession(session) {
    welcome.hidden = Boolean(session);
    signIn.disabled = false;
    signOut.hidden = !session;
    ownerDashboard.hidden = true;
    window.dimensionEditor.close();
    if (!session) return;

    const { data: invited, error } = await client.rpc('dimension_is_invited');
    status.textContent = error
      ? 'We could not check your invite. Try signing in again.'
      : invited
        ? 'Your Discord account is invited and signed in.'
        : 'This Discord account does not have an active invite.';

    if (invited && !error) {
      await window.dimensionEditor.open(client, true);
      const owner = await client.rpc('dimension_is_owner').then(result => result.data === true, () => false);
      ownerDashboard.hidden = !owner || !welcome.hidden;
    }
  }

  signIn.addEventListener('click', async () => {
    signIn.disabled = true;
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'discord',
        options: { redirectTo: new URL('/members/', location.origin).href }
      });
      if (!error) return;
    } catch {
      // Use the same recovery message for a failed request or connection.
    }
    status.textContent = 'We could not open Discord sign-in. Try again.';
    signIn.disabled = false;
  });

  signOut.addEventListener('click', async () => {
    signOut.disabled = true;
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      await showSession(null);
      status.textContent = 'Signed out.';
    } catch {
      status.textContent = 'We could not sign you out. Try again.';
    } finally {
      signOut.disabled = false;
    }
  });

  async function initialize() {
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    if (params.has('code') || params.has('error')) history.replaceState(null, '', location.pathname);

    if (params.has('error')) {
      await showSession(null);
      status.textContent = 'Sign-in did not finish. Check your invite and try again with the Discord account that received it.';
      return;
    }

    const result = code
      ? await client.auth.exchangeCodeForSession(code)
      : await client.auth.getSession();

    if (result.error) throw result.error;
    await showSession(result.data.session);
  }

  initialize().catch(() => {
    status.textContent = 'Sign-in did not finish. Try again from this browser.';
    welcome.hidden = false;
    signIn.disabled = false;
  });
})();
