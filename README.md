# Dimension

Personal site for Dimension: TikTok (@dimensionisinsane), YouTube (@DimensionFPS) and Discord (@dimensiongfx).

## Files
- `index.html` the page
- `style.css` all styling
- `script.js` animations and interactions
- `anilist.js` loads the anime list live from AniList (username is set at the top of the file)

## Run locally
Open `index.html` in a browser.

## Host on GitHub Pages
1. Upload these files to the root of a repository.
2. Go to Settings > Pages, choose the `main` branch and `/ (root)`, then save.
3. Your site will be live at `https://<your-username>.github.io/<repo-name>/`.

## AniList
The anime section fetches the list from AniList's public API each time the page loads, so it stays up to date automatically. The AniList profile and list must be public. To use a different account, change `ANILIST_USER` at the top of `anilist.js`.
