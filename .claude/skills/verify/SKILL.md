---
name: verify
description: Run Strudel Interface and drive it in a browser to check a change at runtime.
---

```bash
npm ci && npm run build
npx vite preview --port 4173 --strictPort &   # http://127.0.0.1:4173
```

Drive it with Playwright from `node_modules/@playwright/test`.

- Stub every non-127.0.0.1 request (see `e2e/stubNetwork.ts`): there are no sample packs or soundfonts offline, so `gm_*` sounds are silent and log "Failed to fetch".
- `#export-wav-btn` downloads what is heard: compare peak and RMS. Solo one track first; then two exports are byte-identical.
- Errors from commands in the palette (Ctrl+K) use `alert()`: listen for `dialog`.
- Some button names exist twice (timeline and mixer, timeline and patcher zoom): scope by region.
- In the patcher, click `.react-flow__controls-fitview` before clicking a module's buttons.
- To compare with main, serve a `git worktree` of it on another port and copy `localStorage` over.
