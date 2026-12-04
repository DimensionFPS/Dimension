const memberPattern = /^[a-z0-9][a-z0-9_-]{2,23}$/;
const accountPattern = /^[a-z0-9_-]{2,40}$/i;
const query = `query ($username: String!, $chunk: Int!) {
  MediaListCollection(userName: $username, type: ANIME, forceSingleCompletedList: true, chunk: $chunk, perChunk: 500) {
    hasNextChunk
    lists {
      name isCustomList
      entries {
        private status score(format: POINT_10_DECIMAL) progress updatedAt notes
        media { id episodes title { english romaji native } coverImage { large } }
      }
    }
  }
}`;

function failure(status, error) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const member = url.searchParams.get('profile') || '';
  const chunk = url.searchParams.get('chunk') || '';
  if (!memberPattern.test(member) || !/^[1-6]$/.test(chunk)) return failure(400, 'Invalid list request.');
  if (!env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return failure(503, 'Anime lists are temporarily unavailable.');

  try {
    const profileUrl = new URL('/rest/v1/rpc/dimension_public_profile', env.SUPABASE_URL);
    profileUrl.searchParams.set('profile_username', member);
    const profileResponse = await fetch(profileUrl, {
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY },
      signal: AbortSignal.timeout(5000)
    });
    if (!profileResponse.ok) return failure(503, 'Could not check the published profile.');
    const profile = await profileResponse.json();
    const username = profile?.anilist?.username;
    if (profile?.anilist?.enabled !== true || typeof username !== 'string' || !accountPattern.test(username)) {
      return failure(404, 'This profile does not have a public anime list.');
    }

    // Key the short-lived cache by the published account and check opt-in before reading it.
    url.search = new URLSearchParams({ profile: member, account: username.toLowerCase(), chunk, format: 'groups' }).toString();
    const cache = caches.default;
    const cached = await cache.match(url.href);
    if (cached) return cached;

    const upstream = await fetch('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ query, variables: { username, chunk: Number(chunk) } }),
      signal: AbortSignal.timeout(7000)
    });
    if (upstream.status === 429) return failure(429, 'AniList is busy. Try again in a moment.');
    if (upstream.status === 404) return failure(404, 'This AniList profile is unavailable or private.');
    if (!upstream.ok) return failure(502, 'AniList could not be reached. Try again.');

    const result = await upstream.json();
    const collection = result.data?.MediaListCollection;
    if (!collection || result.errors?.length) return failure(404, 'This AniList profile is unavailable or private.');
    const data = {
      MediaListCollection: {
        hasNextChunk: collection.hasNextChunk === true,
        lists: (collection.lists || []).map(list => ({
          name: list.name,
          isCustomList: list.isCustomList,
          entries: (list.entries || []).filter(entry => entry?.private !== true)
        }))
      }
    };
    const response = Response.json({ data }, { headers: { 'Cache-Control': 'public, max-age=120' } });
    waitUntil(cache.put(url.href, response.clone()).catch(() => {}));
    return response;
  } catch {
    return failure(502, 'AniList could not be reached. Try again.');
  }
}
