# Strudel docs and code, checked against PatchCycle

Research date: 2026-12-23. Repo state: `d9208a1`. Installed source is cited as `package@version file:line`, repo code as `path:line`. This note adds to [Strudel technical notes](strudel.md), which covers packages, architecture and embedding, and does not repeat it.

**Status, later the same day.** Section 2 describes the repo at `d9208a1`. Since then these are fixed, with tests in `src/compiler/strudelBehaviour.test.ts` and `src/engine/renderWav.test.ts`: export ducking (lost and late hits), OTT make-up gain, `sbd` in Grids with a bank (text patterns get a warning), exported gain at 0 dB, mono `jux`, ducking of parallel branches, the two presets, delay feedback 0, Begin and End with chop (Slice gets a warning), random picks and correlated chance hits in drum Grids, and Clips cut at their start. The Detune, Noise and Partials controls are hidden where they do nothing. Still open:

- The fader sits before drive and compressor. Moving it would change how existing Projects sound.
- Patterns written as text, Patch or code still follow the global cycle when their length does not divide the Clip's; only Grids restart.
- Random functions outside drum Grids (for example Groove's degrade) still share one seed across Tracks.
- The dead "duck target orbit" branch in `strudelEngine.ts`.

Evidence labels:

- **[run]** confirmed by running code: pattern queries through `@strudel/core` and `@strudel/mini`, the repo's own compiler, or the repo's `renderWav` in Chrome 159 and in Node with `node-web-audio-api` 2.3.0.
- **[read]** seen in source or docs only.

## What matters most

1. **WAV export drops a ducking hit at the very start.** A kick with a Duck Module on the first beat is silent in the export, in Chrome and in the agent render. [run] ([2.1](#21-audio-and-export))
2. **OTT squash clips.** Browsers already add make-up gain in the compressor, and PatchCycle adds its own on top. At the default depth of 0.5, a lone saw at fader 0.75 goes from -23 dB to -1 dB RMS and hits full scale. [run]
3. **A synth kick (`sbd`) Lane on a banked Track is silent.** It becomes `RolandTR909_sbd`, which does not exist. The default drum Grid starts with an `sbd` Lane, and new drum Tracks have a bank. [run]
4. **Two shipped presets duck backwards.** In Deep House Night and Minimal Techno the bass and stabs duck the drums, not the reverse. [run, compiled code]
5. **Randomness is less random than the UI says.** Repeated `a|b` hits in a Lane all get the same pick, and chance hits in separate strings are dropped together. Strudel documents the second effect, and `.seed()` as the cure. [run]
6. **Clips do not start from their own beginning.** Pattern position follows the global cycle, so an odd-length Clip or a loop that starts inside a Clip plays the wrong bar. [run]
7. **Live control is mostly solved.** Strudel swaps patterns without touching the clock, and `ref()` gives knob changes without evaluation. A live agent mainly needs a connection to the store and reported evaluation errors. [read]
8. **There is no version gap.** Every Strudel package is at the latest published version. [run]

## 1. Versions

`package.json`, `package-lock.json` and `node_modules` agree, and match `npm view` on 2026-12-23. [run]

| Packages | Installed and latest | Previous release |
|---|---|---|
| `@strudel/core`, `mini`, `tonal`, `transpiler` | 1.3.0 | 1.2.6 (January 2026) |
| `@strudel/draw`, `hydra` | 1.3.0 | not compared |
| `@strudel/pattern` | 1.3.0 | none, first published 2026-12-04 |
| `@strudel/webaudio`, `midi`, `soundfonts`, `superdough` | 1.4.0 | 1.3.0 (January 2026) |
| `@strudel/osc` | 1.4.0 | not compared |

All were published on 2026-12-04. The blog has no release notes for them; the newest it lists is v1.2.0 (<https://strudel.cc/blog/>). These changes come from comparing the published npm tarballs. [read]

- **Breaking:** `repl({ defaultOutput })` and Cyclist's `onTrigger` now throw. Use `onSchedule(hap, time, cps)` (`@strudel/core@1.3.0 repl.mjs:56-60`, `cyclist.mjs:23-27`). PatchCycle already does (`src/engine/strudelEngine.ts:116`).
- **Breaking for private access:** Cyclist's `num_ticks_since_cps_change` became `num_ticks_since_checkpoint`. PatchCycle's `seek()` writes that private field (`strudelEngine.ts:304-305`), so an upgrade can break seeking without a type error.
- **Removed:** the `delayspeed` control. PatchCycle does not emit it.
- **Moved:** pattern code now lives in `@strudel/pattern`.
- **New:** the `goabd` kick, `scut` cut groups, a `retrig` option for LFOs, and per-effect `ftype` in an FX chain.
- **Changed:** setting a new AudioContext closes the old one. `src/engine/renderWav.ts:41-42` already allows for this.

## 2. Correctness: real mismatches

### 2.1 Audio and export

**A ducking hit at time 0 is lost in exports.** [run]
`Orbit.duck` schedules a timer to stop at `t - 0.01` (`superdough@1.4.0 superdoughoutput.mjs:102-125`). At `t = 0` that is negative and throws. `renderWav` catches the error and skips the whole event (`src/engine/renderWav.ts:71-76`). With four kicks and a duck, Chrome measured -79 dB on the first beat and -5.6 dB on the others. It needs the target orbit to exist already, so it depends on Track order. Live playback is not affected, because events are scheduled ahead of the clock.

**Duck timing in exports is unreliable.** [run]
The same timer fires as an ordinary browser event and then reads the current time, while an offline render runs faster than real time. In Chrome the duck landed between 5 ms early and 65 ms late, varying per run. In Node, a light Project (one held note, one duck per bar) showed no duck in ten bars across four renders; a busier one ducked on most beats, with uneven depth. A direct Node test had the timer due at 0.5 s fire at 0.82 s.

**OTT applies make-up gain twice.** [run]
superdough uses the native `DynamicsCompressorNode` and sets no make-up option (`superdough@1.4.0 helpers.mjs:163-177`). The Web Audio specification applies automatic make-up gain by default (<https://webaudio.github.io/web-audio-api/#DynamicsCompressorNode>). `ottSettings` adds `.postgain()` as well (`src/compiler/compileGraph.ts:168-179`), and its comment that the result stays below 0 dBFS does not hold. Chrome, saw at gain 0.75, dry level -23.3 dB RMS:

| Depth | Compressor only | With PatchCycle's postgain | Peak |
|---|---|---|---|
| 0.1 | -20.1 dB | -14.5 dB | -4.1 dB |
| 0.25 | -16.0 dB | -5.1 dB | 0 dB, clipped |
| 0.5 (default) | -15.4 dB | -1.3 dB | 0 dB, clipped |
| 1 | -19.8 dB | -0.4 dB | 0 dB, clipped |

**The fader changes tone, not just level.** [run]
The mixer fader is `.gain()` (`src/compiler/compileProject.ts:246,258`). superdough applies gain before filter, distortion and compressor, and `postgain` after them (`superdough@1.4.0 superdough.mjs:666-669,940-943`). Moving the fader from 1 to 0.25 should cost 12 dB. With `distort(4)` it cost 3.7 dB; with full OTT, 0.1 dB. The README describes faders in dB. `postgain` would act as a real fader, but OTT already uses it, so the two would have to be multiplied.

**A 0 dB Track is about 2 dB quieter in exported code.** [run]
Clean code leaves out `.gain()` when the fader is at 1 (`compileProject.ts:245`), but superdough's default gain is 0.8 (`superdough.mjs:191-213`). Measured: -22.7 dB against -20.8 dB.

**Groove "jux" and Variation "jux" are mono in the app.** [run]
`jux` works by setting pan to 0 and 1. The app always appends `.pan(uiPan(…))` (`compileProject.ts:258`), which overwrites both. Exported code at centre pan stays stereo, so the two differ. Emitted at `compileGraph.ts:191,320`; used by the presets Polyrhythm Techno and Ambient Chords.

**Duck misses parallel branches.** [run, compiled code]
A Track whose branches have their own delay or reverb is given extra orbits (`compileProject.ts:293-300`), but Duck targets only the main one (`compileGraph.ts:512-515`). Strudel accepts several targets, for example `duckorbit("2:3")` (<https://strudel.cc/learn/effects/>).

**Presets duck the wrong way.** [run, compiled code]
`duckorbit` names the orbit that is pushed down (same docs page). `src/store/presetLibrary.ts:228,235,477` put Duck on stabs and bass with target 1, the drums. That contradicts `README.md:49,56` and the hint in `src/types/moduleParams.ts:117`.

**`sbd` with a bank is silent.** [run]
superdough prefixes every sound name with the bank (`superdough.mjs:549-552`) and throws if the result is unknown (`:583`). None of the 684 names in the default drum-machine manifest contains `sbd` ([tidal-drum-machines.json](https://raw.githubusercontent.com/felixroos/dough-samples/main/tidal-drum-machines.json)). The compiler puts the bank on all Lanes (`compileGraph.ts:575-578`). The default Lanes start with `sbd` (`src/types/project.ts:226`), and new drum Tracks use `RolandTR808` (`src/store/newTrack.ts:30`).

**Knobs with no effect.**

| Knob | Emitted at | Why |
|---|---|---|
| Delay feedback at 0 | `compileGraph.ts:369-371` | The whole delay is skipped unless feedback is above 0 (`superdough.mjs:946`). You get no echo, not one echo. [run] |
| Detune on saw, square, triangle, sine, pulse | `compileGraph.ts:232-234` | Only supersaw and wavetables read `detune` (`synth.mjs:153-217`, `wavetable.mjs:243`). Saw [run], others [read]. |
| Noise on supersaw and pulse | `compileGraph.ts:259-261` | Only the basic oscillators mix noise (`synth.mjs:586-650`). [run] |
| Partials on sine and pulse | `compileGraph.ts:246` | Ignored for sine (`synth.mjs:606`); pulse has its own generator (`synth.mjs:295-370`). [read] |

### 2.2 Patterns and Clips

**Repeated random hits share one pick.** [run]
`compressRuns` turns identical neighbours into `!n` and exempts only `?` (`src/compiler/compileGrid.ts:15-31`, condition at line 22). `[hh|oh]!4` gave the same sound four times in 200 of 200 cycles; written out, in 8 of 200. The type comment for Lane sounds promises a pick "on each hit". `features.test.ts:172` currently expects the collapsed form.

**Chance hits in separate strings move together.** [run]
Every mini-notation string numbers its random points from zero (`@strudel/mini@1.3.0 mini.mjs:44-49`). `bd?0.5` and `hh?0.5` in two strings made the same decision in 400 of 400 cycles. PatchCycle writes separate strings per velocity, tuned Lane and Track (`compileGrid.ts:229-248`). Strudel documents this and recommends `.seed()` (<https://strudel.cc/learn/mini-notation/>). With seeds 1 and 2, agreement fell to 177 of 400.

**The first chance hit in a string never plays at cycle 0.** [run]
`hh?0.01` was dropped in cycle 0 and played in cycles 1 to 9. Even `hh?0` loses it. This looks like a Strudel quirk: the random value at time 0 with seed 0 appears to be 0. Exports start at cycle 0, so a chance hit on their first beat is always missing if it comes first in its string. `.seed(n)` was not tested as a cure for this one.

**Clips follow the global cycle.** [run]
`arrange` does not restart its sections (`@strudel/pattern@1.3.0 pattern.mjs:1939-1943`). A 3-bar Clip with a 2-bar pattern plays `a b a`, then `b a b` on the next pass.

**A loop that starts inside a Clip plays the Clip's first bar.** [run]
`compileProject.ts:111-130` shortens the Clip but does not shift its pattern by `effectiveStart - clip.startBar`. A Clip trimmed by an overlap takes the same path. [read]

**Begin and End break slices and chops.** [run]
The Sampler emits `slice` and `chop` first, then `begin` and `end` (`compileGraph.ts:468-487`). Those overwrite the per-slice positions set at `@strudel/core@1.3.0 controls.mjs:3953-3971`, so each slice starts at the same point. Swapping the order does not fix it: `begin(0.5).chop(2)` ignored `begin`.

### 2.3 Outdated comments and docs in the repo

- `README.md:163` says random patterns differ on every render. Their events are identical each time, by design (<https://strudel.cc/learn/mini-notation/>). [run]
- `strudelEngine.ts:122-133` handles a thrown "duck target orbit" error. superdough 1.4.0 only logs it (`superdoughoutput.mjs:200-219`), so that branch never runs. The hit still plays. [run]
- `strudelEngine.ts:209` says superdough resets its output on every evaluation. I found no such call in the evaluation path; `resetGlobalEffects` is called only by the offline renderer (`@strudel/webaudio@1.4.0 webaudio.mjs:90`). [read]

### 2.4 Checked and correct

- All 18 presets give the same events in app code and exported code, ignoring gain and pan. [run]
- Weights (`@`), replication of plain hits, swing, scale and transpose, chord voicings, and the control names I checked behave as intended. [run]
- Velocity multiplies gain (`superdough.mjs:622`), so using `.velocity()` for notes and `.gain()` for the mixer is right. [read]
- Delay and reverb belong to the orbit, not the pattern (<https://strudel.cc/learn/effects/>). One orbit per Track fits that. [read]

## 3. Gaps

Ranked by value to PatchCycle against effort. The ranking is my judgement; the features are [read].

1. **Seed** per Lane, Clip or Track: `.seed(n)` (`@strudel/pattern@1.3.0 signal.mjs:507-523`). Small, and fixes the correlated chance hits.
2. **Modulation inside a note:** `lfo`, `env` and `bmod` (`@strudel/core@1.3.0 controls.mjs:3569,3625,3686`). PatchCycle's LFO is sampled once per event, so a held pad does not sweep. Strudel documents that limit (<https://strudel.cc/learn/effects/>, "Continuous changes").
3. **Full filter envelope:** `lpattack`, `lpdecay`, `lpsustain`, `lprelease`, plus envelopes and slopes for high-pass and band-pass (`superdough@1.4.0 superdough.mjs:675-782`). Today only low-pass depth is exposed (`compileGraph.ts:340-349`), so the envelope has a fixed shape.
4. **Effect order that follows the Patch:** `.FX(…)` runs effects in the order written (`pattern.mjs:4081-4113`). superdough's default order is fixed, so cable order in a Patch often has no audible meaning (`src/compiler/dspOrder.ts` documents this).
5. **Fit samples to tempo:** `fit`, `splice` and `stretch`. Useful as Sampler options for loops.
6. **Tempo-synced times:** `delaysync` and `tremolosync` (`controls.mjs:2195,1094`).
7. **Reverb character:** `roomfade`, `roomlp`, `roomdim`, and impulse responses through `ir` (`superdough.mjs:954-971`).
8. **More drive types and drums:** `distorttype` (`controls.mjs:2890`), `transient` (`controls.mjs:3713`), and the `goabd` kick.

Smaller candidates: `djf` as a one-knob DJ filter, sends through `bus`, and `pick` for switching patterns.

## 4. Live control

### What Strudel offers [read]

| Need | API | Behaviour |
|---|---|---|
| Replace the music | `repl.evaluate(code)` | Evaluates first, then swaps. On error the old pattern keeps playing and `onEvalError` runs (`@strudel/core@1.3.0 repl.mjs:260-332`). |
| Replace without parsing code | `repl.setPattern(pattern)` | Takes a Pattern object (`repl.mjs:126`). |
| Keep position | Cyclist | `setPattern` replaces the pattern and leaves the clock alone (`cyclist.mjs:189-194`). |
| Turn a knob | `ref(() => value)` | Read when events are queried (`@strudel/pattern@1.3.0 pattern.mjs:3904-3907`). |
| Know the time | `getTime`, `getCps`, `getIsStarted`, `getPattern` | In `schedulerState.mjs`. |
| React to events | `onSchedule(hap, time, cps)` | Called ahead of the sound, with its audio time. |
| Reach the mixer | `getSuperdoughAudioController()` | Gives access to orbits, buses and output (`superdoughoutput.mjs`). |

Two limits matter. A change reaches the ear only after events already scheduled have played: Cyclist adds 0.1 s of latency plus its look-ahead (`cyclist.mjs:18`). And `ref` values are fixed when a note starts, so a held note does not change.

### What `src/engine` does now [read]

- `hotSwap()` re-evaluates the whole Project and leaves the clock running (`strudelEngine.ts:336-345`).
- Knobs, faders and mutes use `ref` through `uiParam`, `uiGain` and `uiPan` (`:94-98`), with no evaluation.
- `seek()` writes private Cyclist fields (`:297-308`), because Strudel has no public seek.
- The agent layer edits Project files. It has no connection to a running app.

### What this means for an agent in the running app

- **Send Operations, not Strudel code.** ADR 0001 makes compilation one-way, so code the agent evaluated directly would be lost at the next Project change. Operations applied to the store reuse undo, `liveParams` and `hotSwap`.
- **Split changes into two kinds.** Values that already have a `ref` can change at once. Structural edits need a hot swap, best batched into one.
- **Swap on a bar line.** `hotSwap` acts immediately. For musical changes, wait for the next bar, or use the `filterWhen` approach the live Clip launch already has.
- **Report failures back.** `evaluate` resolves without throwing when code is wrong, and unknown sounds only show up in the log. The engine already receives `onEvalError` (`strudelEngine.ts:137`); the agent needs that and the log messages returned to it, or it will report success on silence.
- **Fix Clip anchoring first (2.2).** Otherwise an agent that moves a loop or Clip hears different bars than the Grid shows.
- **Do not export during playback.** Rendering closes the live AudioContext (`renderWav.ts:41-42`).

A transport for this (for example a WebSocket from the app to the MCP server) is a design choice; Strudel offers nothing specific.

## 5. Licence facts

This section states what the files say. It is not legal advice.

**Packages.** All installed `@strudel/*` packages and `superdough` declare `AGPL-3.0-or-later` in `package.json` and ship the AGPL v3 text. PatchCycle's own `package.json` declares the same licence. Strudel's docs say that sharing work built on it means sharing the whole application under the same or a compatible free licence, with source (<https://strudel.cc/technical-manual/project-start/>). The FAQ also asks for Strudel's copyright notice in the user interface, and for no "strudel" in the project name (<https://strudel.cc/learn/faq/>).

**Third-party code inside superdough 1.4.0.** `reverbGen.mjs:1-13` is Apache 2.0, `fft.js:1-10` is MIT, and parts of `worklets.mjs:1-2` come from WebDirt under GPL v3.

**Sounds PatchCycle loads by default** (`src/engine/samplePacks.ts`):

| Source | What its files say |
|---|---|
| [uzu-drumkit](https://github.com/tidalcycles/uzu-drumkit) | `LICENSE`: Unlicense, public domain |
| [tidal-drum-machines](https://github.com/ritchse/tidal-drum-machines) (audio files) | No licence statement in the README; no `LICENSE` at the usual path |
| [dough-samples](https://github.com/felixroos/dough-samples) (manifest only) | Lists licences for piano (CC BY), VCSL (CC0) and mridangam (CC BY-SA), but none for the drum machines |
| [uzu-wavetables](https://github.com/tidalcycles/uzu-wavetables) | The readme credits the authors and names no licence |
| [todepond/samples](https://github.com/todepond/samples) (alias list) | No README or licence file at the usual paths |
| `gm_*` instruments, from [webaudiofontdata](https://github.com/felixroos/webaudiofontdata) | `LICENSE`: MIT. The README links separate licences for the GeneralUser GS and FluidR3 SoundFonts |

The drum machines are the open point: they are the main drum source, and no licence was found.

## 6. Not verified

- **Codeberg.** `codeberg.org/uzu/strudel` answered HTTP 429 and blocked this machine's address. The npm metadata names it as the official repository, but unreleased changes, issues, pull requests and the changelog were not read.
- **Other browsers.** Audio was measured in Chrome only. Firefox and Safari may time ducking differently.
- **The full app.** Findings come from the compiler, the engine's `renderWav` and Strudel itself, not from clicking through the interface. Live playback was tested only for ducking.
- **MIDI and OSC output.** Not tested against hardware.
- **SoundFont licences.** The two linked licence pages were not read.
