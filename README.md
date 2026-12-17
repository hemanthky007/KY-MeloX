# KY Melox — personal music player starter

This is the first browser-based prototype of KY Melox.

## What works in this starter
- Responsive dark music-player interface
- Add and play audio files selected from your device
- Previous, next, play/pause, seek and volume controls
- Local-library search
- Language filter placeholders (you can organize your own files by language in a later version)
- 5-band Web Audio equalizer for audio played in the page

## Run locally
1. Unzip the project.
2. Open `index.html` in a modern browser.
3. Choose **Add music files** and select audio files you own or are authorized to use.

For best results, serve the folder from a local development server rather than opening the file directly. In the folder, run:
```bash
python3 -m http.server 8000
```
Then open `http://localhost:8000`.

## Publish with GitHub Pages
1. Create a GitHub repository named `ky-melox`.
2. Upload `index.html`, `style.css`, `app.js`, and this README to the repository root.
3. In the repository, open **Settings → Pages**.
4. Under Build and deployment, choose **Deploy from a branch**.
5. Select `main` and `/ (root)`, then Save.
6. GitHub will provide the website URL after deployment.

## Important limitations
- This starter does not include a commercial music catalogue or scrape other services.
- It plays files you select locally. A browser cannot silently scan all music on your device.
- The equalizer works only for audio routed through this page and depends on browser support.
- This is a prototype, not yet a complete streaming service or AI karaoke system.
- For online catalogues, use sources whose API and playback terms explicitly permit the intended integration.
- Browser storage and offline caching need a separate implementation; object URLs created for selected files are temporary and are not persistent downloads.
