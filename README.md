# KY Melox v0.3

A browser-based personal music player.

## Features
- Responsive dark-purple interface
- Local audio files saved persistently in IndexedDB on this browser/device
- Search and filter local library
- Favourites
- Create playlists and add local tracks
- Previous / next / play / pause / seek / volume
- 5-band Web Audio equalizer with presets
- Audius API online search, trending discovery and full-track streaming where tracks are available

## Deploy on GitHub Pages
Upload/replace these files in the repository root:
- `index.html`
- `style.css`
- `app.js`
- `manifest.webmanifest`

Commit to `main`. GitHub Pages will redeploy automatically.

## Important
- Local audio files are stored in this browser on this device; they are not uploaded to GitHub or a server.
- Clearing browser website data may erase the local library. Keep original audio files backed up.
- Audius provides full-track streams for tracks made available by creators. Its catalogue is primarily independent music and does not include the complete commercial Indian film-song catalogue.
- Do not put private API keys in front-end JavaScript.
- PWA manifest is included; service-worker/offline-shell support will be added in a later version.
