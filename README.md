# PatchCycle

A browser-based **DAW arrangement timeline, console mixer, and per-track modular node patcher** powered by [Strudel](https://strudel.cc).

## Features

- **Arrangement Timeline:** Multi-track clips across bars/cycles with draggable loop bracket, drag-to-move, drag-to-resize, and live 60fps playhead.
- **Clip Modes & Escape Hatches:** Each clip can run the track's node graph as-is (`Track Patch`), override the track's mini-notation (`Pattern Override`), or execute custom Strudel code directly (`Raw Strudel Code`) while inheriting the track's mixer/orbit.
- **Per-Track Node Patcher (`@xyflow/react`):** Patch `Sources → Stack → Pattern Transforms → Audio FX → Track Out` with smart auto-splicing, bypass switches, live animated signal wires, and `Raw Strudel Code` / `Raw Transform` nodes.
- **Glitch-Free Live Controls (`ref()`):** Mixer faders, pan, Mute/Solo, and continuous node FX parameters update live via Strudel's `ref()` accessor with zero code re-evaluation and zero clock drift.
- **Live Strudel Code Inspector:** View `Clean Strudel` (exportable literal values) or `Runtime (ref)` output, copy code, or launch directly in `strudel.cc`.
- **Presets & JSON Save/Load:** Ships with 3 playable multi-track presets (*Midnight Electro*, *Polyrhythm Techno*, *Ambient Chords*).

## Development

```bash
npm install
npm run dev      # Start Vite dev server
npm test         # Run Vitest compiler test suite
npm run build    # Type-check and build production bundle
```

## Research & Documentation

- Primary-source Strudel technical research: [`docs/research/strudel.md`](./docs/research/strudel.md)
- German research on syntax, the fixed superdough effect chain and orbits, with diagrams: [`docs/research/strudel-architektur-de.md`](./docs/research/strudel-architektur-de.md)

## License

Licensed under **GNU AGPL-3.0-or-later** (see [`LICENSE`](./LICENSE)), in compliance with [Strudel](https://codeberg.org/uzu/strudel) (`AGPL-3.0-or-later`).