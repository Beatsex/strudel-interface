<div align="center">

<img src="docs/logo.svg" width="88" alt="">

# Strudel Interface

**The modular DAW that writes [Strudel](https://strudel.cc) code.**

Arrange clips, patch sounds, mix in dB and perform live, all in your browser. Every move becomes readable code.

[![Deploy](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml/badge.svg)](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml)
[![License: AGPL v3+](https://img.shields.io/badge/license-AGPL--3.0--or--later-f59e0b)](LICENSE)
[![Strudel](https://img.shields.io/badge/engine-Strudel-22d3ee)](https://strudel.cc)

**English** · [Deutsch](docs/README.de.md) · [Español](docs/README.es.md) · [Français](docs/README.fr.md)

### [▶ Open Strudel Interface](https://beatsex.github.io/strudel-interface/)

No install, no account.

[User guide](docs/guide.md) · [Shortcuts](docs/guide.md#keyboard-shortcuts) · [Agent access](docs/agent-cli.md) · [Development](docs/development.md)

</div>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/screenshots/theme-vellum.png">
  <img src="docs/screenshots/main.png" alt="Strudel Interface playing Synthwave Drive: arrangement, module patch, mixer and Strudel code with the sounding notes lit up">
</picture>

## Why Strudel Interface

Strudel makes music from code. A DAW makes it from clips, knobs and faders. Strudel Interface gives you both at once: you work as in a DAW, and the project is always one Strudel program that you can read, learn from and take with you. This bass, for example:

![Bass patch: notes, square oscillator, filter and envelope connected to the track output](docs/screenshots/patch.png)

compiles to this:

```js
octave_bass: note("<[a1 a1 a2 a1]*4 [f1 f1 f2 f1]*4 [c2 c2 c3 c2]*4 [g1 g1 g2 b1]*4>")
  .s('square').adsr("0.005:0.12:0.4:0.05")
  .lpf(900).lpq(3).lpenv(1.5).ftype('24db')
  .gain(0.8).orbit(2)
```

Notes light up in the code as they sound. Copy the program, download it, or open the whole song on strudel.cc with one click.

## Quick start

1. [Open the app](https://beatsex.github.io/strudel-interface/) and press `Space` to play the demo.
2. Pick another of the 18 presets in the project menu.
3. Click a track to see its patch, or double-click a clip to edit its steps and notes.
4. Press `Ctrl/Cmd+K` to search every action.

## Features

| Area | What you get |
| --- | --- |
| **Arrange** | Clips on a bar timeline with a loop range, drawn with their notes and hits, and automation lanes for volume, pan, filters, reverb and delay |
| **Perform** | Launch clips and scenes on the next bar, and record the performance into the arrangement |
| **Patch** | 42 modules: synths, samples, pattern tools and effects, with an LFO for any knob |
| **Sequence** | Step sequencer and piano roll, from 1/64 to a whole bar, straight, dotted or triplet |
| **Vary and compare** | Try a busier, sparser or half-time version of a clip while it plays; keep two versions of the project as A and B |
| **Mix** | Faders in dB, stereo peak meters in dBFS, sidechain, MIDI learn, and a master strip with soft clipper, stereo width and limiter |
| **Sounds** | More than 1,300 sounds to browse, plus your own audio files and Strudel sample packs |
| **Visuals** | [Hydra](https://hydra.ojack.xyz) sketches that react to the music |
| **Import and export** | MIDI files and Ableton Live Sets or whole project folders (notes and mixer; a folder also brings Simpler and Drum Rack samples and audio clips; missing sound files are listed) in; WAV, share links, project files and Strudel code out |
| **Languages** | English, German, Spanish and French |

### Perform it, then keep it

Launch clips from the Live tab and press *Record*. What you play lands in the arrangement as clips, in the bars where you heard it or behind what is already there, as a single undo step.

![Live tab recording: three clips playing and a fourth waiting for the next bar, with the arrangement above](docs/screenshots/live.png)

### Program drums, try variations

Give every step its own probability and repeats, and every lane its own volume. A variation plays right away; *Keep* writes it into the clip, *Cancel* brings yours back.

![Step sequencer trying out a busier variation of a two-step drum pattern](docs/screenshots/clip-editor.png)

### Write melodies and chords

Draw notes, stamp chords, or type a progression like `ii7 V7 I`. Scale highlighting and the notes of your other tracks help you stay in key.

![Piano roll with a lead melody and velocity lane](docs/screenshots/piano-roll.png)

<details>
<summary><b>Seven themes</b></summary>

Graphite and six more, in the *View* menu above the patcher.

| Studio Grey | Night Steel |
| --- | --- |
| ![Studio Grey](docs/screenshots/theme-studio-grey.png) | ![Night Steel](docs/screenshots/theme-night-steel.png) |
| **Vellum** | **Patch Panel** |
| ![Vellum](docs/screenshots/theme-vellum.png) | ![Patch Panel](docs/screenshots/theme-patch-panel.png) |
| **Frutiger Aero** | **Frutiger Aero Dark** |
| ![Frutiger Aero](docs/screenshots/theme-frutiger-aero.png) | ![Frutiger Aero Dark](docs/screenshots/theme-frutiger-aero-dark.png) |

</details>

## How it works

A project is a plain JSON document. A compiler turns it into one Strudel program, which the Strudel engine plays. Mixer and knob moves reach the engine directly, so nothing restarts while you turn them.

```mermaid
flowchart LR
  UI["Interface"] --> P["Project (JSON)"]
  AI["AI agents, scripts"] --> P
  P --> C["Compiler"] --> S["Strudel code"] --> E["Strudel engine"]
  UI -. "faders and knobs, live" .-> E
```

## Built for AI agents too

The same projects can be built from the command line or through an MCP server, without a browser. Because an agent cannot listen, `render` measures the result: loudness, clipping, silence and timing, plus a spectrogram.

```bash
npm run agent -- project new beat.json --name Night
npm run agent -- track add beat.json --name Beat --kind drums
npm run agent -- render beat.json --text
```

See [Agent access](docs/agent-cli.md) for every operation and the MCP setup.

## Run locally

You need [Node.js](https://nodejs.org) 22.

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm test` | Logic tests |
| `npm run test:e2e` | Browser tests; run `npx playwright install chromium` once before |
| `npm run build` | Production build |
| `npm run tauri:dev` | [Desktop app](docs/development.md#desktop-app), built with Tauri |

Built with React, TypeScript, Vite, Tailwind CSS, Zustand, React Flow and Strudel. [Development](docs/development.md) explains the code.

## Status and feedback

Strudel Interface is young (0.x) and changes often. It is tested automatically in Chromium; other browsers may behave differently. Projects are saved in your browser, so export the ones that matter to a file.

Found a bug or missing something? [Open an issue](https://github.com/Beatsex/strudel-interface/issues).

## License and thanks

[GNU AGPL-3.0-or-later](LICENSE), like [Strudel](https://codeberg.org/uzu/strudel), which Strudel Interface builds on. Thanks to the Strudel and TidalCycles communities for the engine and the sample packs.
