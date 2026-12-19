# PatchCycle

**Make music in your browser — no install, no account, no coding required.**

### [Launch PatchCycle →](https://beatsex.github.io/strudel-interface/)

PatchCycle is a visual **DAW timeline, console mixer, step sequencer, piano roll, and modular audio patcher** powered by [Strudel](https://strudel.cc).

## Quick Start (30 seconds)

1. Open **[PatchCycle](https://beatsex.github.io/strudel-interface/)** in Chrome, Edge, Firefox, or Safari.
2. Press **PLAY** (or hit `Space`) to hear the built-in *Midnight Electro* track.
3. Click any track to shape its sound in the **Patch** view, adjust levels in the **Console Mixer**, or double-click a clip to edit beats and melodies in the **Step Sequencer** / **Piano Roll**.
4. Want to use your own audio files? Click **Samples → Add Audio** in the top bar and drop in any `.wav` / `.mp3` / `.ogg` files (or paste a Strudel sample pack URL like `github:user/repo`).
5. Share a song with a single link, export offline WAV audio, or click **Strudel → strudel.cc** anytime to open standalone code directly on [strudel.cc](https://strudel.cc).

## Features

- **Arrangement Timeline & Live Performance Mode:** Multi-track clips across bars/cycles with draggable loop bracket, drag-to-move/resize, live 60fps playhead, and a scene launch grid with next-bar quantized launches.
- **Visual Clip Editor:** Drum **Step Sequencer** (step chance `?`, random choice `hh|oh`, repeats `!`, audition) and melodic **Piano Roll** (draw, move, stretch notes, chords, scale highlighting, multi-bar 1B/2B/4B loops).
- **Per-Track Modular Patcher (`@xyflow/react`):** Patch `Sources → Stack → Pattern Transforms → Audio FX → Track Out` with LFO modulation (`sine`, `saw`, `perlin`, `rand`), chords, `off`/`ply`/`iter`/`swingBy`, sampling (`chop`/`slice`/`cut`), sidechain `duckorbit`, reusable presets, and `Raw Strudel Code` escape hatches.
- **Glitch-Free Live Controls & MIDI Learn:** Mixer faders, pan, Mute/Solo, and module knobs update live via Strudel's `ref()` with MIDI learn and full undo/redo.
- **Custom Samples, Soundfonts & Outputs:** Load local audio files or remote sample packs, General MIDI soundfonts (`gm_*`), wavetables (`wt_*`), live visuals, offline WAV export, WebMIDI/OSC routing, Hydra visuals, browser save + shareable song links, and standalone `strudel.cc` export.

## Run Locally (Developers)

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev      # Start local dev server
npm test         # Run Vitest compiler test suite
npm run build    # Type-check and build production bundle
```

## Research & Documentation

- Primary-source Strudel technical research: [`docs/research/strudel.md`](./docs/research/strudel.md)
- German research on syntax, the fixed superdough effect chain and orbits, with diagrams: [`docs/research/strudel-architektur-de.md`](./docs/research/strudel-architektur-de.md)

## License

Licensed under **GNU AGPL-3.0-or-later** (see [`LICENSE`](./LICENSE)), in compliance with [Strudel](https://codeberg.org/uzu/strudel) (`AGPL-3.0-or-later`).