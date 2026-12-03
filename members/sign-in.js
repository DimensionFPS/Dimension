(() => {
  const signIn = document.getElementById('sign-in-form');
  const signUp = document.getElementById('invite-form');
  const signOut = document.getElementById('sign-out');
  const status = document.getElementById('status');
  const authStatus = document.getElementById('auth-status');
  const welcome = document.getElementById('member-welcome');
  const ownerDashboard = document.getElementById('owner-dashboard-link');
  const config = window.dimensionMembersConfig;

  if (!config || !window.supabase) {
    status.textContent = 'Member sign-in is not configured for this preview.';
    return;
  }

  const client = window.supabase.createClient(config.url, config.publishableKey, {
    auth: { detectSessionInUrl: false }
  });
  const controls = [...welcome.querySelectorAll('button')];
  const usernamePattern = /^[a-z0-9][a-z0-9_-]{2,23}$/;

  function toggleForm(register) {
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

  async function showSession(session) {
    window.dimensionEditor.close();
    ownerDashboard.hidden = true;
    welcome.hidden = Boolean(session);
    signOut.hidden = !session;
    status.textContent = '';
    if (!session) return;

    signIn.reset();
    signUp.reset();
    signOut.disabled = true;
    try {
      const [{ data: invited, error }, owner] = await Promise.all([
        client.rpc('dimension_is_invited'),
        client.rpc('dimension_is_owner').then(result => result.data === true, () => false)
      ]);
      if (error) throw error;
      if (!invited) {
        status.textContent = 'This account does not have an active membership.';
        return;
      }
      const hasDiscord = session.user?.identities?.some(identity => identity.provider === 'discord');
      await window.dimensionEditor.open(client, hasDiscord);
      ownerDashboard.hidden = !owner;
    } catch {
      status.textContent = 'We could not check your membership. Try signing in again.';
    } finally {
      signOut.disabled = false;
    }
  }

  function signupError(error) {
    if (error.code === 'user_already_exists' || error.code === 'email_exists') {
      return 'That username is already taken.';
    }
    if (error.code === 'weak_password') return 'Choose a stronger password and try again.';
    if (error.status === 403) return 'This invite key is invalid, expired, or already used.';
    if (error.status === 429) return 'Too many attempts. Wait a moment and try again.';
    return 'Could not create your account. Try again or ask the invite sender for help.';
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const register = form === signUp;
    const username = form.elements.username.value.trim().toLowerCase();
    const password = form.elements.password.value;
    if (!usernamePattern.test(username)) {
      authStatus.textContent = register
        ? 'Enter a username in the format shown above.'
        : 'Enter a valid username and password.';
      form.elements.username.focus();
      return;
    }
    if (register && new TextEncoder().encode(password).length > 72) {
      authStatus.textContent = 'This password is too long. Choose a shorter password.';
      form.elements.password.focus();
      return;
    }

    controls.forEach(button => { button.disabled = true; });
    authStatus.textContent = '';
    try {
      const credentials = { email: username + '@vortex.invalid', password };
      const result = register
        ? await client.auth.signUp({
          ...credentials,
          options: { data: { vortex_invite_key: document.getElementById('invite-key').value.trim() } }
        })
        : await client.auth.signInWithPassword(credentials);
      if (result.error) {
        authStatus.textContent = register ? signupError(result.error)
          : result.error.status === 429 ? 'Too many attempts. Wait a moment and try again.'
            : 'Could not sign in. Check your username and password.';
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
    }
  }

  signIn.addEventListener('submit', submit);
  signUp.addEventListener('submit', submit);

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
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      await showSession(data.session);
    } catch {
      status.textContent = 'Sign-in did not finish. Try again from this browser.';
    } finally {
      controls.forEach(button => { button.disabled = false; });
    }
  }

  void initialize();
})();
