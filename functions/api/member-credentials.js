const usernameFormat = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const uuidFormat = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const loginDomain = '@vortex.invalid';
const maxRequestBytes = 2048;

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function readBody(request) {
  if (!request.body || !request.headers.get('Content-Type')?.startsWith('application/json')) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let content = '';
  let length = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxRequestBytes) {
        await reader.cancel();
        return null;
      }
      content += decoder.decode(value, { stream: true });
    }
    return JSON.parse(content + decoder.decode());
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function supabase(env, path, { method = 'GET', body, userToken } = {}) {
  const key = userToken ? env.SUPABASE_PUBLISHABLE_KEY : env.SUPABASE_SERVER_KEY;
  const headers = { apikey: key, 'Content-Type': 'application/json' };
  if (userToken || !key.startsWith('sb_secret_')) headers.authorization = userToken || 'Bearer ' + key;

  return fetch(new URL(path, env.SUPABASE_URL), {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error', signal: AbortSignal.timeout(12000)
  });
}

async function authResponse(response) {
  if (response.ok) return json({ ready: true });
  const result = await response.json().catch(() => ({}));
  const code = result.error_code || result.code;
  if (response.status === 429) return json({ error: 'Too many attempts. Wait a moment and try again.' }, 429);
  if (code === 'email_exists' || code === 'user_already_exists') {
    return json({ error: 'That username is already taken.' }, 409);
  }
  if (code === 'weak_password') return json({ error: 'Choose a stronger password.' }, 400);
  return json({ error: 'Could not save these credentials. Check your details and try again.' }, 502);
}

async function createAccount(env, username, password, inviteKey) {
  if (typeof inviteKey !== 'string' || !uuidFormat.test(inviteKey.trim())) {
    return json({ error: 'Enter a valid invite key.' }, 400);
  }
  const prepared = await supabase(env, '/rest/v1/rpc/dimension_prepare_password_signup', {
    method: 'POST', body: { username, invite_key: inviteKey.trim() }
  });
  if (!prepared.ok) return json({ error: 'Account registration is temporarily unavailable.' }, 503);
  const proof = await prepared.json();
  if (!proof) return json({ error: 'This invite key is invalid, expired, or already used.' }, 403);
  const response = await supabase(env, '/auth/v1/admin/users', {
    method: 'POST',
    body: {
      email: username + loginDomain, password, email_confirm: true,
      user_metadata: { vortex_invite_key: proof }
    }
  });
  return authResponse(response);
}

async function convertAccount(request, env, username, password) {
  const userToken = request.headers.get('Authorization');
  if (!userToken?.startsWith('Bearer ')) return json({ error: 'Verify your existing account again.' }, 401);
  const [verified, invited] = await Promise.all([
    supabase(env, '/auth/v1/user', { userToken }),
    supabase(env, '/rest/v1/rpc/dimension_is_invited', { userToken, method: 'POST', body: {} })
  ]);
  if (!verified.ok || !invited.ok || await invited.json() !== true) {
    return json({ error: 'An active Vortex membership is required.' }, 403);
  }

  const account = await verified.json();
  if (typeof account.id !== 'string' || !uuidFormat.test(account.id)
    || !account.identities?.some(identity => identity.provider === 'discord')) {
    return json({ error: 'This account has no existing Discord membership to switch.' }, 403);
  }
  if (account.email?.endsWith(loginDomain)) {
    return json({ error: 'This account already has a password. Use the sign-in form.' }, 409);
  }
  if (username === 'dimension') {
    const owner = await supabase(env, '/rest/v1/rpc/dimension_is_owner', { userToken, method: 'POST', body: {} });
    if (!owner.ok || await owner.json() !== true) return json({ error: 'Choose another username.' }, 409);
  }

  const response = await supabase(env, '/auth/v1/admin/users/' + account.id, {
    method: 'PUT', body: { email: username + loginDomain, password, email_confirm: true }
  });
  return authResponse(response);
}

export async function onRequestPost({ request, env }) {
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return json({ error: 'Open the Vortex members page to continue.' }, 403);
  }
  if (!env.SUPABASE_SERVER_KEY || !env.SUPABASE_PUBLISHABLE_KEY || !env.SUPABASE_URL) {
    return json({ error: 'Account setup is unavailable on this deployment.' }, 503);
  }

  const body = await readBody(request);
  const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = body?.password;
  if (!usernameFormat.test(username) || typeof password !== 'string' || [...password].length < 12
    || new TextEncoder().encode(password).length > 72) {
    return json({ error: 'Enter a valid username and a password of at least 12 characters.' }, 400);
  }

  try {
    if (body.action === 'signup') return await createAccount(env, username, password, body.inviteKey);
    if (body.action === 'convert') return await convertAccount(request, env, username, password);
    return json({ error: 'Choose a valid account action.' }, 400);
  } catch {
    return json({ error: 'Could not reach account setup. Try again.' }, 502);
  }
}
