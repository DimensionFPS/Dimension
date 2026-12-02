const endpoints = {
  youtube: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    clientParam: 'client_id',
    scope: 'https://www.googleapis.com/auth/youtube.readonly'
  },
  tiktok: {
    authorize: 'https://www.tiktok.com/v2/auth/authorize/',
    token: 'https://open.tiktokapis.com/v2/oauth/token/',
    clientParam: 'client_key',
    scope: 'user.info.basic,user.info.profile'
  }
};

const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const digest = input => crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
const stateHash = async state => hex(new Uint8Array(await digest(state)));
const challenge = async verifier => btoa(String.fromCharCode(...new Uint8Array(await digest(verifier))))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

function credentials(env, platform) {
  return platform === 'youtube'
    ? { id: env.YOUTUBE_CLIENT_ID, secret: env.YOUTUBE_CLIENT_SECRET }
    : { id: env.TIKTOK_CLIENT_KEY, secret: env.TIKTOK_CLIENT_SECRET };
}

function rpc(env, name, body, userAuth) {
  const headers = { 'content-type': 'application/json' };
  if (userAuth) {
    headers.apikey = env.SUPABASE_PUBLISHABLE_KEY;
    headers.authorization = userAuth;
  } else {
    headers.apikey = env.SUPABASE_SERVER_KEY;
    if (!headers.apikey.startsWith('sb_secret_')) headers.authorization = 'Bearer ' + headers.apikey;
  }
  return fetch(new URL('/rest/v1/rpc/' + name, env.SUPABASE_URL), {
    method: 'POST', headers, body: JSON.stringify(body), redirect: 'manual'
  });
}

function cookie(name, value, age) {
  return name + '=' + value + '; Max-Age=' + age + '; Path=/; Secure; HttpOnly; SameSite=Lax';
}

function json(data, status = 200, extra = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...extra } });
}

async function providerProfile(platform, token) {
  const headers = { authorization: 'Bearer ' + token };
  if (platform === 'youtube') {
    const response = await fetch('https://www.googleapis.com/youtube/v3/channels?part=id&mine=true', {
      headers: { ...headers, Accept: 'application/json' },
      redirect: 'manual'
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.error) {
      const reason = data?.error?.errors?.[0]?.reason;
      const details = data?.error?.details;
      const disabled = reason === 'accessNotConfigured' ||
        (Array.isArray(details) && details.some(detail => detail?.reason === 'SERVICE_DISABLED'));
      let outcome = 'youtube-lookup-failed';
      if (disabled) outcome = 'youtube-api-disabled';
      else if (reason === 'youtubeSignupRequired' || reason === 'channelNotFound') outcome = 'youtube-no-channel';
      else if (reason === 'insufficientPermissions' || reason === 'authorizationRequired' || response.status === 401) {
        outcome = 'youtube-permission';
      }
      return { outcome, status: response.status };
    }
    if (!data || typeof data !== 'object') return { outcome: 'youtube-response-unreadable', status: response.status };
    const { items, nextPageToken, pageInfo } = data;
    if (nextPageToken || pageInfo?.totalResults > 1 || (Array.isArray(items) && items.length > 1)) {
      return { outcome: 'youtube-multiple-channels' };
    }
    if ((items == null && pageInfo?.totalResults === 0) || (Array.isArray(items) && items.length === 0)) {
      return { outcome: 'youtube-no-channel' };
    }
    if (!Array.isArray(items)) return { outcome: 'youtube-response-unexpected', status: response.status };
    const id = items[0]?.id;
    if (typeof id !== 'string' || !/^UC[A-Za-z0-9_-]{22}$/.test(id)) {
      return { outcome: 'youtube-channel-id-missing', status: response.status };
    }
    return { id, url: 'https://www.youtube.com/channel/' + id };
  }
  const response = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=open_id,username', { headers, redirect: 'manual' });
  if (!response.ok) throw new Error('profile');
  const { data, error } = await response.json();
  const user = data?.user;
  if (error?.code !== 'ok' || typeof user?.open_id !== 'string' || !user.open_id ||
      typeof user.username !== 'string' || !/^[A-Za-z0-9_.]{1,64}$/.test(user.username)) throw new Error('profile');
  return { id: user.open_id, url: 'https://www.tiktok.com/@' + user.username };
}

export async function onRequest({ request, env, params }) {
  const [platform, action, ...extra] = params.route || [];
  if (!Object.hasOwn(endpoints, platform) || !['start', 'callback'].includes(action) || extra.length) {
    return json({ error: 'Unknown connection route.' }, 404);
  }

  const provider = endpoints[platform];
  const key = credentials(env, platform);
  const configured = key.id && key.secret && env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY && env.SUPABASE_SERVER_KEY;
  const incoming = new URL(request.url);
  const redirect = new URL('/api/social/' + platform + '/callback', incoming.origin).href;
  const cookieName = '__Host-dimension-' + platform;
  const result = (outcome, status) => {
    const url = new URL('/members/', incoming.origin);
    url.searchParams.set('connection', outcome);
    url.searchParams.set('platform', platform);
    if (Number.isInteger(status) && status >= 100 && status <= 599) {
      url.searchParams.set('status', String(status));
    }
    return new Response(null, { status: 303, headers: {
      Location: url.href, 'Set-Cookie': cookie(cookieName, '', 0),
      'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer'
    } });
  };

  if (action === 'start') {
    if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ') || request.headers.get('origin') !== incoming.origin) {
      return json({ error: 'Sign in again to connect an account.' }, 401);
    }
    if (!configured) return json({ error: 'This platform is not configured on the preview yet.' }, 503);

    let step = 'state';
    const errors = {
      state: 'Could not create a secure connection request. Try refreshing the page.',
      supabase: 'Cloudflare could not reach Supabase. Check SUPABASE_URL in the Pages Production environment.',
      provider: 'Could not prepare the provider sign-in URL. Try refreshing the page.',
      cookie: 'Could not save the verification cookie. Try refreshing the page.'
    };

    try {
      const state = random();
      const verifier = random();
      const hashedState = await stateHash(state);
      step = 'supabase';
      const response = await rpc(env, 'dimension_begin_social', {
        target: platform, hashed_state: hashedState, code_verifier: verifier
      }, authorization);
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          return json({ error: 'Supabase rejected the session or invite. Sign out and sign in again.' }, 403);
        }
        if (response.status === 404) {
          return json({ error: 'Supabase could not find the verified socials setup. Check that the migration ran in this preview project.' }, 503);
        }
        console.warn('Social connection request rejected', platform, response.status);
        return json({ error: 'Supabase could not save the connection request (HTTP ' + response.status + ').' }, 502);
      }
      step = 'provider';
      const url = new URL(provider.authorize);
      url.search = new URLSearchParams({
        [provider.clientParam]: key.id, response_type: 'code', scope: provider.scope,
        redirect_uri: redirect, state
      }).toString();
      if (platform === 'youtube') {
        url.searchParams.set('code_challenge', await challenge(verifier));
        url.searchParams.set('code_challenge_method', 'S256');
        url.searchParams.set('prompt', 'select_account');
      }
      step = 'cookie';
      return json({ url: url.href }, 200, { 'Set-Cookie': cookie(cookieName, state, 600) });
    } catch (error) {
      console.warn('Social connection start failed', platform, step, error?.name || 'Error');
      return json({ error: errors[step] }, 502);
    }
  }

  const youtube = platform === 'youtube';
  const finish = youtube && request.method === 'POST';
  if (request.method !== 'GET' && !finish) return json({ error: youtube ? 'Use GET or POST.' : 'Use GET.' }, 405);
  if (!configured) return result('unavailable');
  if (finish && request.headers.get('origin') !== incoming.origin) {
    return json({ error: 'Open the connection from Vortex.' }, 403);
  }
  let callbackParams = incoming.searchParams;
  if (finish) {
    if (request.headers.get('content-type')?.split(';')[0] !== 'application/x-www-form-urlencoded') {
      return json({ error: 'Use a form submission.' }, 415);
    }
    callbackParams = new URLSearchParams(await request.text());
  }

  const state = callbackParams.get('state') || '';
  const stored = (request.headers.get('cookie') || '').split(';').map(value => value.trim())
    .find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  if (!/^[a-f0-9]{64}$/.test(state) || state !== stored) return result('expired');

  if (youtube && !finish) {
    // Loading the OAuth return URL must not consume the one-time request.
    return new Response(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Connecting YouTube | Vortex</title>
  <link rel="stylesheet" href="/members/members.css">
  <script src="/members/youtube-return.js" defer></script>
</head>
<body>
  <main>
    <h1>Connecting YouTube</h1>
    <form method="post" action="/api/social/youtube/callback"></form>
    <noscript><p>Enable JavaScript and <a href="/members/">return to Vortex</a> to connect your channel.</p></noscript>
  </main>
</body>
</html>`, { headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'origin',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"
    } });
  }

  let step = 'redeem';
  const failed = (status, outcome = step + '-failed') => {
    console.warn('Social connection callback failed', platform, step, status);
    const showStatus = (platform === 'tiktok' && step === 'token') || (platform === 'youtube' && step === 'profile');
    return result(outcome, showStatus ? status : undefined);
  };

  try {
    const requestResult = await rpc(env, 'dimension_redeem_social', { target: platform, hashed_state: await stateHash(state) });
    if (!requestResult.ok) return failed(requestResult.status);
    const pending = await requestResult.json();
    if (!pending?.owner || !pending.verifier) return result('expired');
    const code = callbackParams.get('code');
    if (!code || callbackParams.has('error')) return result('cancelled');

    step = 'token';
    const form = new URLSearchParams({
      [provider.clientParam]: key.id, client_secret: key.secret, code,
      grant_type: 'authorization_code', redirect_uri: redirect
    });
    if (platform === 'youtube') form.set('code_verifier', pending.verifier);
    const tokenResponse = await fetch(provider.token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: form.toString(),
      redirect: 'manual'
    });
    const tokenData = await tokenResponse.json().catch(() => null);
    if (platform === 'tiktok') {
      if (tokenData?.error === 'invalid_client') return failed(tokenResponse.status, 'tiktok-invalid-client');
      if (tokenData?.error === 'invalid_grant') return failed(tokenResponse.status, 'tiktok-invalid-grant');
      if (tokenData?.error === 'invalid_scope') return failed(tokenResponse.status, 'tiktok-invalid-scope');
      if (tokenData?.error === 'invalid_request') {
        const redirectMismatch = tokenData.error_description === 'Redirect_uri is not matched with the uri when requesting code.';
        return failed(tokenResponse.status, redirectMismatch ? 'tiktok-redirect-mismatch' : 'tiktok-invalid-request');
      }
      if (tokenData?.error === 'unauthorized_client') return failed(tokenResponse.status, 'tiktok-unauthorized-client');
      if (tokenData?.error === 'server_error' || tokenData?.error === 'temporarily_unavailable') {
        return failed(tokenResponse.status, 'tiktok-token-unavailable');
      }
      if (tokenData === null) return failed(tokenResponse.status, 'tiktok-token-format');
    }
    const token = tokenData?.access_token;
    if (!tokenResponse.ok || typeof token !== 'string' || !token) return failed(tokenResponse.status);

    step = 'profile';
    const profile = await providerProfile(platform, token);
    if (profile.outcome) return failed(profile.status ?? 'channel-count', profile.outcome);
    step = 'save';
    const saved = await rpc(env, 'dimension_finish_social', {
      member_id: pending.owner, target: platform, external_id: profile.id, destination: profile.url
    });
    if (saved.status === 409) return result('already-connected');
    return saved.ok ? result('connected') : failed(saved.status);
  } catch (error) {
    return failed('exception', error.message === 'profile' ? 'no-profile' : undefined);
  }
}
