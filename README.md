<div align="center">

<img src="docs/logo.svg" width="80" alt="">

# Strudel Interface

**A modular DAW in your browser, powered by [Strudel](https://strudel.cc).**

Arrange clips, patch sounds and mix in dB. Every move becomes readable Strudel code.

[![Deploy](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml/badge.svg)](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml)
[![License: AGPL v3+](https://img.shields.io/badge/license-AGPL--3.0--or--later-f59e0b)](LICENSE)

**English** · [Deutsch](docs/README.de.md) · [Español](docs/README.es.md) · [Français](docs/README.fr.md)

### [▶ Open Strudel Interface](https://beatsex.github.io/strudel-interface/)

No install, no account.

[User guide](docs/guide.md) · [Shortcuts](docs/guide.md#keyboard-shortcuts) · [Agent access](docs/agent-cli.md) · [Development](docs/development.md)

</div>

![Strudel Interface playing Synthwave Drive: arrangement, module patch, mixer and live Strudel code](docs/screenshots/main.png)

## Quick start

1. [Open the app](https://beatsex.github.io/strudel-interface/) and press `Space` to play the demo.
2. Pick another of the 18 presets in the project menu.
3. Click a track to see its patch, or double-click a clip to edit its steps and notes.

## Features

| Area | What you get |
| --- | --- |
| **Arrange** | Clips on a bar timeline, loop range, and a live tab for launching scenes |
| **Patch** | 31 modules: synths, samples, pattern tools and effects, with an LFO for any knob |
| **Sequence** | Step sequencer and piano roll, from 1/64 to a whole bar, straight, dotted or triplet |
| **Mix** | Faders in dB, stereo peak meters in dBFS, sidechain, MIDI learn |
| **Sounds** | 1,350 sounds to browse, plus your own audio files and Strudel sample packs |
| **Visuals** | Hydra sketches that react to the music |
| **Import and export** | MIDI files in; WAV, share links and Strudel code out |
| **Languages** | English, German, Spanish and French, in the menu next to the themes |

**Patch modules into a sound**

![Bass patch: notes, square oscillator, filter and envelope connected to the track output](docs/screenshots/patch.png)

**Program drums**

![Step sequencer with a two-step drum pattern](docs/screenshots/clip-editor.png)

**Write melodies**

![Piano roll with a lead melody and velocity lane](docs/screenshots/piano-roll.png)

## Themes

Graphite (shown above) and four more, in the theme menu above the patcher.

| Studio Grey | Night Steel |
| --- | --- |
| ![Studio Grey theme](docs/screenshots/theme-studio-grey.png) | ![Night Steel theme](docs/screenshots/theme-night-steel.png) |
| **Vellum** | **Patch Panel** |
| ![Vellum light theme](docs/screenshots/theme-vellum.png) | ![Patch Panel theme](docs/screenshots/theme-patch-panel.png) |

## Run locally

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev
```

`npm test` runs the tests and `npm run build` makes a production build. Built with React, TypeScript, Vite, Tailwind CSS, Zustand, React Flow and Strudel. There is also a [desktop app](docs/development.md#desktop-app) and a [command line and MCP server](docs/agent-cli.md) for AI agents.

## License

[GNU AGPL-3.0-or-later](LICENSE), like [Strudel](https://codeberg.org/uzu/strudel), which Strudel Interface builds on. Thanks to the Strudel and TidalCycles communities for the engine and the sample packs.
