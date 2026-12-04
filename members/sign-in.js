(() => {
  const signIn = document.getElementById('sign-in-form');
  const signUp = document.getElementById('invite-form');
  const convert = document.getElementById('convert-form');
  const passwordSetup = document.getElementById('start-password-setup');
  const signOut = document.getElementById('sign-out');
  const status = document.getElementById('status');
  const authStatus = document.getElementById('auth-status');
  const welcome = document.getElementById('member-welcome');
  const ownerDashboard = document.getElementById('owner-dashboard-link');
  const loading = document.getElementById('member-loading');
  const retry = document.getElementById('retry-member-access');
  const access = document.querySelector('.member-access');
  const config = window.dimensionMembersConfig;

  function setLoading(pending) {
    loading.hidden = !pending;
    access.hidden = pending;
  }

  function withDeadline(operation) {
    let timer;
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new DOMException('The request took too long.', 'TimeoutError')), 12000);
    });
    return Promise.race([operation, timeout]).finally(() => clearTimeout(timer));
  }

  retry.addEventListener('click', () => location.reload());

  if (!config || !window.supabase) {
    status.textContent = config ? 'The sign-in service couldn’t load. Try again.' : 'Member sign-in is not configured for this preview.';
    retry.hidden = !config;
    setLoading(false);
    return;
  }

  const client = window.supabase.createClient(config.url, config.publishableKey, {
    auth: { flowType: 'pkce', detectSessionInUrl: false }
  });
  const controls = [...welcome.querySelectorAll('button')];
  const usernamePattern = /^[a-z0-9][a-z0-9_-]{2,23}$/;
  const loginDomain = '@vortex.invalid';
  let setupToken;
  let sessionView = 0;

  function toggleForm(register) {
    convert.hidden = true;
    signIn.hidden = register;
    signUp.hidden = !register;
    const form = register ? signUp : signIn;
    const other = register ? signIn : signUp;
    if (!form.elements.username.value) form.elements.username.value = other.elements.username.value;
    other.reset();
    authStatus.textContent = '';
    form.querySelector('input').focus();
  }

  document.getElementById('show-sign-up').addEventListener('click', () => toggleForm(true));
  document.getElementById('show-sign-in').addEventListener('click', () => toggleForm(false));
  passwordSetup.addEventListener('click', async () => {
    passwordSetup.disabled = true;
    authStatus.textContent = '';
    try {
      const { error } = await client.auth.signInWithOAuth({
        provider: 'discord', options: { redirectTo: new URL('/members/', location.origin).href }
      });
      if (!error) return;
    } catch {
      // Keep the same retry message for request and provider errors.
    }
    authStatus.textContent = 'Could not verify your existing Discord account. Try again.';
    passwordSetup.disabled = false;
  });

  async function showSession(session) {
    const view = ++sessionView;
    setLoading(Boolean(session));
    setupToken = null;
    ownerDashboard.hidden = true;
    welcome.hidden = Boolean(session);
    signOut.hidden = true;
    retry.hidden = true;
    status.textContent = '';
    if (!session) {
      window.dimensionEditor?.close();
      return;
    }

    signIn.reset();
    signUp.reset();
    convert.reset();
    convert.hidden = true;
    signOut.disabled = true;
    try {
      if (!window.dimensionEditor) throw new Error('Editor failed to load.');
      window.dimensionEditor.close();
      const hasDiscord = session.user?.identities?.some(identity => identity.provider === 'discord');
      const needsPassword = hasDiscord && !session.user?.email?.endsWith(loginDomain);
      const membership = withDeadline(client.rpc('dimension_is_invited'));
      const owner = withDeadline(client.rpc('dimension_is_owner')).then(result => result.data === true, () => false);
      // The profile RPC checks membership itself. Keep its result private until access is confirmed here.
      const profile = needsPassword ? null : withDeadline(client.rpc('dimension_my_profile')).catch(error => ({ error }));
      const { data: invited, error } = await membership;
      if (error) throw error;
      if (!invited) {
        status.textContent = 'This account does not have an active membership.';
        return;
      }
      if (needsPassword) {
        setupToken = session.access_token;
        welcome.hidden = false;
        signIn.hidden = signUp.hidden = true;
        convert.hidden = false;
        if (await owner) convert.elements.username.value = 'dimension';
        authStatus.textContent = '';
        return;
      }
      await window.dimensionEditor.open(client, hasDiscord, profile);
      retry.hidden = !document.getElementById('editor').hidden;
      void owner.then(isOwner => {
        if (view === sessionView) ownerDashboard.hidden = !isOwner;
      });
    } catch (error) {
      status.textContent = error.name === 'TimeoutError'
        ? 'Checking your membership took too long. Try loading the editor again.'
        : 'We could not open the editor. Try loading it again.';
      retry.hidden = false;
    } finally {
      setLoading(false);
      signOut.hidden = false;
      signOut.disabled = false;
      if (!welcome.hidden && !convert.hidden) convert.elements.username.focus();
    }
  }

  async function saveCredentials(action, username, password) {
    const headers = { 'Content-Type': 'application/json' };
    if (action === 'convert') headers.authorization = 'Bearer ' + setupToken;
    const response = await fetch('/api/member-credentials', {
      method: 'POST', headers, body: JSON.stringify({
        action, username, password,
        inviteKey: action === 'signup' ? document.getElementById('invite-key').value.trim() : undefined
      })
    });
    const result = await response.json().catch(() => ({}));
    return result.ready === true && response.ok ? null
      : result.error || 'Could not save these credentials. Try again.';
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const action = form === signUp ? 'signup' : form === convert ? 'convert' : null;
    const username = form.elements.username.value.trim().toLowerCase();
    const password = form.elements.password.value;
    if (!usernamePattern.test(username)) {
      authStatus.textContent = action
        ? 'Enter a username in the format shown above.'
        : 'Enter a valid username and password.';
      form.elements.username.focus();
      return;
    }
    if (action && new TextEncoder().encode(password).length > 72) {
      authStatus.textContent = 'This password is too long. Choose a shorter password.';
      form.elements.password.focus();
      return;
    }

    controls.forEach(button => { button.disabled = true; });
    signOut.disabled = true;
    authStatus.textContent = '';
    try {
      if (action) {
        const message = await saveCredentials(action, username, password);
        if (message) {
          authStatus.textContent = message;
          return;
        }
      }
      const result = await withDeadline(client.auth.signInWithPassword({ email: username + loginDomain, password }));
      if (result.error) {
        if (action) {
          form.reset();
          await showSession(null);
          toggleForm(false);
          signIn.elements.username.value = username;
          authStatus.textContent = 'Credentials saved. Sign in with your new password.';
        } else {
          authStatus.textContent = result.error.status === 429 ? 'Too many attempts. Wait a moment and try again.'
            : 'Could not sign in. Check your username and password.';
        }
        return;
      }
      if (!result.data.session) {
        authStatus.textContent = 'Sign-in could not finish. Ask the site owner to check the account setup.';
        return;
      }

      await showSession(result.data.session);
      const title = document.getElementById('editor-title');
      if (!document.getElementById('editor').hidden) {
        title.tabIndex = -1;
        title.focus();
      }
    } catch {
      authStatus.textContent = 'Could not reach sign-in. Try again.';
    } finally {
      controls.forEach(button => { button.disabled = false; });
      signOut.disabled = false;
    }
  }

  signIn.addEventListener('submit', submit);
  signUp.addEventListener('submit', submit);
  convert.addEventListener('submit', submit);

  signOut.addEventListener('click', async () => {
    signOut.disabled = true;
    try {
      const { error } = await client.auth.signOut({ scope: 'local' });
      if (error) throw error;
      await showSession(null);
      toggleForm(false);
      authStatus.textContent = 'Signed out.';
    } catch {
      status.textContent = 'We could not sign you out. Try again.';
    } finally {
      signOut.disabled = false;
    }
  });

  async function initialize() {
    try {
      const params = new URLSearchParams(location.search);
      const code = params.get('code');
      if (params.has('code') || params.has('error')) history.replaceState(null, '', location.pathname);
      if (params.has('error')) throw new Error('Account verification did not finish');
      const { data, error } = await withDeadline(code ? client.auth.exchangeCodeForSession(code) : client.auth.getSession());
      if (error) throw error;
      await showSession(data.session);
    } catch {
      status.textContent = 'Sign-in did not finish. Try again from this browser.';
      retry.hidden = false;
      setLoading(false);
    } finally {
      controls.forEach(button => { button.disabled = false; });
    }
  }

  void initialize();
})();
