# Agent access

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
npm run agent -- module add beat.json --track Bass --type lfo --set lfoSync=1/8,lfoDepth=0.4
npm run agent -- module connect beat.json --track Bass --from LFO --to Filter --param cutoff
npm run agent -- module add beat.json --track Beat --type duck --set duckTarget=Bass
npm run agent -- help
```

Clips are named `Track@bar` (bars count from 1) or by name, lanes by their sound. Notes count in 16ths from 1, across the grid or within `--bar`; writing a pitch on a step it already has replaces it, `--replace` empties the bar first, and `note list` prints the same notation back. Modules go by their label, or their type when a patch has one of it. `module add` puts an effect in front of Track Out or behind `--after`; `module set`, `module remove`, `module connect` and `module disconnect` do the rest. Patterns and code with commas or quotes are safest as JSON: `--set '{"pattern": "c3 [e3,g3]"}'`. `track remove` takes a track out with its clips. `project set --bars` never cuts anything: it refuses a length that a clip or the loop does not fit in. `--dry-run` shows the result without writing; a file is only written when the result is a valid project. Exit codes: 0 done, 1 the operation failed, 2 the call was wrong.

MCP: `npm run agent:mcp` serves the same operations as tools (`project_new`, `lane_set_step`, …) over stdio. With Claude Code, from this folder:

```sh
claude mcp add strudel-interface -- npm run --silent --prefix "$PWD" agent:mcp
```

File paths are relative to the folder the server was started from.

## Hearing the result

An agent cannot listen to audio, so `render` measures it instead:

```sh
npm run agent -- render beat.json --text          # about twice the length of the music
npm run agent -- render beat.json --tracks        # also each track alone (slow)
```

It renders the loop offline in Node (`node-web-audio-api` stands in for WebAudio; sample packs are fetched on first use) and writes `<name>.wav`, `<name>-spectrogram.png` and `<name>-analysis.json` to `<name>-render/` next to the project, or to `--out`. The result reads out peak and RMS level, loudness (LUFS), clipped samples, silent stretches (with the bar where they start), the balance between low, mid and high energy, and how many hits sit on the 16th-note grid. The spectrogram runs time left to right and frequency bottom to top, so a model that can see images can look at it. Muted tracks are silent in the render and solo works as in the app; `--tracks` measures every track either way. Patterns with `?` or `a|b` choices sound a little different on every render. `npm run test:render` renders a real loop as a smoke test.

Rendering evaluates the project, so code modules, code clips and Hydra sketches in it would run on your computer with full access. `render` therefore refuses such a project unless you add `--allow-code` (MCP: `allow-code: true`). Add it only for code you wrote or have read. An agent can set the flag itself, so over MCP it is a reminder rather than a barrier.

On Linux, rendering needs the PipeWire library; if `libpipewire-0.3.so.0` is reported missing, install it (`libpipewire-0.3-0t64` on Ubuntu 24.04).

To listen yourself, open the project file in the app (Import).
