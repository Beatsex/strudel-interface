# PatchCycle

A modular DAW in the browser, built on [Strudel](https://strudel.cc). Arrange clips on a timeline, patch sounds together from modules, mix in dB, and every change becomes readable Strudel code you can take anywhere.

No install, no account.

**[Open PatchCycle](https://beatsex.github.io/strudel-interface/)**

![PatchCycle main screen: arrangement, module patcher, mixer and live Strudel code](docs/screenshots/main.png)

## Quick start

1. Open [PatchCycle](https://beatsex.github.io/strudel-interface/) in a current Chrome, Edge, Firefox or Safari.
2. Press **Play** (or `Space`) to hear the *Midnight Electro* demo, or pick one of the other [18 presets](#presets) in the project menu.
3. Click a track on the left. Its patch opens below: change the notes, pick a voice, press ▶ on a module to hear it on its own.
4. Double-click a clip to edit it in the step sequencer or piano roll. Right-click clips, tracks, modules and cables for their menus.
5. Want a blank slate? Pick **New empty project** in the project menu, then add a Synth, Drums or Code track.

## What you can do

**Arrange.** Tracks and clips on a bar grid with a draggable loop range. Each clip draws its notes or drum hits, so you can read the song at a glance. Double-click a lane to add a clip, drag its right edge to resize it. Click or drag on the bar ruler to move the playhead, even while playing. Ctrl/Cmd + mouse wheel zooms the timeline around the pointer (or use the − / + buttons and `Ctrl/Cmd + =`, `-`, `0`), and *Fit* shows all bars at once. A Live tab turns the same clips into a scene launcher with next-bar quantised launches.

**Patch.** Each track is a small patch of modules: sources (notes, drums, chords, synth voice, sampler, raw code), pattern transforms (speed, euclid, scale, groove, variation, time window for zoom, loop and step), and effects (filter with 24 dB and ladder models, wobble filter, DJ filter, envelope, tempo-synced delay, reverb, drive, waveshaper, phaser, trance gate, transient shaper, pitch shift, colour, sidechain duck, OTT squash). Any knob can be modulated by an LFO; click its value to type an exact one, double-click the knob to reset it. Drag a cable end to another port to rewire it, or onto empty canvas to unplug it. Modules have a preview button. The Synth Voice has pulse width with PWM, vibrato, a pitch envelope, noise and FM envelope, and starting sounds like *Wide pad*, *Zap bass*, *PWM strings*, *Reese bass*, *Electric piano* or *FM bell*, and shows only the controls the chosen sound reacts to.

**Edit clips.** A drum step sequencer with steps from 1/64 to a whole bar, straight, dotted or triplet, plus probability, random choice, repeats, and per-lane volume and mute. Open a drum lane in the piano roll to tune its hits, or add a synth lane (sawtooth, square, triangle, sine, supersaw, pulse) to play a short synth line inside a drum clip (stack notes on one step for a chord, which shares one length); the roll previews notes with the lane's own sound. The piano roll has Draw, Paint, Select, Slice and Chord tools, the same step lengths (changing them leaves notes where they are), a velocity lane, scale highlighting and 1, 2 or 4 bar loops. Ctrl/Cmd + mouse wheel over the grid (or *Rows* in the toolbar) changes the row height. Double-click a clip and it opens straight in the editor. A clip in *Track Patch* mode plays the patterns written in the patch; a *Grid* clip starts as a copy of them and then has its own steps, still played through each source's bank and effects. Drag a sample from the browser onto a pad to put it there, onto a lane to swap its sound, or beside the lanes to add one. Drop a MIDI file anywhere in the window, or open one with the project files, to add its parts as tracks you can edit; an empty project also takes its tempo and time signature.

![Step sequencer editing a drum clip](docs/screenshots/clip-editor.png)

![Piano roll on a synth lane with a chord progression stamped across one bar](docs/screenshots/piano-roll.png)

**Mix.** Faders read in dB with 0 dB at unity and +6 dB of headroom, plus pan, mute, solo and stereo peak meters in dBFS. The meters show each track's real output, after its reverb, delay and sidechain; the number on top holds the highest peak since Play (click to reset). Envelope times show in ms or s. Faders and knobs respond to MIDI learn, and changes apply while the music plays.

**Find sounds.** Browse and search the 1,350 sounds in the default sample packs, preview them, and copy their names. Add your own audio files or any Strudel sample pack (`github:user/repo` or a `strudel.json` URL).

![Sample browser searching for 909 sounds](docs/screenshots/samples.png)

**Read and keep the code.** The Strudel panel shows the code for the whole project as you work. Copy it, open it on strudel.cc, export WAV audio, save projects in the browser (`Ctrl/Cmd+S`), or share a song as a link.

## Presets

18 demo projects to play, take apart and build on. Each is a full arrangement of three to five tracks with its own patches, so the project menu is also a quick tour of the modules.

| Preset | BPM | What it shows |
| --- | --- | --- |
| Midnight Electro | 124 | 24 dB acid bass, pluck arp that follows the chords, pattern and code clips |
| Polyrhythm Techno | 132 | Five over sixteen rims, euclidean FM percussion, ladder-filter acid line ducked by the kick |
| Ambient Chords | 88 | Phased pad, glass-key melody over four chords |
| Lo-Fi Study Beat | 82 | Swung drums with ghost snares, tape crush, Rhodes ii-V-I, walking bass and pluck |
| Deep House Night | 122 | 909 groove with shaker accents, syncopated stabs, pad ducked by the kick |
| Liquid Drum & Bass | 174 | Two-step break with ghost notes, wobble-filtered Reese bass, strings |
| Trap 808 | 140 | Triplet hat rolls, 808 sub with pitch drop, music box hook |
| Synthwave Drive | 100 | LinnDrum with tom fill, octave bass, pulse arp and lead melody |
| Dub Techno Haze | 118 | Phased chord stabs into long synced echoes |
| Ambient Drone | 70 | Pad, choir and a slow celesta melody, no drums |
| Big Beat Breaks | 130 | Break with ghost snares and stutter fill, waveshaper bass, vowel lead |
| Minimal Techno | 128 | Euclidean rims, FM bleeps, rolling bass ducked by the kick |
| UK Garage 2-Step | 132 | Skippy kick, rim ghosts, organ stabs, wobble sub, vowel chops |
| Afro Polyrhythms | 120 | Tom call over euclid 7/12, son clave, kalimba, log bass |
| Neo Soul Session | 88 | Laid-back kit, Rhodes comping with a soft gate, finger bass, sax |
| Chiptune Quest | 150 | Bitcrushed drums, pulse lead with an answering phrase, fast arp |
| Roots Dub | 75 | One drop with triplet hats, guitar skank, dub bass, melodica |
| Industrial EBM | 125 | TR-707 metal, hard-clipped sequencer bass, hoover hits |

Loading a preset replaces the open project; save your own work in **Projects** first. Every preset track is also listed under *Factory chains* in the patcher's **Presets** menu, so you can drop it into another project.

## Themes

Five colour themes, including the light Vellum. Switch with the theme menu above the patcher or type "Theme" in the command palette (`Ctrl/Cmd+K`).

| Graphite (default) | Studio Grey | Night Steel |
| --- | --- | --- |
| ![Graphite theme](docs/screenshots/main.png) | ![Studio Grey theme](docs/screenshots/theme-studio-grey.png) | ![Night Steel theme](docs/screenshots/theme-night-steel.png) |

| Vellum (light) | Patch Panel |
| --- | --- |
| ![Vellum light theme](docs/screenshots/theme-vellum.png) | ![Patch Panel theme](docs/screenshots/theme-patch-panel.png) |

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / stop |
| `Home` / `←` / `→` | Go to start / back one bar / forward one bar |
| `L` | Toggle loop |
| `1` / `2` | Show patcher / clip editor |
| `M` | Toggle mixer |
| `C` | Toggle code panel |
| `[` / `]` | Previous / next track |
| `Ctrl/Cmd+B` (or `D`) | Duplicate the selected clip |
| `Delete` | Delete the selected clip, module or cable |
| `Ctrl/Cmd+S` | Save the project in this browser |
| `Ctrl/Cmd+O` | Open a project from a file (native Open dialog in the desktop app) |
| `Ctrl/Cmd+Shift+S` | Save the project to a file (native Save dialog in the desktop app) |
| `Ctrl/Cmd+K` | Command palette (every action, searchable) |
| `Ctrl/Cmd+=` / `-` / `0` | Zoom the timeline in / out / back to 100% |

FL Studio users also get `F5` (patcher), `F6` / `F7` (step sequencer / piano roll) and `F9` (mixer). In the piano roll, `P` / `B` / `E` / `C` / `K` pick the Draw, Paint, Select, Slice and Chord tools. The Chord tool stamps a major, minor, seventh, sus, diminished, augmented or power chord on the pitch you press; drag right to stretch the whole chord. With a Scale highlight set, the picker also offers *Scale triad* and *Scale 7th*, which stack the scale's own notes: pressing the 2nd degree of C major stamps D minor, and a pitch outside the scale stamps nothing. The inversion picker next to it (root position, 1st, 2nd, and 3rd for four-note chords) moves the lowest tones up an octave; near the top of the roll the whole chord drops an octave instead, so the voicing stays intact. With a Scale highlight set, a progression field appears too: type `I V vi IV`, `ii7 V7 I` or `1 6 4 5` (case is ignored, a trailing `7` makes a seventh, `*2` to `*8` gives a chord a longer share: `I*2 V vi IV`) and press *Stamp bar* or Enter to lay the diatonic chords across the visible bar in equal (or weighted) slices, using the chosen inversion, starting on the octave picked in the *Root* menu (the lowest by default); in a clip of several bars, the *Span* menu spreads the progression over all bars instead (*Stamp clip*; a chord that crosses a bar line is struck again at it); the *Replace* checkbox next to the button (on by default) first clears the bar, as one undo step: notes starting in it are removed, and a note that starts earlier is shortened to end at the bar start. Untick it to stamp on top of what is there instead, leaving tones that already sound alone. The chord type, inversion and progression settings are remembered between sessions.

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

## Desktop app

`src-tauri/` wraps the app in [Tauri](https://tauri.app). `npm run tauri:dev` runs it, `npm run tauri:build` bundles it. In the desktop app, saving a project file, the Strudel code or a WAV render opens the operating system's Save dialog, and importing a project or local audio samples opens its Open dialog; in a browser they use downloads and file pickers as before. System webviews built on WebKit (macOS, Linux) have no Web MIDI, so the desktop app ships a bridge: `src/platform/webMidiBridge.ts` provides `navigator.requestMIDIAccess` on top of the `midir` crate in `src-tauri/src/midi.rs`. MIDI learn and Strudel's `.midi()` outputs use it unchanged; on Windows the webview's own Web MIDI is used. Linux builds need ALSA headers (`libasound2-dev`).

Built with React 19, TypeScript, Vite, Tailwind CSS 4, Zustand, React Flow and Strudel.

## Agent access

Agents (and scripts) can build and edit **projects** without the browser, through named **operations** on a project JSON file, the same format the app exports and opens. Every operation prints a JSON result: `ok`, a readable `summary`, the compiled Strudel `code` of what changed, parser `warnings`, and on failure an `error` with `candidates` when a name was ambiguous or unknown.

Command line:

```sh
npm run agent -- project new beat.json --name Night
npm run agent -- track add beat.json --name Beat --kind drums
npm run agent -- clip add beat.json --track Beat --start 5 --length 1 --grid drums
npm run agent -- clip set beat.json --clip Beat@1 --grid drums --name Groove   # turn the starter clip into a grid
npm run agent -- clip remove beat.json --clip Beat@5
npm run agent -- lane set-step beat.json --clip Beat@5 --lane sd --step 5
npm run agent -- lane set-pitch beat.json --clip Beat@5 --lane sbd --step 9 --pitch eb2 --length 4 --text
npm run agent -- clip set beat.json --clip Bass@1 --grid melodic --grid-bars 2
npm run agent -- note add beat.json --clip Bass@1 --notes "1:c2@4 7:eb2@2 9:c3,eb3,g3@8^0.6"   # step:pitch@length^velocity
npm run agent -- track set beat.json --track Beat --volume -4 --pan 20      # dB; also --mute, --solo, --name
npm run agent -- project set beat.json --bpm 128 --loop 5-8 --bars 16
npm run agent -- module types beat.json --type filter --text               # parameters and ranges
npm run agent -- module add beat.json --track Bass --type filter --set cutoff=800,resonance=5
npm run agent -- module lfo beat.json --track Bass --module Filter --param cutoff --min 300 --max 2000 --rate 8
npm run agent -- module add beat.json --track Beat --type duck --set duckTarget=Bass
npm run agent -- help
```

Clips are named `Track@bar` (bars count from 1) or by name, lanes by their sound. Notes count in 16ths from 1, across the grid or within `--bar`; writing a pitch on a step it already has replaces it, `--replace` empties the bar first, and `note list` prints the same notation back. Modules go by their label, or their type when a patch has one of it. `module add` puts an effect in front of Track Out or behind `--after`; `module set`, `module remove`, `module connect` and `module disconnect` do the rest. Patterns and code with commas or quotes are safest as JSON: `--set '{"pattern": "c3 [e3,g3]"}'`. `track remove` takes a track out with its clips. `project set --bars` never cuts anything: it refuses a length that a clip or the loop does not fit in. `--dry-run` shows the result without writing; a file is only written when the result is a valid project. Exit codes: 0 done, 1 the operation failed, 2 the call was wrong.

MCP: `npm run agent:mcp` serves the same operations as tools (`project_new`, `lane_set_step`, …) over stdio. With Claude Code, from this folder:

```sh
claude mcp add patchcycle -- npm run --silent --prefix "$PWD" agent:mcp
```

File paths are relative to the folder the server was started from.

**Hearing the result.** An agent cannot listen to audio, so `render` measures it instead:

```sh
npm run agent -- render beat.json --text          # about twice the length of the music
npm run agent -- render beat.json --tracks        # also each track alone (slow)
```

It renders the loop offline in Node (`node-web-audio-api` stands in for WebAudio; sample packs are fetched on first use) and writes `<name>.wav`, `<name>-spectrogram.png` and `<name>-analysis.json` to `<name>-render/` next to the project, or to `--out`. The result reads out peak and RMS level, loudness (LUFS), clipped samples, silent stretches (with the bar where they start), the balance between low, mid and high energy, and how many hits sit on the 16th-note grid. The spectrogram runs time left to right and frequency bottom to top, so a model that can see images can look at it. Muted tracks are silent in the render and solo works as in the app; `--tracks` measures every track either way. Patterns with `?` or `a|b` choices sound a little different on every render. `npm run test:render` renders a real loop as a smoke test.

To listen yourself, open the project file in the app (Import).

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
