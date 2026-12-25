---
name: verify
description: Build, launch and drive Strudel Interface in a browser to check a change by what the running app does.
---

# Verify a change in the running app

1. `npm ci`, then `npx vite --port 5199 --strictPort` in the background. Stop it when done.
2. Drive `http://127.0.0.1:5199/` with Playwright's Chromium, launched with `--autoplay-policy=no-user-gesture-required`.
3. To compare with `main`: `git worktree add /tmp/main main`, link `node_modules` into it, and serve it on another port.

## Flows worth driving

- **Generated code**: the Code panel's text shows what every edit compiles to.
- **Sound**: press `#export-wav-btn`, then measure the peak and RMS of the downloaded WAV. Set `#bpm-input` to 240 and `#loop-end-input` to 1 first, so that an export takes about 2 seconds.
- **Files**: `#import-json-btn` opens project, MIDI and other song files through a file chooser.
- **Commands**: Ctrl+K, type the name, Enter ("New empty project" gives a clean start).

## Gotchas

- `gm_` sounds are fetched from `felixroos.github.io`. If that host is blocked, those tracks are silent and the page throws "Failed to fetch"; that is not the change.
- `npm run agent -- render` needs `libpipewire-0.3.so.0`.
- Autosave is delayed: wait about 1.5 s before a reload.
- Dropdown menus and the toolbar repeat labels, so scope locators to a track row, a module or a region.
