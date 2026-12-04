import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const url = process.env.SUPABASE_URL?.trim();
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();

if (Boolean(url) !== Boolean(publishableKey)) {
  throw new Error('Set both SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY, or leave both unset.');
}
if (url && !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url)) {
  throw new Error('SUPABASE_URL must be the hosted Supabase project origin.');
}
if (publishableKey && !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
  throw new Error('Use a Supabase publishable key for the browser.');
}

async function inlineStylesheet(html, href, file) {
  const css = await readFile(file, 'utf8');
  return html.replace('<link rel="stylesheet" href="' + href + '">', () =>
    '<style>\n' + css.trimEnd() + '\n</style>');
}

const stage = await mkdtemp(join(root, '.preview-'));
try {
  const publicExtensions = /\.(?:html|css|js|json|png|jpe?g|gif|webp|avif|ico|svg|mp3|ogg|webm|mp4|woff2?|txt|xml)$/i;
  const publicRoot = new Set(['_headers', '_redirects', 'index.html', 'style.css', 'script.js', 'anilist.js', 'music.mp3', 'favicon.ico', 'robots.txt', 'sitemap.xml']);

  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isFile() && publicRoot.has(entry.name)) {
      await cp(join(root, entry.name), join(stage, entry.name));
    }
  }

  for (const folder of ['images', 'members', 'legal']) {
    await cp(join(root, folder), join(stage, folder), {
      recursive: true,
      filter: async (source) => {
        const name = source.split(/[\\/]/).at(-1);
        return !name.startsWith('.') && (!name.includes('.') || publicExtensions.test(name));
      }
    });
  }

  const homePath = join(stage, 'index.html');
  let home = await inlineStylesheet(await readFile(homePath, 'utf8'), 'style.css', join(stage, 'style.css'));
  // Pages can serve the homepage for nested URLs. Resolve its assets from the site root.
  for (const asset of ['images/avatar.gif', 'music.mp3', 'script.js', 'anilist.js']) {
    home = home.replace('src="' + asset + '"', 'src="/' + asset + '"');
  }


  const members = join(stage, 'members');
  const config = url ? { url, publishableKey } : null;
  const configScript = 'window.dimensionMembersConfig = ' + JSON.stringify(config) + ';';
  const versionedAssets = new Map();
  const pageAssets = {
    'index.html': ['members.css', 'editor.css', 'welcome.css', 'discord-presence.js', 'profile-background.js', 'profile-cursor.js', 'profile-layout.js', 'anilist.js', 'profile-view.js', 'profile-effects.js', 'badges.js', 'social-icons.js', 'social-editor.js', 'sections-editor.js', 'music-player.js', 'editor.js', 'sign-in.js'],
    'admin/index.html': ['members.css', 'admin.css', 'social-icons.js', 'profile-cursor.js', 'profile-layout.js', 'profile-background.js', 'anilist.js', 'profile-view.js', 'profile-effects.js', 'badges.js', 'sections-editor.js', 'music-upload.js', 'music-player.js', 'owner-profile-settings.js', 'owner-profile-media.js', 'admin.js'],
    'profile.html': ['members.css', 'social-icons.js', 'discord-presence.js', 'profile-background.js', 'profile-cursor.js', 'profile-layout.js', 'anilist.js', 'profile-view.js', 'profile-effects.js', 'badges.js', 'profile-navigation.js', 'music-player.js', 'public-profile.js']
  };
  for (const [page, assets] of Object.entries(pageAssets)) {
    const path = join(members, page);
    let html = await readFile(path, 'utf8');
    if (page === 'profile.html') {
      const preconnect = url ? '<link rel="preconnect" href="' + url + '" crossorigin>\n  ' : '';
      html = html.replace('<script defer src="/members/config.js"></script>', () =>
        preconnect + '<script>' + configScript + '</script>');
      const profileData = await readFile(join(members, 'public-profile-data.js'), 'utf8');
      html = html.replace('<script defer src="/members/public-profile-data.js"></script>', () =>
        '<script>\n' + profileData.trimEnd() + '\n</script>');
    }
    for (const asset of assets) {
      if (asset.endsWith('.css')) {
        html = await inlineStylesheet(html, '/members/' + asset, join(members, asset));
        continue;
      }

      if (!versionedAssets.has(asset)) {
        const contents = await readFile(join(members, asset));
        const hash = createHash('sha256').update(contents).digest('hex').slice(0, 12);
        const extension = extname(asset);
        const versioned = asset.slice(0, -extension.length) + '.' + hash + extension;
        await writeFile(join(members, versioned), contents);
        versionedAssets.set(asset, versioned);
      }
      html = html.replace('/members/' + asset + '"', '/members/' + versionedAssets.get(asset) + '"');
    }
    await writeFile(path, html);
  }

  await writeFile(join(stage, 'members', 'config.js'), configScript + '\n');

  await rm(output, { recursive: true, force: true });
  await rename(stage, output);
} finally {
  await rm(stage, { recursive: true, force: true });
}
