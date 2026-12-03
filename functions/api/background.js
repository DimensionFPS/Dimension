const assetPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(png|gif|mp4)$/;
const profilePattern = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const types = {
  'image/png': { extension: 'png', limit: 12000000 },
  'image/gif': { extension: 'gif', limit: 12000000 },
  'video/mp4': { extension: 'mp4', limit: 50000000 }
};
const contentTypes = Object.fromEntries(Object.entries(types).map(([mime, { extension }]) => [extension, mime]));
const privateHeaders = { 'Cache-Control': 'private, no-store' };

function fail(message, status) {
  return Response.json({ error: message }, { status, headers: privateHeaders });
}

async function supabase(env, path, authorization) {
  const headers = { apikey: env.SUPABASE_PUBLISHABLE_KEY };
  if (authorization) headers.Authorization = authorization;
  const response = await fetch(new URL(path, env.SUPABASE_URL), {
    headers, redirect: 'manual', signal: AbortSignal.timeout(8000)
  });
  return response.ok ? response.json() : undefined;
}

async function fileHeader(request) {
  const reader = request.clone().body.getReader();
  const bytes = new Uint8Array(12);
  let size = 0;
  try {
    while (size < bytes.length) {
      const { value, done } = await reader.read();
      if (done) return null;
      const part = value.subarray(0, bytes.length - size);
      bytes.set(part, size);
      size += part.length;
    }
    return bytes;
  } finally {
    // The other branch is the upload stream. It must remain readable.
    void reader.cancel().catch(() => {});
  }
}

function validHeader(header, extension) {
  if (!header) return false;
  if (extension === 'png') return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, i) => header[i] === byte);
  if (extension === 'gif') {
    const signature = String.fromCharCode(...header.subarray(0, 6));
    return (signature === 'GIF87a' || signature === 'GIF89a')
      && (header[6] !== 0 || header[7] !== 0)
      && (header[8] !== 0 || header[9] !== 0);
  }
  return String.fromCharCode(...header.subarray(4, 8)) === 'ftyp'
    && !['avif', 'avis', 'heic', 'heix', 'mif1', 'msf1'].includes(String.fromCharCode(...header.subarray(8, 12)));
}

async function hasSpace(env, owner, authorization, target) {
  const bucket = env.MEMBER_BACKGROUNDS;
  const { objects, truncated } = await bucket.list({ prefix: owner + '/', limit: 7 });
  if (objects.length < 6) return true;

  const profile = target || await supabase(env, '/rest/v1/rpc/dimension_my_profile', authorization);
  if (profile === undefined) return false;
  const saved = new Set([profile?.draftBackground || profile?.draft?.background, profile?.publicBackground]);
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const expired = objects.filter(object => !saved.has(object.key) && object.uploaded.getTime() < cutoff);
  if (expired.length) await bucket.delete(expired.map(object => object.key));
  return !truncated && objects.length - expired.length < 6;
}

async function upload(request, env, authorization, target) {
  const contentType = request.headers.get('Content-Type');
  const type = Object.hasOwn(types, contentType) && types[contentType];
  const size = Number(request.headers.get('Content-Length'));
  if (!type || !request.body) return fail('Choose a PNG, GIF, or MP4.', 415);
  if (!Number.isSafeInteger(size) || size < 12 || size > type.limit) {
    return fail('PNG and GIF backgrounds can be up to 12 MB and MP4 backgrounds up to 50 MB.', 413);
  }
  const [user, invited] = await Promise.all([
    supabase(env, '/auth/v1/user', authorization),
    supabase(env, '/rest/v1/rpc/dimension_is_invited', authorization)
  ]);
  if (!user?.id || invited !== true) return fail('Sign in with an invited account to upload a background.', 403);
  const header = await fileHeader(request);
  if (!validHeader(header, type.extension)) return fail('This file does not match the selected background format.', 415);
  const owner = target?.memberId || user.id;
  if (!await hasSpace(env, owner, authorization, target)) {
    return fail('Too many recent background uploads. Try again later.', 429);
  }
  const asset = owner + '/' + crypto.randomUUID() + '.' + type.extension;
  const stream = new FixedLengthStream(size);
  await Promise.all([
    request.body.pipeTo(stream.writable),
    env.MEMBER_BACKGROUNDS.put(asset, stream.readable, { httpMetadata: { contentType } })
  ]);
  return Response.json({ asset }, { headers: privateHeaders });
}

function getRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  if (!match || !(match[1] || match[2])) return null;
  const offset = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return offset <= end ? { offset, length: end - offset + 1 } : null;
}

async function serve(request, bucket, asset) {
  const headers = new Headers({
    ...privateHeaders,
    'Content-Type': contentTypes[asset.split('.').at(-1)],
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes'
  });
  const requestedRange = request.method === 'GET' && request.headers.get('Range');
  let range;
  if (requestedRange) {
    const head = await bucket.head(asset);
    if (!head) return fail('Background not found.', 404);
    range = getRange(requestedRange, head.size);
    if (!range) {
      headers.set('Content-Range', 'bytes */' + head.size);
      return new Response(null, { status: 416, headers });
    }
  }
  const object = request.method === 'HEAD' ? await bucket.head(asset)
    : await bucket.get(asset, range ? { range } : undefined);
  if (!object) return fail('Background not found.', 404);
  headers.set('Content-Length', String(range?.length ?? object.size));
  if (range) headers.set('Content-Range', 'bytes ' + range.offset + '-' + (range.offset + range.length - 1) + '/' + object.size);
  return new Response(request.method === 'HEAD' ? null : object.body, { status: range ? 206 : 200, headers });
}

export async function onRequest({ request, env }) {
  if (!env.MEMBER_BACKGROUNDS || !env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) {
    return fail('Background storage is temporarily unavailable.', 503);
  }
  const authorization = request.headers.get('Authorization');
  const { searchParams } = new URL(request.url);
  const asset = searchParams.get('asset') || '';
  const username = searchParams.get('profile') || '';
  const admin = searchParams.get('owner') === '1';
  const { method } = request;

  try {
    let target;
    if (admin) {
      if (!authorization || !profilePattern.test(username)) return fail('Profile not found.', 404);
      const params = new URLSearchParams({
        profile_username: username,
        published_copy: String((method === 'GET' || method === 'HEAD') && searchParams.get('published') === '1')
      });
      target = await supabase(env, '/rest/v1/rpc/dimension_owner_profile?' + params, authorization);
      if (!target?.memberId) return fail('Profile not found.', 404);
    }
    if (method === 'PUT') {
      if (!authorization) return fail('Sign in to upload a background.', 401);
      return await upload(request, env, authorization, target);
    }
    if (!assetPattern.test(asset)) return fail('Background not found.', 404);

    if (method === 'DELETE') {
      if (!authorization) return fail('Sign in to remove a background.', 401);
      if (target) {
        if (!asset.startsWith(target.memberId + '/')) return fail('Background not found.', 404);
        if ([target.draftBackground, target.publicBackground].includes(asset)) {
          return fail('This background is still in use.', 409);
        }
        await env.MEMBER_BACKGROUNDS.delete(asset);
        return new Response(null, { status: 204, headers: privateHeaders });
      }
      const [user, profile] = await Promise.all([
        supabase(env, '/auth/v1/user', authorization),
        supabase(env, '/rest/v1/rpc/dimension_my_profile', authorization)
      ]);
      if (!user?.id || !asset.startsWith(user.id + '/')) return fail('Background not found.', 404);
      if (profile?.draft?.background === asset || profile?.publicBackground === asset) {
        return fail('This background is still in use.', 409);
      }
      // An indeterminate profile lookup cannot safely authorize deletion.
      if (profile === undefined) return fail('Could not check whether this background is in use.', 503);
      await env.MEMBER_BACKGROUNDS.delete(asset);
      return new Response(null, { status: 204, headers: privateHeaders });
    }

    if (method !== 'GET' && method !== 'HEAD') return fail('Method not allowed.', 405);
    if (target) {
      return target.background === asset ? await serve(request, env.MEMBER_BACKGROUNDS, asset) : fail('Background not found.', 404);
    }
    const profile = authorization
      ? await supabase(env, '/rest/v1/rpc/dimension_my_profile', authorization)
      : profilePattern.test(username)
        && await supabase(env, '/rest/v1/rpc/dimension_public_profile?profile_username=' + username);
    const allowed = authorization ? profile?.draft?.background === asset : profile?.background === asset;
    return allowed ? await serve(request, env.MEMBER_BACKGROUNDS, asset) : fail('Background not found.', 404);
  } catch {
    return fail('Could not access background storage. Try again.', 503);
  }
}
