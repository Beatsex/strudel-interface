# PatchCycle

A modular DAW in the browser, built on [Strudel](https://strudel.cc). Arrange clips on a timeline, patch sounds together from modules, mix in dB, and every change becomes readable Strudel code you can take anywhere.

No install, no account.

**[Open PatchCycle](https://beatsex.github.io/strudel-interface/)**

![PatchCycle main screen: arrangement, module patcher, mixer and live Strudel code](docs/screenshots/main.png)

## Quick start

1. Open [PatchCycle](https://beatsex.github.io/strudel-interface/) in a current Chrome, Edge, Firefox or Safari.
2. Press **Play** (or `Space`) to hear the *Midnight Electro* demo, or pick one of the other [18 presets](#presets) in the project menu.
3. Click a track on the left. Its patch opens below: change the notes, pick a voice, press ▶ on a module to hear it on its own.
4. Double-click a clip to edit it in the step sequencer or piano roll.
5. Want a blank slate? Pick **New empty project** in the project menu, then add a Synth, Drums or Code track.

## What you can do

**Arrange.** Tracks and clips on a bar grid with a draggable loop range. Double-click a lane to add a clip, drag its right edge to resize it. A Live tab turns the same clips into a scene launcher with next-bar quantised launches.

**Patch.** Each track is a small patch of modules: sources (notes, drums, chords, synth voice, sampler, raw code), pattern transforms (speed, euclid, scale, groove, variation, time window for zoom, loop and step), and effects (filter with an optional ladder model, envelope, delay, reverb, drive, sidechain duck). Any knob can be modulated by an LFO. Modules have a preview button, and the Synth Voice has starting sounds like *Wide pad*, *Sub bass* or *FM bell*.

**Edit clips.** A drum step sequencer with probability, random choice and repeats, and a piano roll with scale highlighting and 1, 2 or 4 bar loops.

![Step sequencer editing a drum clip](docs/screenshots/clip-editor.png)

**Mix.** Faders read in dB with 0 dB at unity and +6 dB of headroom, plus pan, mute, solo and level meters. Envelope times show in ms or s. Faders and knobs respond to MIDI learn, and changes apply while the music plays.

**Find sounds.** Browse and search the 1,350 sounds in the default sample packs, preview them, and copy their names. Add your own audio files or any Strudel sample pack (`github:user/repo` or a `strudel.json` URL).

![Sample browser searching for 909 sounds](docs/screenshots/samples.png)

**Read and keep the code.** The Strudel panel shows the code for the whole project as you work. Copy it, open it on strudel.cc, export WAV audio, save projects in the browser, or share a song as a link.

## Presets

18 demo projects to play, take apart and build on. Each is a full arrangement of three or four tracks with its own patches, so the project menu is also a quick tour of the modules.

| Preset | BPM | What it shows |
| --- | --- | --- |
| Midnight Electro | 124 | Acid bass, pluck arp, pad, pattern and code clips |
| Polyrhythm Techno | 132 | FM percussion over a 4/4 kick, raw modular code |
| Ambient Chords | 88 | Voiced chords and a generative bell |
| Lo-Fi Study Beat | 82 | Swung drums, tape crush, Rhodes ii-V-I, upright bass |
| Deep House Night | 122 | 909 groove, chord stabs and bass ducked by the kick |
| Liquid Drum & Bass | 174 | Two-step break, LFO-swept Reese bass, strings |
| Trap 808 | 140 | 808 kit, hat rolls, saturated sub, music box hook |
| Synthwave Drive | 100 | LinnDrum, octave bass, supersaw arp |
| Dub Techno Haze | 118 | Filtered chord stabs into long echoes |
| Ambient Drone | 70 | Pad, choir and scattered celesta, no drums |
| Big Beat Breaks | 130 | Distorted break, fuzz bass, vowel lead |
| Minimal Techno | 128 | Euclidean rims, FM bleeps, sidechained bass |
| UK Garage 2-Step | 132 | Skippy kick, organ stabs, garage swing |
| Afro Polyrhythms | 120 | Euclid 7/12 toms, 5/8 cowbell, kalimba |
| Neo Soul Session | 88 | Laid-back kit, Rhodes voicings, walking bass, sax |
| Chiptune Quest | 150 | Bitcrushed drums, square lead, triangle bass |
| Roots Dub | 75 | One drop, guitar skank with tape echo, dub bass |
| Industrial EBM | 125 | TR-707 metal, sequencer bass, brass stabs |

Loading a preset replaces the open project; save your own work in **Projects** first. Every preset track is also listed under *Factory chains* in the patcher's **Presets** menu, so you can drop it into another project.

## Themes

Three colour themes, all checked for WCAG AA text contrast. Switch with the theme menu above the patcher or type "Theme" in the command palette (`Ctrl/Cmd+K`).

| Graphite (default) | Studio Grey | Night Steel |
| --- | --- | --- |
| ![Graphite theme](docs/screenshots/main.png) | ![Studio Grey theme](docs/screenshots/theme-studio-grey.png) | ![Night Steel theme](docs/screenshots/theme-night-steel.png) |

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / stop |
| `L` | Toggle loop |
| `1` / `2` | Show patcher / clip editor |
| `M` | Toggle mixer |
| `C` | Toggle code panel |
| `[` / `]` | Previous / next track |
| `Ctrl/Cmd+K` | Command palette (every action, searchable) |

Panel dividers can be dragged, or focused and moved with the arrow keys; double-click resets them.

## How it works

The project is a plain JSON document (tracks, clips, module graphs). A compiler turns it into one Strudel program, which Strudel's scheduler and the superdough audio engine play. Mixer and knob changes go through Strudel's `ref()`, so they update live without re-evaluating the code. Clip grids compile one way into Strudel; see [ADR 0001](docs/adr/0001-one-way-grid-to-strudel-compilation.md).

```
src/
  compiler/   project → Strudel code
  engine/     playback, telemetry, MIDI, WAV render, sample catalogue
  store/      project state (Zustand), undo/redo, presets, saved projects
  components/ arrangement, patcher, clip editor, mixer, code panel
```

Domain terms are in [GLOSSARY.md](GLOSSARY.md). Background research: [Strudel technical notes](docs/research/strudel.md) and [Strudel architecture, in German](docs/research/strudel-architektur-de.md).

Built with React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, React Flow and Strudel.

## Run locally

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev
```

```bash
npm test         # Vitest suite
npm run build    # type-check and production build
```

## License

[GNU AGPL-3.0-or-later](LICENSE), the same licence as [Strudel](https://codeberg.org/uzu/strudel), which PatchCycle builds on. Thanks to the Strudel and TidalCycles communities for the engine and the sample packs.
