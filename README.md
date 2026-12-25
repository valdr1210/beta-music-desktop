<p align="center">
  <img src="assets/banner.svg" alt="βeta Music Desktop" width="100%" />
</p>

A lightweight YouTube Music desktop client built with Rust and Tauri v2. It uses the system webview instead of bundling Chromium, so the binary stays small and startup stays fast.

## What's inside

- **New Design (enabled by default)** — combined under Appearance with the AMOLED preset and `#EADDFF` lavender accent:
  - **Your Mix** — WebGL liquid-wave card on the Home page that picks fresh, non-video tracks from your discovery shelves (mixes, forgotten favorites, albums) with repeat protection stored in `localStorage`. Click toggles play/pause.
  - **Calm Home** — keeps four main shelves visible (`Listen again`, `Quick picks`, `Albums for you`, `Mixed for you`) and tucks the rest behind a button at the bottom.
  - **Minimal cards** — `12px` rounded artwork, quieter headers, Play overlay appears on hover.
  - **Presets & custom CSS** — AMOLED, MD3, Gruvbox, Compact, plus your own stylesheet.
- **Hide videos** — strips 16:9 music videos and video-only shelves so only audio tracks, albums, and playlists remain.
- **Playback tweaks** — AdBlocker, SponsorBlock, synced lyrics, unobtrusive player (keeps queue collapsed when starting tracks), auto-skip disliked tracks, mouse-wheel volume over the player bar.
- **System integration** — custom frameless window, tray icon and menu, global media shortcuts, optional autostart (Windows Registry / Linux XDG `.desktop`), resume last track paused.
- **8 languages** — English (US), Russian, Chinese, German, French, Spanish, Portuguese (Brazil), Japanese.

## Build locally (Windows / Linux)

Requires Rust (`stable`) and Tauri v2 prerequisites for your OS.

```bash
cd src-tauri
cargo build --release
```

Linux builds (`.deb`, `.rpm`, `.AppImage`) also run automatically in GitHub Actions via [`.github/workflows/build-linux.yml`](.github/workflows/build-linux.yml) on manual dispatch or `v*` tags.

## Project layout

- `src-tauri/` — Rust backend, config persistence, tray window, autostart, global shortcuts
- `frontend/core.js`, `ui.js`, `ui.css`, `page.css`, `i18n.js` — shell UI, theming, localization
- `frontend/plugins/` — modular features (`new-design.js`, `your-mix.js`, `clean-home.js`, `hide-videos.js`, `custom-css.js`, `sponsorblock.js`, `synced-lyrics.js`, `player-enhancements.js`, etc.)

## Disclaimer

This is an unofficial, independent client and is not affiliated with, endorsed by, or connected to Google or YouTube.

---

<div align="center">
  <img src="https://raw.githubusercontent.com/valdr1210/beta-bd/main/.github/assets/gemini-banner.png" alt="Gemini" width="480">
</div>
