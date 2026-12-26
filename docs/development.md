# Development

## How it works

The project is a plain JSON document (tracks, clips, module graphs). A compiler turns it into one Strudel program, which Strudel's scheduler and the superdough audio engine play. Mixer and knob changes go through Strudel's `ref()`, so they update live without re-evaluating the code. Clip grids compile one way into Strudel; see [ADR 0001](adr/0001-one-way-grid-to-strudel-compilation.md).

```
src/
  compiler/   project → Strudel code
  engine/     playback, telemetry, MIDI, WAV render, sample catalogue
  store/      project state (Zustand), undo/redo, presets, saved projects
  components/ arrangement, patcher, clip editor, mixer, code panel
```

Domain terms are in [GLOSSARY.md](../GLOSSARY.md). Rules for changes: [product](principles/product.md), [design](principles/design.md) and [security](principles/security.md). Background research: [Strudel technical notes](research/strudel.md) and [Strudel architecture, in German](research/strudel-architektur-de.md).

## Desktop app

`src-tauri/` wraps the app in [Tauri](https://tauri.app). `npm run tauri:dev` runs it, `npm run tauri:build` bundles it. In the desktop app, saving a project file, the Strudel code or a WAV render opens the operating system's Save dialog, and importing a project or local audio samples opens its Open dialog; in a browser they use downloads and file pickers as before. System webviews built on WebKit (macOS, Linux) have no Web MIDI, so the desktop app ships a bridge: `src/platform/webMidiBridge.ts` provides `navigator.requestMIDIAccess` on top of the `midir` crate in `src-tauri/src/midi.rs`. MIDI learn and Strudel's `.midi()` outputs use it unchanged; on Windows the webview's own Web MIDI is used. Linux builds need ALSA headers (`libasound2-dev`).

The desktop app keeps every sound it downloads (`src/platform/soundCache.ts`), so whatever has been played once also plays without internet.

Windows installers (`.exe` and `.msi`) are built by the *Desktop installer* workflow: run it from the Actions tab, or open a pull request that touches `src-tauri/`, and download the `strudel-interface-windows` artifact from the run. They are unsigned, so Windows SmartScreen warns on first start.

Built with React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, React Flow and Strudel.

## Tests

`npm test` runs the logic tests. `npm run test:e2e` builds the app and walks through the main path in a real browser: play, stop, edit a Clip, reload. It needs no network; install its browser once with `npx playwright install chromium`. Both run on every pull request.

## Translations

Interface texts are written in English in the code and wrapped in `tr('…')` from `src/i18n.ts`. The dictionaries in `src/locales/` use those English texts as keys; a missing entry shows the English text. To add a language, add a dictionary and one line each in `LANGUAGES` and `LOADERS`.
