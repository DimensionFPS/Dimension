import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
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

const stage = await mkdtemp(join(root, '.preview-'));
try {
  const publicExtensions = /\.(?:html|css|js|json|png|jpe?g|gif|webp|avif|ico|svg|mp3|ogg|webm|mp4|woff2?|txt|xml)$/i;
  const publicRoot = new Set(['_headers', '_redirects', 'index.html', 'style.css', 'script.js', 'discord.js', 'anilist.js', 'music.mp3', 'favicon.ico', 'robots.txt', 'sitemap.xml']);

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

  await readFile(join(stage, 'index.html'));

  const members = join(stage, 'members');
  const socialEditor = await readFile(join(members, 'social-editor.js'));
  const socialEditorHash = createHash('sha256').update(socialEditor).digest('hex').slice(0, 12);
  const versionedSocialEditor = 'social-editor.' + socialEditorHash + '.js';
  await writeFile(join(members, versionedSocialEditor), socialEditor);
  const membersPage = join(members, 'index.html');
  const membersHtml = await readFile(membersPage, 'utf8');
  await writeFile(membersPage, membersHtml.replace(
    'src="/members/social-editor.js"',
    'src="/members/' + versionedSocialEditor + '"'
  ));

  const config = url ? { url, publishableKey } : null;
  await writeFile(join(stage, 'members', 'config.js'), 'window.dimensionMembersConfig = ' + JSON.stringify(config) + ';\n');

  await rm(output, { recursive: true, force: true });
  await rename(stage, output);
} finally {
  await rm(stage, { recursive: true, force: true });
}
