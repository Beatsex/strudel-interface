# Strudel (`strudel.cc`) Technical Research for Custom UI Design

> **Research baseline & primary sources**  
> All technical claims in this document are verified directly against primary sources inspected on **2026-12-18**:
> - **Canonical upstream repository:** [`codeberg.org/uzu/strudel`](https://codeberg.org/uzu/strudel) at commit [`e53359e9d1a0be7b92d6ce1e795ef424a19d0b8a`](https://codeberg.org/uzu/strudel/src/commit/e53359e9d1a0be7b92d6ce1e795ef424a19d0b8a) (`main`, 2026-12-18).
> - **Official documentation:** [`strudel.cc`](https://strudel.cc/) (`technical-manual/*`, `learn/*`, `blog/`).
> - **Official npm registry metadata:** `registry.npmjs.org` (`@strudel/*`, `superdough`, `vite-plugin-bundle-audioworklet`, `mondolang`) queried live on 2026-12-18.

---

## 1. Project Overview, Repository, Licensing & Package Ecosystem

### 1.1 Overview & Canonical Repository

**Strudel** is a browser-based algorithmic music live coding environment that ports the [TidalCycles](https://tidalcycles.org/) pattern language ("Uzu" family) to JavaScript ([`strudel.cc`](https://strudel.cc/), [`README.md`](https://codeberg.org/uzu/strudel/src/branch/main/README.md)).

- **Canonical repository:** [`https://codeberg.org/uzu/strudel`](https://codeberg.org/uzu/strudel) (`git+https://codeberg.org/uzu/strudel.git` in [`package.json`](https://codeberg.org/uzu/strudel/src/branch/main/package.json)).
- **GitHub migration:** Development moved from `github.com/tidalcycles/strudel` to Codeberg; the old GitHub repo description reads *"MOVED TO CODEBERG"* and [`README.md`](https://codeberg.org/uzu/strudel/src/branch/main/README.md) explicitly requests: *"Along with many other live coding projects, we have moved from Microsoft's Github platform to Codeberg for ethical reasons. Please don't fork the project back to github."*
- **Official web apps:** Stable REPL at [`https://strudel.cc`](https://strudel.cc) (replaced legacy `strudel.tidalcycles.org` in v1.0.0; see [v1.0.0 Release Notes](https://strudel.cc/blog/)); bleeding-edge staging build at `https://warm.strudel.cc` ([FAQ](https://strudel.cc/learn/faq/)).

### 1.2 License, Legal & Project-Naming Implications

- **Exact license:** **GNU Affero General Public License v3.0 or later** — SPDX identifier `AGPL-3.0-or-later` across root [`package.json`](https://codeberg.org/uzu/strudel/src/branch/main/package.json) and all `@strudel/*` and `superdough` packages; full text in [`LICENSE`](https://codeberg.org/uzu/strudel/src/branch/main/LICENSE) (`GNU AFFERO GENERAL PUBLIC LICENSE, Version 3, 19 November 2007`).
- **One MIT exception:** [`vite-plugin-bundle-audioworklet`](https://codeberg.org/uzu/strudel/src/branch/main/packages/vite-plugin-bundle-audioworklet/package.json) is licensed under `MIT`.
- **Critical implications for a custom UI:**
  1. **Strong network copyleft (AGPLv3 §13):** As summarized in [Using Strudel in Your Project](https://strudel.cc/technical-manual/project-start/) and the [FAQ](https://strudel.cc/learn/faq/), integrating Strudel packages into a custom web application requires releasing the **entire combined application** under an AGPL-3.0-compatible license and making its complete source code available to users interacting with it over a network, while preserving Strudel copyright notices in both source and UI.
  2. **Closed-source integration is prohibited:** The [FAQ](https://strudel.cc/learn/faq/) states explicitly that Strudel cannot be embedded in closed-source apps or games without licensing the whole project compatibly under AGPLv3. (Note: embedding an unmodified `https://strudel.cc` iframe via URL/embed is a separate origin, though any custom app linking `@strudel/*` or `superdough` directly is a combined/derivative work.)
  3. **Project naming guidance:** The [FAQ](https://strudel.cc/learn/faq/) asks third-party projects: *"Please don't use 'strudel' in the name of your project (e.g. strudel2000, foo-strudel), so people don't assume it's official strudel project."* Consider this when choosing the public product name for this project.
  4. **Default sample bank licenses:** Audio samples are licensed separately from the code; licensing details for the default banks are tracked at [`felixroos/dough-samples`](https://github.com/felixroos/dough-samples/blob/main/README.md) (e.g., Salamander Grand Piano V3 is CC-BY 3.0; VCSL is CC0, as noted in [`website/src/repl/prebake.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/website/src/repl/prebake.mjs)).
  5. **Upstream contribution policy:** [`POLICY.md`](https://codeberg.org/uzu/strudel/src/branch/main/POLICY.md) enforces a strict no-LLM-content rule for upstream contributions to Strudel itself.

### 1.3 Monorepo Structure & Published npm Packages

The monorepo uses `pnpm` workspaces (`pnpm@10.15.0`, Node `>=18.0.0`, [`package.json`](https://codeberg.org/uzu/strudel/src/branch/main/package.json)) with 34 subdirectories under [`packages/`](https://codeberg.org/uzu/strudel/src/branch/main/packages). Legacy `@strudel.cycles/*` packages were renamed to `@strudel/*` in v0.10.0 / v1.0.0 ([Packages docs](https://strudel.cc/technical-manual/packages/)).

Below are all published packages verified against both `packages/*/package.json` and `https://registry.npmjs.org/<pkg>/latest` on 2026-12-18:

| Category | npm Package | Latest npm Version | License | Role |
|---|---|---|---|---|
| **Umbrella** | [`@strudel/web`](https://www.npmjs.com/package/@strudel/web) | `1.4.0` | `AGPL-3.0-or-later` | Headless browser bundle (`initStrudel`, `evaluate`, `hush`, `.play()`) |
| **Umbrella** | [`@strudel/repl`](https://www.npmjs.com/package/@strudel/repl) | `1.4.0` | `AGPL-3.0-or-later` | `<strudel-editor>` Web Component wrapping `StrudelMirror` + full `prebake()` |
| **Umbrella** | [`@strudel/embed`](https://www.npmjs.com/package/@strudel/embed) | `1.1.2` | `AGPL-3.0-or-later` | `<strudel-repl>` Web Component loading `strudel.cc` in an `<iframe>` |
| **Core** | [`@strudel/pattern`](https://www.npmjs.com/package/@strudel/pattern) | `1.3.0` | `AGPL-3.0-or-later` | Pure pattern representation (`Pattern`, `Hap`, `TimeSpan`, `Fraction`, `signal`, `ref`, `register`) |
| **Core** | [`@strudel/core`](https://www.npmjs.com/package/@strudel/core) | `1.3.0` | `AGPL-3.0-or-later` | Re-exports `@strudel/pattern` + `Cyclist`, `NeoCyclist`, `repl`, `evaluate`, `evalScope`, `controls`, `schedulerState` |
| **Core** | [`@strudel/mini`](https://www.npmjs.com/package/@strudel/mini) | `1.3.0` | `AGPL-3.0-or-later` | Peggy-compiled mini-notation parser (`krill.pegjs`) & core bindings |
| **Core** | [`@strudel/transpiler`](https://www.npmjs.com/package/@strudel/transpiler) | `1.3.0` | `AGPL-3.0-or-later` | Acorn/estree-walker/escodegen user-code transpiler (mini-notation, labels, widgets, `samples` auto-await) |
| **Audio** | [`superdough`](https://www.npmjs.com/package/superdough) | `1.4.0` | `AGPL-3.0-or-later` | Standalone WebAudio synth, sampler, AudioWorklet FX & orbit mixer (default Strudel audio engine) |
| **Audio** | [`@strudel/webaudio`](https://www.npmjs.com/package/@strudel/webaudio) | `1.4.0` | `AGPL-3.0-or-later` | Re-exports `superdough` + `webaudioOutput`, `webaudioRepl`, `renderPatternAudio` (WAV export), `scope`, `fscope`, `spectrum` |
| **Audio** | [`@strudel/soundfonts`](https://www.npmjs.com/package/@strudel/soundfonts) | `1.4.0` | `AGPL-3.0-or-later` | General MIDI WebAudioFont presets (`gm_*`) & SF2 (`sfumato`) support |
| **Audio** | [`@strudel/sampler`](https://www.npmjs.com/package/@strudel/sampler) | `0.3.0` | `AGPL-3.0-or-later` | Local Node CLI sample server (`http://localhost:5432`) & `strudel.json` generator |
| **Audio** | [`@strudel/kabelsalat`](https://www.npmjs.com/package/@strudel/kabelsalat) | `1.3.0` | `AGPL-3.0-or-later` | Kabelsalat modular DSP AudioWorklet integration for `superdough` |
| **UI / Viz** | [`@strudel/codemirror`](https://www.npmjs.com/package/@strudel/codemirror) | `1.4.0` | `AGPL-3.0-or-later` | `StrudelMirror`, CodeMirror 6 highlighting, inline `slider`, block widgets, flash, themes, keybindings |
| **UI / Viz** | [`@strudel/draw`](https://www.npmjs.com/package/@strudel/draw) | `1.3.0` | `AGPL-3.0-or-later` | `Drawer`, `Framer`, `getDrawContext`, `pianoroll`, `punchcard`, `wordfall`, `spiral`, `pitchwheel`, `print`, `animate` |
| **UI / Viz** | [`@strudel/hydra`](https://www.npmjs.com/package/@strudel/hydra) | `1.3.0` | `AGPL-3.0-or-later` | Hydra live-coding video synth integration |
| **Lang Ext** | [`@strudel/tonal`](https://www.npmjs.com/package/@strudel/tonal) | `1.3.0` | `AGPL-3.0-or-later` | Scales, chords, voicings (Tonal.js bindings) |
| **Lang Ext** | [`@strudel/xen`](https://www.npmjs.com/package/@strudel/xen) | `1.3.0` | `AGPL-3.0-or-later` | Microtonal / xenharmonic scale functions |
| **Lang Ext** | [`@strudel/edo`](https://www.npmjs.com/package/@strudel/edo) | `0.2.0` | `AGPL-3.0-or-later` | Equal Division of the Octave (EDO) scale functions |
| **Lang Ext** | [`@strudel/mondo`](https://www.npmjs.com/package/@strudel/mondo) / [`mondolang`](https://www.npmjs.com/package/mondolang) | `1.2.0` / `1.1.2` | `AGPL-3.0-or-later` | Alternative functional Mondo notation |
| **I/O** | [`@strudel/midi`](https://www.npmjs.com/package/@strudel/midi) | `1.4.0` | `AGPL-3.0-or-later` | WebMIDI output (notes, CC, midimaps, clock) & input (`midin`, `midikeys`) |
| **I/O** | [`@strudel/osc`](https://www.npmjs.com/package/@strudel/osc) | `1.4.0` | `AGPL-3.0-or-later` | OSC / SuperDirt / StrudelDirt output over local WebSocket bridge |
| **I/O** | [`@strudel/csound`](https://www.npmjs.com/package/@strudel/csound) | `1.4.0` | `AGPL-3.0-or-later` | `@csound/browser` WASM synthesis output |
| **I/O** | [`@strudel/serial`](https://www.npmjs.com/package/@strudel/serial) | `1.3.0` | `AGPL-3.0-or-later` | WebSerial API output |
| **I/O** | [`@strudel/mqtt`](https://www.npmjs.com/package/@strudel/mqtt) | `1.3.0` | `AGPL-3.0-or-later` | MQTT IoT pub/sub output |
| **I/O** | [`@strudel/websocket`](https://www.npmjs.com/package/@strudel/websocket) | `1.1.0` | `AGPL-3.0-or-later` | WebSocket input for Strudel |
| **I/O** | [`@strudel/gamepad`](https://www.npmjs.com/package/@strudel/gamepad) | `1.3.0` | `AGPL-3.0-or-later` | Gamepad API buttons, analog sticks, and button-sequence signals |
| **I/O** | [`@strudel/motion`](https://www.npmjs.com/package/@strudel/motion) | `1.3.0` | `AGPL-3.0-or-later` | DeviceMotion / DeviceOrientation signals |
| **Docs / Tool** | [`@strudel/reference`](https://www.npmjs.com/package/@strudel/reference) | `1.2.2` | `AGPL-3.0-or-later` | Headless JSDoc metadata index of all Strudel functions (useful for custom autocomplete/docs UIs!) |
| **Build Tool** | [`vite-plugin-bundle-audioworklet`](https://www.npmjs.com/package/vite-plugin-bundle-audioworklet) | `0.1.2` | `MIT` | Vite plugin turning `?audioworklet` imports into base64 `data:text/javascript` URLs |

**Private / internal monorepo packages** (`private: true`): `@strudel/desktopbridge` (Tauri desktop bridge), `@strudel/dough` (experimental C/WASM `dough` audio engine), `hs2js`, `@strudel/tidal` (experimental Tidal Haskell parser; `0.1.0` was published earlier on npm, current monorepo version `0.2.0` is private).

**Deprecated / removed packages** (per [Packages docs](https://strudel.cc/technical-manual/packages/)): `@strudel/react` (replaced by vanilla JS `StrudelMirror` in v1.0.0), `@strudel/eval`, `@strudel/tone`, `@strudel/webdirt`.

---

## 2. Core Architecture & Execution Model

### 2.1 Functional Reactive Pattern Model (`@strudel/pattern`)

Strudel represents patterns as pure functions from a time interval (`State`) to a list of discrete or sampled events (`Hap[]`) ([Patterns Manual](https://strudel.cc/technical-manual/patterns/), [`packages/pattern/pattern.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/pattern.mjs)):

- **`Fraction`** ([`packages/pattern/fraction.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/fraction.mjs)): Extends `fraction.js` with exact rational time arithmetic and cycle helpers (`sam()` = cycle floor, `nextSam()`, `cyclePos()`, `wholeCycle()`, `gcd`, `lcm`). Using exact rationals avoids floating-point drift across nested subdivisions.
- **`TimeSpan`** ([`packages/pattern/timespan.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/timespan.mjs)): A rational half-open interval `[begin, end)` with `duration`, `spanCycles` (splits multi-cycle spans at integer cycle boundaries), `intersection(other)`, `cycleArc()`, `withTime()`, and `midpoint()`.
- **`Hap`** ([`packages/pattern/hap.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/hap.mjs)): An immutable event ("happening") with:
  - `whole: TimeSpan | undefined` — the full extent of a discrete event, or `undefined` for continuous signals ([`signal.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/signal.mjs)).
  - `part: TimeSpan` — the fragment of `whole` intersecting the queried span.
  - `value: any` — typically a control-parameter dictionary like `{ note: 'c3', s: 'sawtooth', cutoff: 1000 }` once control functions are applied.
  - `context: { locations?, tags?, onSchedule?, dominantSchedule?, processParts? }` — metadata merged across pattern combinations (`combineContext` concatenates `locations`).
  - Key methods: `hasOnset()` (`whole !== undefined && whole.begin.equals(part.begin)` — ensures each event triggers once even when split across query ticks), `duration` (respects `value.duration` and `value.clip`), `endClipped`, `isActive(t)`, `isWithinTime(min, max)`, `hasTag(tag)`.
- **`Pattern`** ([`packages/pattern/pattern.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/pattern.mjs)): Wraps `this.query(state) -> Hap[]` plus `this._Pattern = true` (used by `isPattern()` so checks survive minification) and optional `_steps` (`Fraction` for stepwise functions). Querying via `pattern.queryArc(begin, end, controls)` constructs a `State` and returns all `Hap`s intersecting `[begin, end)`. Because `query` is pure, transformations wrap the inner query function without mutating it, and swapping patterns mid-playback never corrupts the clock.

### 2.2 Mini-Notation (`@strudel/mini`)

The compact rhythm DSL (e.g. `"bd [sd cp]*2 <hh oh>"`) is parsed by a Peggy PEG grammar based on `krill` ([`packages/mini/krill.pegjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/mini/krill.pegjs), compiled to `krill-parser.js`) and turned into Strudel `Pattern` calls by `patternifyAST()` in [`packages/mini/mini.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/mini/mini.mjs):

- Every leaf token in the PEG AST carries character offsets (`location_.start.offset` / `location_.end.offset`).
- When called as `m(str, offset)` (emitted by the transpiler), each element attaches its absolute source span via `.withLoc(start, end)`, storing `{ start, end }` in `hap.context.locations` ([REPL Manual](https://strudel.cc/technical-manual/repl/)).
- `miniAllStrings()` (used by `@strudel/web`) alternatively hooks string reification so plain strings passed to control functions like `note("c3 e3")` are parsed as mini-notation without requiring the transpiler, though raw `"a b".slow(2)` method chaining still requires either the transpiler or `m("a b").slow(2)` ([`@strudel/web` README](https://codeberg.org/uzu/strudel/src/branch/main/packages/web/README.md)).

### 2.3 Transpiler (`@strudel/transpiler`)

[`packages/transpiler/transpiler.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/transpiler/transpiler.mjs) parses user JavaScript with **Acorn** (`ecmaVersion: 2022`, `allowAwaitOutsideFunction: true`, `locations: true`), walks/rewrites the AST with **`estree-walker`**, and regenerates JS with **`escodegen`**.

Built-in AST transforms & plugins:
1. **Mini-notation & custom languages** ([`plugin-mini.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/transpiler/plugin-mini.mjs)):
   - Double-quoted strings (`"c3 e3"`) and untagged template literals (`` `c3 e3` ``) are rewritten to `m('c3 e3', startOffset)` while single-quoted strings (`'sawtooth'`) stay normal JS strings.
   - Collects all leaf character ranges into `meta.miniLocations` (`[from, to][]`).
   - Respects `// mini-off` and `// mini-on` comment directives to opt out of rewriting.
   - Supports registered tagged template languages (`registerLanguage(type, config)`, e.g. `` mondo`...` ``) and `` tidal`...` ``.
2. **Labeled statements** ([`transpiler.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/transpiler/transpiler.mjs#L129-L151)):
   - Rewrites JS labels `foo: expr` into `expr.p('foo')`.
   - Combined with `repl.mjs` (`injectPatternMethods`), this powers Strudel's top-level multi-track syntax:
     - `$: s("bd*4")` — anonymous parallel track (multiple `$:` allowed).
     - `d1: s("bd*4")` / `bass: note("c2")` — named track (re-using a name overwrites it).
     - `_$: ...` or `_bass: ...` or `bass_: ...` — muted track (returns `silence`).
     - `S$: ...` or `Sbass: ...` — soloed track (when any label with length `> 1` starts with `'S'`, only `'S*'` tracks are stacked; [`packages/core/repl.mjs#L280-L292`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/repl.mjs#L280-L292)).
3. **Widgets & sliders** ([`plugin-widgets.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/transpiler/plugin-widgets.mjs)):
   - `slider(val, min, max, step)` → rewritten to `sliderWithID('slider_<argStart>', val, min, max, step)` and recorded in `meta.sliders` and `meta.widgets`.
   - Registered widget methods (e.g. `._pianoroll()`, `._scope()` registered via `registerWidgetType`) → injects deterministic `id` as first argument (`${replId}_widget_${type}_${index}`) and records `{ from, to, index, type, id }` in `meta.widgets`.
4. **Auto-`await` for `samples()`** ([`plugin-sample.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/transpiler/plugin-sample.mjs)):
   - Any bare `samples(...)` call not already wrapped in `await` is rewritten to `await samples(...)` so sample maps load before the pattern begins playing.
5. **Implicit `return` & fallback** ([`transpiler.mjs#L89-L105`](https://codeberg.org/uzu/strudel/src/branch/main/packages/transpiler/transpiler.mjs#L89-L105)):
   - Automatically prepends `return` to the last expression statement (or appends `return silence` if empty / ending in a declaration).

### 2.4 Schedulers (`Cyclist`, `NeoCyclist`, `zyklus`) & Important Breaking API Change

> **⚠️ Critical API Change (`onTrigger` / `defaultOutput` removed):**  
> In `@strudel/core@1.3.0` (`PR #2138`), both `defaultOutput` in `repl()` and `onTrigger` in `Cyclist`/`NeoCyclist` **throw an `Error` if passed** ([`packages/core/repl.mjs#L56-L60`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/repl.mjs#L56-L60), [`packages/core/cyclist.mjs#L23-L27`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/cyclist.mjs#L23-L27)). Always use **`onSchedule(hap, time, cps)`** instead (and `Pattern.prototype.onSchedule(fn, dominant)` rather than deprecated `Pattern.prototype.onTrigger`).

Strudel ships two schedulers in `@strudel/core`:

1. **`Cyclist`** ([`packages/core/cyclist.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/cyclist.mjs), default when `sync: false` or when `SharedWorker` is unavailable):
   - Driven by [`zyklus.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/zyklus.mjs) (`createClock`), a WebAudio lookahead clock (default tick `duration = 0.05s`, `interval = 0.1s`, `overlap = 0.1s`, `minLatency = 0.01s`, plus `Cyclist.latency = 0.1s`).
   - Uses `getTime` (typically `() => getAudioContext().currentTime`) as its hardware audio clock reference.
   - Default tempo is **`cps = 0.5`** (changed from `1` in v1.0.0; `0.5` cycles/sec = 30 CPM = 120 BPM at 4 beats/cycle).
   - Maintains a `{ cycles, seconds }` checkpoint to support mid-tick and patternable `cps` changes (`hap.value.cps`) without drift; re-queries if a speedup occurs mid-tick.
   - Filters queried haps by `hap.hasOnset() || hap.context.processParts` and invokes `onSchedule(hap, targetTime + this.latency, cps)` where `targetTime` is an **absolute `AudioContext` timestamp in seconds**.
   - `scheduler.now()` interpolates the current cycle position smoothly between ticks.

2. **`NeoCyclist`** ([`packages/core/neocyclist.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/neocyclist.mjs) + [`clockworker.js`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/clockworker.js), enabled when `sync: true` and `typeof SharedWorker !== 'undefined'`):
   - Runs the clock inside a `SharedWorker` (`clockworker.js`, `duration = 0.1s`) broadcasting ticks over `BroadcastChannel('strudeltick')` so multiple tabs/windows on the same origin stay phase-locked.
   - Uses `ClockCollator` (`@strudel/pattern`) to maintain a rolling offset between the worker's `performance.now()` clock and each tab's `AudioContext.currentTime`.
   - **Browser note:** `SharedWorker` is unsupported on mobile Chrome/Android, so `repl.mjs` automatically falls back to `Cyclist` ([`repl.mjs#L100-L102`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/repl.mjs#L100-L102)).

### 2.5 `repl()` Lifecycle, `evalScope`, `evaluate`, `setcps`/`setcpm`, `hush`

[`repl(options)`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/repl.mjs#L38-L337) ties together transpilation, evaluation, state management, and scheduling:

- **Options:** `onSchedule`, `getTime`, `transpiler`, `beforeEval`, `afterEval`, `beforeStart`, `onEvalError`, `onToggle`, `editPattern`, `onUpdateState`, `sync`, `setInterval`, `clearInterval`, `id`, `mondo`.
- **Returns:** `{ scheduler, evaluate, start, stop, pause, setCps, setPattern, setCode, toggle, state }`.
- **Evaluation flow (`evaluate(code, autostart = true, shouldHush = true)`):**
  1. Updates `state` (`{ code, pending: true }`) and invokes `onUpdateState(state)`.
  2. Calls `injectPatternMethods()` — attaches `.p()`, `.q()`, `.d1`–`.d9`, `.p1`–`.p9`, `.q1`–`.q9` on `Pattern.prototype`, and registers `all`, `each`, `hush`, `cpm`, `setCps`/`setcps`, `setCpm`/`setcpm` into global scope via [`evalScope()`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/evaluate.mjs#L9-L27).
  3. Runs `await beforeEval?.({ code })` and clears `pPatterns` / `allTransforms` / `eachTransform` if `shouldHush` is true.
  4. Transpiles & runs `code` via `new Function('"use strict";return ((async ()=>{...})())')()` in [`evaluate.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/evaluate.mjs#L29-L54).
  5. Collects labeled tracks (`pPatterns`) honoring solo (`S*`) / mute (`_*` / `*_`), applies `eachTransform` (pre-stack) and `allTransforms` (post-stack), wraps into `stack(...)`, and falls back to `silence` if the result is not a `Pattern`.
  6. Calls `await setPattern(pattern, autostart)` (which optionally transforms via `editPattern?.(pattern)` and swaps `scheduler.pattern` **in-place without resetting the clock** if already started).
  7. Updates `state` (`activeCode`, `pattern`, `miniLocations`, `widgets`, `sliders`, `evalError: undefined`, `pending: false`, `isDirty: code !== activeCode`) and fires `afterEval({ code, pattern, meta })`.
  8. On any error, logs it, keeps the **previously running pattern playing**, sets `state.evalError = err` and `pending: false`, and calls `onEvalError?.(err)`.
- **Global scheduler introspection** ([`packages/core/schedulerState.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/schedulerState.mjs)): `getTime()` (current cycle), `getClockTime()` (`AudioContext.currentTime`), `getCps()`, `getPattern()`, `getScheduleFunc()`, `getIsStarted()`.
- **Tempo helpers:** `setcps(cps)` sets cycles per second directly; `setcpm(cpm)` sets `cps = cpm / 60` (e.g., `setcpm(120/4)` for 120 BPM in 4/4). Note that `hush()` inside REPL code resets `pPatterns` and returns `silence`, whereas `hush()` exported from `@strudel/web` calls `repl.stop()`.

---

## 3. Integration & Embedding Options for a Custom UI

Strudel supports three tiers of integration ([Project Start Guide](https://strudel.cc/technical-manual/project-start/)). Choosing the right tier depends on whether you want a full code editor, a custom DAW/instrument/visual UI, or complete control over audio, state, and bundle size.

### 3.1 Side-by-Side Comparison

| Dimension | (a) `@strudel/web` | (b) `@strudel/repl` & `@strudel/embed` | (c) Direct Low-Level Composition |
|---|---|---|---|
| **Primary source** | [`packages/web/web.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/web/web.mjs) | [`packages/repl/repl-component.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/repl/repl-component.mjs), [`packages/embed/embed.js`](https://codeberg.org/uzu/strudel/src/branch/main/packages/embed/embed.js) | [`examples/minimal-repl`](https://codeberg.org/uzu/strudel/src/branch/main/examples/minimal-repl/main.js), [`examples/codemirror-repl`](https://codeberg.org/uzu/strudel/src/branch/main/examples/codemirror-repl/main.js) |
| **UI included** | None (headless) | Full CodeMirror 6 editor (`<strudel-editor>`) or `strudel.cc` iframe (`<strudel-repl>`) | Completely custom (optionally embed `StrudelMirror` or CM6 extensions selectively) |
| **Setup complexity** | Very low (`initStrudel()`) | Lowest (HTML tag or script) | Moderate (~30–60 lines of bootstrap) |
| **Multi-instance / Isolation** | Singleton module `repl`; pollutes `globalThis` + `window.initStrudel` | `<strudel-repl>` iframe is isolated; `<strudel-editor>` shares `globalThis` (`evalScope`) & `AudioContext` | Full control over `repl()` instances, custom `AudioContext`, lifecycle hooks, and optional code-eval vs pure JS |
| **Default sounds loaded** | `registerSynthSounds()` only (NO samples, NO ZZFX, NO soundfonts) | `@strudel/repl` `prebake()` loads synths, ZZFX, soundfonts & 6 GitHub JSON sample packs; iframe loads `strudel.cc` BunnyCDN banks | You choose exact packs/synths/outputs (including offline/self-hosted assets) |
| **Live visuals & CM6 sync** | Not wired by default (must add `@strudel/draw` manually) | Built into `StrudelMirror` (`<strudel-editor>`) or iframe | Full control via `Drawer`, `onDraw`, `onSchedule`, `meta.miniLocations`, `meta.sliders`, `getAnalyserById` |
| **Version pinning & offline** | Yes (npm or versioned CDN URL) | `@strudel/repl`: yes; `@strudel/embed`: NO (always loads live `strudel.cc`) | Yes, full tree-shaking & offline bundling |
| **Best fit** | Quick custom UIs, interactive web toys, prototyping | Embedding a standard live-coding editor block in docs/blogs | **Recommended for a production custom UI / studio interface** |

### 3.2 Option (a): `@strudel/web` Details & Caveats

- **Exports:** Re-exports `@strudel/core`, `@strudel/webaudio`, `@strudel/transpiler`, `@strudel/mini`, `@strudel/edo`, `@strudel/tonal`, plus `initStrudel`, `defaultPrebake`, `evaluate`, `hush` ([`packages/web/web.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/web/web.mjs)).
- **Distribution:** Built as both ESM (`dist/index.mjs`) and IIFE (`dist/index.js`, global `strudel`) via [`packages/web/vite.config.js`](https://codeberg.org/uzu/strudel/src/branch/main/packages/web/vite.config.js) — works both via `<script src="https://unpkg.com/@strudel/web@1.4.0"></script>` and `npm i @strudel/web`.
- **Initialization:** `const repl = await initStrudel({ prebake: () => samples('github:tidalcycles/dirt-samples'), onUpdateState, onEvalError, ... })` calls `initAudioOnFirstClick()`, enables `miniAllStrings()` (disable with `miniAllStrings: false`), creates a `webaudioRepl({ ...replOptions, transpiler })`, runs `defaultPrebake()`, then awaits your `prebake`.
- **Global vs non-global usage:** `defaultPrebake()` calls `evalScope(...)`, copying all Strudel functions onto `globalThis` (so `note(...).play()` works without imports). If you prefer not to rely on globals in TypeScript/ESM app code, you can import `note`, `s`, `stack`, etc. directly from `@strudel/web` — though `evalScope` still writes to `globalThis` because `evaluate()` executes user strings against global scope ([`packages/core/evaluate.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/evaluate.mjs)).
- **Quote caveat:** In JS code outside `evaluate()`, double quotes are normal JS strings, so `"c3 e3".slow(2)` fails; use `m("c3 e3").slow(2)`, `note("c3 e3").slow(2)`, or `evaluate('note("c3 e3").slow(2)')` ([`@strudel/web` README](https://codeberg.org/uzu/strudel/src/branch/main/packages/web/README.md)).

### 3.3 Option (b): `@strudel/repl` & `@strudel/embed`

- **`@strudel/repl` (`<strudel-editor>`):**
  - Registers custom element `<strudel-editor>` (confusingly *not* `<strudel-repl>`). Mounts a `StrudelMirror` instance in a sibling `<div>` ([`packages/repl/repl-component.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/repl/repl-component.mjs)).
  - Exposes `el.editor` (`StrudelMirror`) with `.evaluate()`, `.stop()`, `.toggle()`, `.setCode(code)`, `.replaceCode(code, from, to)`, `.updateSettings(...)`, `.setTheme(...)`, and dispatches an `'update'` `CustomEvent` whose `detail` is the `repl` `state` object.
  - Runs [`packages/repl/prebake.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/repl/prebake.mjs) automatically, which fetches 6 JSON sample manifests from `raw.githubusercontent.com` plus `aliasBank` and soundfonts.
  - Also has `solo = true` by default (starting one editor stops others via a `start-repl` `CustomEvent` on `document`).
- **`@strudel/embed` (`<strudel-repl>`) & Direct `<iframe>`:**
  - [`packages/embed/embed.js`](https://codeberg.org/uzu/strudel/src/branch/main/packages/embed/embed.js) is only 19 lines: it creates a `600x400` `<iframe>` with `src="https://strudel.cc/#${encodeURIComponent(btoa(code))}"`.
  - **URL hash format:** Long self-contained URLs encode the pattern code in the hash as `encodeURIComponent(btoa(code))` (note: plain `btoa` only accepts Latin-1; UTF-8 strings need UTF-8-safe base64 encoding if generating URLs manually). Short `?id` URLs (e.g. `https://strudel.cc/?xwWRfuCE8TAR`) depend on Strudel's share database, which the docs warn is *"not guaranteed to live forever"* ([Project Start Guide](https://strudel.cc/technical-manual/project-start/)).
  - **Limitation for custom UI:** Cross-origin iframe isolation prevents programmatic control, live parameter binding, audio node access, or custom visual synchronization from the parent page.

### 3.4 Option (c): Direct Lower-Level Composition (Recommended for Custom UI)

Composing the modular packages directly gives full control over UI framework (React, Svelte, Vue, Solid, or vanilla JS), audio graph, sample hosting, and visualization pipeline:

- **Minimal headless stack:** `@strudel/core` + `@strudel/mini` + `@strudel/transpiler` + `@strudel/webaudio` (+ `@strudel/tonal` / `@strudel/edo` for harmony).
- **Add visuals:** `@strudel/draw` (`Drawer`, `drawPianoroll`, `getDrawContext`).
- **Add code editor:** `@strudel/codemirror` (`StrudelMirror` or individual CM6 extensions: `highlightExtension`, `sliderPlugin`, `widgetPlugin`, `flash`, `themes`).
- **Add optional instruments/I/O:** `@strudel/soundfonts`, `@strudel/midi`, `@strudel/osc`, `@strudel/csound`, `@strudel/reference` (for searchable function docs/autocomplete).

Minimal bootstrap pattern (adapted directly from [`examples/minimal-repl/main.js`](https://codeberg.org/uzu/strudel/src/branch/main/examples/minimal-repl/main.js) and [`examples/codemirror-repl/main.js`](https://codeberg.org/uzu/strudel/src/branch/main/examples/codemirror-repl/main.js)):

```js
import { repl, evalScope } from '@strudel/core';
import { transpiler } from '@strudel/transpiler';
import {
  getAudioContext,
  initAudio,
  webaudioOutput,
  registerSynthSounds,
  registerZZFXSounds,
  samples,
} from '@strudel/webaudio';

// 1. Populate evaluation scope once
await evalScope(
  import('@strudel/core'),
  import('@strudel/mini'),
  import('@strudel/tonal'),
  import('@strudel/edo'),
  import('@strudel/webaudio'),
  import('@strudel/draw'),
);
registerSynthSounds();
registerZZFXSounds();

// 2. Create REPL engine wired to WebAudio
const engine = repl({
  onSchedule: webaudioOutput,
  getTime: () => getAudioContext().currentTime,
  transpiler,
  onUpdateState: (state) => { /* sync UI state: started, isDirty, error, sliders, miniLocations */ },
  onEvalError: (err) => { /* display syntax/runtime diagnostics */ },
});

// 3. Inside a user gesture (click/keydown): unlock AudioContext & load worklets
async function startPlayback(code) {
  const ctx = getAudioContext();
  if (ctx.state === 'suspended') await ctx.resume();
  await initAudio();
  await engine.evaluate(code);
}
```

---

## 4. Audio Engine & Sound Sources

### 4.1 `superdough` & `@strudel/webaudio` Architecture

[`superdough`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs) is a standalone WebAudio synth/sampler engine with zero dependency on `@strudel/core` ([`superdough` README](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/README.md)). `@strudel/webaudio` bridges Strudel `Hap`s to `superdough` via `webaudioOutput(hap, t, cps)` (`hapDuration = hap.duration / cps`, [`packages/webaudio/webaudio.mjs#L36-L39`](https://codeberg.org/uzu/strudel/src/branch/main/packages/webaudio/webaudio.mjs#L36-L39)).

Key architectural features:
- **Per-event signal chain** ([Audio Effects Docs](https://strudel.cc/learn/effects/), [`superdough.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs)):
  `Source (sample/synth + detune/penv/vib)` → `Phase Vocoder (stretch)` → `Gain + Main ADSR` → `LPF / HPF / BPF (12db, ladder, 24db + filter envelopes)` → `Vowel` → `Coarse` → `Crush` → `Shape` → `Distort` → `Tremolo` → `Compressor` → `Pan` → `Phaser` → `Postgain` → split to `Dry` / `Delay send` / `Reverb send` / `Bus send` / `AnalyserNode`.
  - Standard chained controls are single-use per event (later `.lpf()` overrides earlier `.lpf()`), **except** the newer `.FX(fx1, fx2, ...)` API ([`packages/pattern/misc.mjs#L108-L114`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/misc.mjs#L108-L114), [`superdough.mjs#L750-L931`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs#L750-L931)) which builds ordered multi-stage per-voice FX chains.
- **Orbits & Multichannel Routing** ([`superdoughoutput.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdoughoutput.mjs)):
  - Global effects (`delay`, `room` convolution reverb, `djf` DJ filter, `duckorbit` sidechain ducking) live on shared `Orbit` buses (default `orbit = 1`).
  - `SuperdoughOutput` routes orbits through a `ChannelMergerNode` and `destinationGain` to `audioContext.destination`. Enabling `setMultiChannelOrbits(true)` maps orbit `i` to stereo channel pairs `(2i-1, 2i)` for multi-channel audio interfaces / DAW routing.
- **Polyphony & Node Pooling:** `DEFAULT_MAX_POLYPHONY = 128` (configurable via `setMaxPolyphony(n)`), FIFO voice stealing when exceeded, and internal WebAudio node pooling ([`nodePools.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/nodePools.mjs)).
- **Sound Registry:** `soundMap` is a `nanostores` `map()` ([`superdough.mjs#L59-L64`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs#L59-L64)). Custom UIs can subscribe directly to `soundMap.subscribe(...)` to build live sound/sample browsers, and register custom WebAudio instruments with `registerSound(name, (time, value, onended) => ({ node, stop }), metadata)` ([Sounds Technical Manual](https://strudel.cc/technical-manual/sounds/)).
- **Audio Device Selection:** `getAudioDevices()` enumerates `audiooutput` devices; `initAudio({ audioDeviceName })` calls `audioCtx.setSinkId(id)` where supported ([`superdough.mjs#L179-L301`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs#L179-L301)).
- **Offline WAV Rendering:** `@strudel/webaudio` exports `renderPatternAudio(pattern, cps, begin, end, sampleRate, maxPolyphony, multiChannelOrbits, downloadName)` using `OfflineAudioContext` (chunked rendering on Chromium/Safari; whole-buffer fallback on Firefox because Firefox lacks `OfflineAudioContext.prototype.suspend`; [`packages/webaudio/webaudio.mjs#L41-L183`](https://codeberg.org/uzu/strudel/src/branch/main/packages/webaudio/webaudio.mjs#L41-L183)).

### 4.2 WebAudio Context & Unlocking Gotcha

- `getAudioContext()` lazily creates a singleton `AudioContext`; `setAudioContext(ctx)` swaps it (closing the old one and clearing the node pool, [`audioContext.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/audioContext.mjs)).
- `initAudioOnFirstClick(options)` registers a one-shot `document` `mousedown` listener that calls `initAudio(options)` ([`superdough.mjs#L318-L329`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs#L318-L329)). Note that `mousedown` will not fire if the user triggers playback purely via keyboard (`Ctrl+Enter`) or touch-only gestures without triggering mouse events.
- **⚠️ Upstream bug to work around in your custom UI:** Line 302 of [`packages/superdough/superdough.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs#L302-L304) writes:
  ```js
  if ((!audioCtx) instanceof OfflineAudioContext) {
    await audioCtx.resume();
  }
  ```
  Because `!audioCtx` evaluates to `false` before `instanceof`, `audioCtx.resume()` is skipped inside `initAudio()`. **Always call `await getAudioContext().resume()` explicitly inside your UI's play/evaluate gesture handler** (as done in [`examples/minimal-repl/main.js#L20`](https://codeberg.org/uzu/strudel/src/branch/main/examples/minimal-repl/main.js#L20)).

### 4.3 Built-In Synths & AudioWorklet Processors

- **Registered by `registerSynthSounds()`** ([`packages/superdough/synth.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/synth.mjs), [`helpers.mjs#L7`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/helpers.mjs#L7)):
  - Waveforms: `triangle` (`tri`), `square` (`sqr`), `sawtooth` (`saw`), `sine` (`sin`), `user` (custom additive via `partials`/`phases`), `one` (DC/unit). Default sound when only `note` is specified is `triangle`.
  - Specialized synths: `supersaw` (stereo unison PolyBLEP sawtooth), `pulse` (variable PWM), `sbd` (synthesized bass drum), `goabd` (Goa bass drum), `bytebeat` (bytebeat expression synth), `bus` (bus source).
  - Noises: `white`, `pink`, `brown`, `blue`, `crackle` (`density` param).
  - Modulation: 8-operator matrix FM (`fm`/`fm2`..`fm8`, `fm13`, `fmh`, `fmattack`/`fmdecay`/`fmsustain`/`fmenv`), vibrato (`vib`/`vibmod`), additive harmonics (`partials`/`phases`), pitch/filter/amplitude envelopes ([Synths Docs](https://strudel.cc/learn/synths/)).
- **Registered by `registerZZFXSounds()`** ([`packages/superdough/zzfx.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/zzfx.mjs)): `zzfx`, `z_sine`, `z_sawtooth`, `z_triangle`, `z_square`, `z_tan`, `z_noise`.
- **Wavetables:** Any sample whose key starts with `wt_` auto-loops as a single-cycle wavetable ([`wavetable.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/wavetable.mjs), [Synths Docs](https://strudel.cc/learn/synths/)).
- **15 AudioWorklet processors** in [`packages/superdough/worklets.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/worklets.mjs): `lfo-processor`, `coarse-processor`, `crush-processor`, `shape-processor`, `djf-processor`, `ladder-processor`, `distort-processor`, `supersaw-oscillator`, `phase-vocoder-processor`, `pulse-oscillator`, `byte-beat-processor`, `goabd-freq-env-processor`, `envelope-processor`, `wavetable-oscillator-processor`, `transient-processor`. Custom worklets can be registered via `registerWorklet(url)` before `initAudio()`.

### 4.4 Sample Loading & `strudel.json` Format

[`packages/superdough/sampler.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/sampler.mjs) implements lazy-loaded sample playback (maps load at startup; individual audio files fetch & decode on first trigger and are cached in `loadCache` / `bufferCache`):

- **Direct map object:** `samples({ bd: 'bd/kick.wav', sd: ['sd/1.wav', 'sd/2.wav'], moog: { g2: 'moog/G2.wav', g3: 'moog/G3.wav' } }, baseUrl)` — supports single files, arrays (indexed by `n` / `:0`), and note-keyed pitched maps (auto-selects closest sample and transposes via `playbackRate`).
- **`strudel.json` manifest:** Same JSON structure with optional `"_base": "https://.../"` prefix ([Samples Docs](https://strudel.cc/learn/samples/)).
- **Built-in URL shorthand resolvers** ([`sampler.mjs#L144-L241`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/sampler.mjs#L144-L241)):
  - `github:<user>/<repo>/<branch>` → `https://raw.githubusercontent.com/<user>/<repo>/<branch>/strudel.json` (`repo` defaults to `samples`, `branch` to `main`).
  - `bubo:<repo>` → `github:Bubobubobubobubo/dough-<repo>`.
  - `shabda:<words>` / `shabda/speech/<lang>/<gender>:<words>` → `https://shabda.ndre.gr/...` (Freesound / TTS).
  - `local:` → `http://localhost:5432` (paired with `npx @strudel/sampler`).
  - **Custom prefix hook:** `registerSamplesPrefix(prefix, async (url) => [json, base])` allows a custom UI to support custom schemes (e.g. `app://`, IndexedDB, or OPFS local sample libraries).
- **Bank aliases:** `bank("RolandTR808")` prefixes `s` with `RolandTR808_`; `aliasBank(urlOrMap)` and `soundAlias(orig, alias)` add aliases (e.g. `tr808` → `RolandTR808`).
- **Default sample hosts differ by package:**
  - `strudel.cc` website ([`website/src/repl/prebake.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/website/src/repl/prebake.mjs)): loads from BunnyCDN `https://strudel.b-cdn.net/` (`piano.json`, `vcsl.json`, `tidal-drum-machines.json`, `uzu-drumkit.json`, `uzu-wavetables.json`, `mridangam.json`, curated `Dirt-Samples`, and `tidal-drum-machines-alias.json`) plus IndexedDB user imports (`registerSamplesFromDB`).
  - `@strudel/repl` ([`packages/repl/prebake.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/repl/prebake.mjs)): loads from `raw.githubusercontent.com/felixroos/dough-samples/main/...`, `raw.githubusercontent.com/tidalcycles/uzu-drumkit/main/strudel.json`, and `raw.githubusercontent.com/todepond/samples/main/tidal-drum-machines-alias.json`.
  - `@strudel/web`: loads **no** samples by default.
- **Lazy-loading caveat:** Because audio buffers decode lazily on first trigger, if `ac.currentTime > t` by the time fetch+decode finishes, the first hit is dropped with `[sampler] loading sound ... took too long` ([`sampler.mjs#L326-L330`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/sampler.mjs#L326-L330)). A custom UI can preload frequently used samples ahead of time using `loadBuffer(url, getAudioContext())`.

### 4.5 Soundfonts & External Outputs / Inputs

- **Soundfonts (`@strudel/soundfonts`):**
  - `registerSoundfonts()` registers 128+ General MIDI `gm_*` instruments lazily fetched as JS files from `https://felixroos.github.io/webaudiofontdata/sound/<name>.js` (customizable via `setSoundfontUrl(baseUrl)` for self-hosting; [`fontloader.mjs#L14-L35`](https://codeberg.org/uzu/strudel/src/branch/main/packages/soundfonts/fontloader.mjs#L14-L35)). Note: `loadFont()` parses those `.js` files with `new Function(...)`, which requires `unsafe-eval` if CSP is enabled.
  - `loadSoundfont(url)` + `.soundfont(sf, presetIndex)` loads `.sf2` files via `sfumato` ([`sfumato.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/soundfonts/sfumato.mjs)).
- **MIDI (`@strudel/midi`):** Built on `webmidi` (`navigator.requestMIDIAccess`, `sysex: true`). Supports `.midi(port, options)`, `.midichan()`, `.ccn()`/`.ccv()`, `.midimap()`, MIDI clock sync, and live inputs `await midin(port)` (returns `cc(num, ch)` signal) and `await midikeys(port)` ([MIDI/OSC Docs](https://strudel.cc/learn/input-output/), [`packages/midi/midi.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/midi/midi.mjs)).
- **OSC / SuperDirt / StrudelDirt (`@strudel/osc`):** Connects to a local WebSocket-to-UDP OSC bridge at `ws://localhost:8080` (`pnpm run osc` / [`packages/osc/server.js`](https://codeberg.org/uzu/strudel/src/branch/main/packages/osc/server.js)) and sends `/dirt/play` bundles with `ClockBridge`-aligned timestamps ([`packages/osc/osc.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/osc/osc.mjs)).
- **Csound (`@strudel/csound`):** Experimental `@csound/browser` WASM integration sharing Strudel's `AudioContext`; supports `loadOrc(url)`, `loadCsound`, `.csound(instr)`, `.csoundm(instr)` (only `p1`–`p5` / `p6` parameters supported; standard SuperDough audio FX do not apply; [Csound Docs](https://strudel.cc/learn/csound/), [`packages/csound/index.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/csound/index.mjs)).
- **Other I/O:** WebSerial (`@strudel/serial`), MQTT (`@strudel/mqtt`), WebSocket (`@strudel/websocket`), Hydra video synth (`@strudel/hydra`), Gamepad (`@strudel/gamepad`), DeviceMotion (`@strudel/motion`), and the experimental single-C-file WASM audio engine `dough` (`@strudel/dough`, [`dough.strudel.cc`](https://dough.strudel.cc/)).

---

## 5. UI Synchronization, Live Feedback & Interactive Controls

### 5.1 Connecting Pattern Execution to UI Visuals

Strudel decouples **audio scheduling** (100ms lookahead ticks in `Cyclist`) from **visual rendering** (60fps `requestAnimationFrame` synchronized to `scheduler.now()`). A custom UI has four complementary hooks:

1. **Event-level hooks (`onSchedule` / `onTriggerTime`):**
   - `repl({ onSchedule: (hap, time, cps) => { ... } })` receives every scheduled `Hap` with its exact `AudioContext` target time `t` (typically ~100ms ahead of audible playback).
   - Per-pattern hooks: `pat.onSchedule((hap, t, cps) => ..., dominant = false)` runs alongside default WebAudio output when `dominant` is `false`, or replaces it when `dominant` is `true` (default; [`packages/pattern/pattern.mjs#L809-L824`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/pattern.mjs#L809-L824), [`packages/core/repl.mjs#L339-L352`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/repl.mjs#L339-L352)).
   - `pat.onTriggerTime(fn)` schedules a `setTimeout` aligned to audible onset (`(targetTime - getClockTime()) * 1000`), useful for non-audio UI triggers ([`packages/core/index.mjs#L39-L46`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/index.mjs#L39-L46)).
2. **Frame-synchronized `Drawer` & `Framer` (`@strudel/draw`):**
   - [`Drawer(onDraw, drawTime)`](https://codeberg.org/uzu/strudel/src/branch/main/packages/draw/draw.mjs#L136-L204) queries `scheduler.pattern.queryArc(...)` inside `requestAnimationFrame`, maintaining a rolling `visibleHaps` window spanning `[now - lookbehind, now + lookahead]`.
   - On every frame it calls `onDraw(visibleHaps, currentCycleTime, drawer, painters)`. Filtering `visibleHaps.filter(h => h.isActive(time))` yields the exact set of currently sounding events — ideal for custom step-sequencer playheads, pad LEDs, piano keyboards, or canvas visualizers.
   - `drawer.invalidate(scheduler)` flushes future haps and re-queries whenever code is re-evaluated so visualizers reflect edits immediately.
3. **Built-in Canvas Visualizers (`@strudel/draw` + `@strudel/webaudio`):**
   - `getDrawContext(id)` creates/reuses a full-viewport `position: fixed; pointer-events: none` `<canvas>` behind the UI ([`draw.mjs#L9-L30`](https://codeberg.org/uzu/strudel/src/branch/main/packages/draw/draw.mjs#L9-L30)); `cleanupDraw(clearScreen, id)` clears it and cancels active `requestAnimationFrame` loops.
   - **Pattern-driven visuals:**
     - `pianoroll(opts)` uses `Pattern.prototype.draw()` (separate `rAF` loop per call; does not reflect downstream transforms).
     - `punchcard(opts)` and `wordfall(opts)` use `Pattern.prototype.onPaint(painter)` (collected via `pattern.getPainters()` and executed inside `Drawer` — more efficient because they reuse the same queried `Hap` stream as highlighting and reflect downstream transforms like `.color()`; [Visual Feedback Docs](https://strudel.cc/learn/visual-feedback/), [`pianoroll.mjs#L289-L315`](https://codeberg.org/uzu/strudel/src/branch/main/packages/draw/pianoroll.mjs#L289-L315)).
     - `spiral(opts)`, `pitchwheel(opts)`, `print(opts)`, `animate(opts)`.
   - **Audio-driven visuals:** `scope(opts)` / `tscope()`, `fscope(opts)`, `spectrum(opts)` call `.analyze(id)` (which taps a `WebAudio` `AnalyserNode` in `superdough` after `postgain`, [`superdough.mjs#L380-L407`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs#L380-L407), [`scope.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/webaudio/scope.mjs), [`spectrum.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/webaudio/spectrum.mjs)). Custom UIs can read real-time PCM/FFT arrays directly via `getAnalyserById(id, fftSize)` and `getAnalyzerData('time' | 'frequency', id)` — e.g. for VU meters, waveforms, or spectrum bars.
4. **CodeMirror 6 Highlighting & `markcss` (`@strudel/codemirror`):**
   - [`packages/codemirror/highlight.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/codemirror/highlight.mjs) defines `highlightExtension` (`[miniLocations, visibleMiniLocations, miniLocationHighlights]`).
   - On eval: `updateMiniLocations(view, meta.miniLocations)` registers invisible `Decoration.mark` anchors keyed by `"start:end"` so CodeMirror automatically remaps their positions as the user types!
   - Every `Drawer` frame: `highlightMiniLocations(view, time, activeHaps)` looks up `hap.context.locations` (`{ start, end }`) against those anchors and renders `hap.value?.markcss || outline: solid 2px ${hap.value?.color ?? 'var(--foreground)'}`.
   - If you build a custom editor (Monaco, textarea overlay, or custom CM6 setup), you can consume the exact same `meta.miniLocations` + `hap.context.locations` data directly.

### 5.2 Built-In Widgets & Glitch-Free Live Parameter Control

Understanding how Strudel's own `slider()` works reveals the **best mechanism for driving Strudel from a custom UI (knobs, faders, XY pads, step toggles, DAW automation) with zero re-evaluation glitches**:

1. **How `slider()` works internally** ([`plugin-widgets.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/transpiler/plugin-widgets.mjs#L36-L84), [`codemirror/slider.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/codemirror/slider.mjs)):
   - Transpiler converts `slider(0.5, 0, 1, 0.01)` → `sliderWithID('slider_<offset>', 0.5, 0, 1, 0.01)` and emits `{ from, to, value, min, max, step, type: 'slider' }` in `meta.sliders`.
   - `sliderWithID(id, value, min, max)` sets `sliderValues[id] = value` and returns **`ref(() => sliderValues[id])`**.
   - Dragging the CM6 `<input type="range">` edits the source text in place *and* fires `window.postMessage({ type: 'cm-slider', value: Number(next), id })`, which mutates `sliderValues[id]` **without re-evaluating the script**.
2. **Inline Block Widgets (`registerWidget`):**
   - [`packages/codemirror/widget.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/codemirror/widget.mjs) provides `registerWidget(type, (id, options, pat) => pat)`: it calls `registerWidgetType(type)` in the transpiler and attaches `Pattern.prototype[type]`. Built-in inline widgets: `_pianoroll`, `_punchcard`, `_spiral`, `_scope`, `_pitchwheel`, `_spectrum`, `_print`.
   - `widgetElements[id]` maps deterministic widget IDs to DOM nodes rendered by CodeMirror's `BlockWidget` (`Decoration.widget({ block: true })`).
3. **Patterns for Glitch-Free Parameter Control in a Custom UI:**
   - **Approach 1 — `ref(accessor)` (Recommended for UI knobs/faders/mute buttons):**  
     [`ref(accessor)`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/misc.mjs#L21-L24) (`pure(1).withValue(() => reify(accessor())).innerJoin()`) calls `accessor()` lazily at every scheduler query tick (~50–100ms):
     ```js
     // Expose your reactive UI store in evalScope:
     const uiParams = new Map([['cutoff', 800], ['gain', 0.8]]);
     await evalScope({
       ui: (name, fallback = 0) => ref(() => uiParams.get(name) ?? fallback),
     });
     // In Strudel pattern code:
     // note("c2 eb2 g2 bb2").s("sawtooth").lpf(ui('cutoff', 800))
     // Moving a UI knob simply calls uiParams.set('cutoff', 2400) — instant, zero re-eval!
     ```
     Because `ref` wraps `reify(accessor())`, `accessor()` can even return a **whole `Pattern`**, mini-notation string, or number — enabling glitch-free live switching of clips/patterns/mutes via UI state!
   - **Approach 2 — Continuous `signal()`:**  
     `signal((t, controls) => uiParams.get('cutoff'))` ([`packages/pattern/signal.mjs#L36-L39`](https://codeberg.org/uzu/strudel/src/branch/main/packages/pattern/signal.mjs#L36-L39)) creates a continuous pattern (`whole = undefined`), which is ideal when combining with `.range(min, max)` or `.segment(n)` without introducing cycle-boundary `whole` structure of its own.
   - **Approach 3 — Sync with `meta.sliders`:**  
     If users write standard `slider(val, min, max, step)` in code, read `state.sliders` after eval to render external hardware-style sliders/knobs in your UI, and dispatch `window.postMessage({ type: 'cm-slider', id: 'slider_' + s.from, value })` (or update `sliderValues` directly).
   - **Approach 4 — `register()` & `createParams()`:**  
     Register custom domain-specific pattern functions (`register('myFx', fn)`) or custom control parameters (`createParams('x', 'y')` / `registerControl('foo')`) to pass UI-driven metadata into `Hap.value`.
   - **Important audio nuance (per-onset vs continuous):** As documented in [Audio Effects — Continuous Changes](https://strudel.cc/learn/effects/), control parameters like `lpf` or `gain` are sampled when each `Hap` triggers (onset), not continuously mid-note. Continuous intra-note modulation uses WebAudio modulators (`lpenv`, `penv`, `tremolo`, `phaser`, `vib`, `duckorbit`, or `lfo`/`env` modulators in `superdough`). To sweep a long sustained tone smoothly from a UI knob without re-triggering, either re-segment (`.seg(16)`) or attach a custom AudioNode / global orbit parameter in WebAudio.

### 5.3 Error Handling, Hot-Swapping & Playback State Inspection

- **Seamless hot-swapping:** Calling `engine.evaluate(newCode)` while playing runs transpilation and evaluation asynchronously; only on success does it call `scheduler.setPattern(newPattern, autostart)`. `Cyclist.setPattern` simply swaps `this.pattern = pat` ([`cyclist.mjs#L189-L194`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/cyclist.mjs#L189-L194)), preserving the running clock, cycle count, and beat phase with latency bounded by `minLatency`–`interval + minLatency` (~50–150ms).
- **Resilient error handling:**
  - Syntax errors (Acorn), mini-notation parse errors (Peggy), or runtime evaluation errors are caught in `repl.mjs`'s `evaluate()`, leaving the previous pattern playing undisturbed, setting `state.evalError`, and calling `onEvalError(err)`.
  - Runtime query errors inside scheduler ticks are caught in `Cyclist` (`errorLogger(e); onError?.(e)`) without crashing the clock loop ([`cyclist.mjs#L141-L144`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/cyclist.mjs#L141-L144)).
- **Inspecting live state for UI indicators:**
  - `onUpdateState(state)` provides `{ code, activeCode, isDirty, pattern, miniLocations, widgets, sliders, pending, started, evalError, schedulerError, error }`.
  - `onToggle(started)` fires whenever playback starts, pauses, or stops.
  - Real-time transport readout (e.g., beat/cycle counter, BPM/CPM): read `engine.scheduler.now()` (fractional cycle), `engine.scheduler.cps` (`BPM = cps * 60 * beatsPerCycle`), and `engine.scheduler.started` on `requestAnimationFrame` (or via `getTime()`, `getCps()`, `getIsStarted()`).
  - Global console/event logs: subscribe to Strudel's logger events (`@strudel/pattern/logger.mjs` dispatches `'strudel.log'` / console logs; used by `strudel.cc`'s console panel).

---

## 6. Bundling, Browser Requirements & Gotchas

### 6.1 ESM-Only & Bundler Setup (Vite Recommended)

- **Pure ESM:** All `@strudel/*` packages set `"type": "module"` and build ES modules targeting `esnext`; CommonJS builds were removed in v1.1.0 ([v1.1.0 Release Notes](https://strudel.cc/blog/), [`packages/core/package.json`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/package.json)). Use **Vite** (the monorepo uses Vite 6) or another modern ESM bundler.
- **AudioWorklet bundling (`vite-plugin-bundle-audioworklet`):**
  - `superdough` imports its worklet processors via `import workletsUrl from './worklets.mjs?audioworklet'`.
  - When published to npm, `superdough`'s build runs [`vite-plugin-bundle-audioworklet`](https://codeberg.org/uzu/strudel/src/branch/main/packages/vite-plugin-bundle-audioworklet/vite-plugin-bundle-audioworklet.js), which compiles `worklets.mjs` into an IIFE and inlines it as a `data:text/javascript;base64,...` string!
  - Therefore, **consumers installing `superdough` or `@strudel/webaudio` from npm do NOT need `vite-plugin-bundle-audioworklet` or manual worklet static file copying** — it is only required if compiling `superdough` or `@strudel/kabelsalat` directly from unbuilt monorepo source.
- **Worker asset bundling (`NeoCyclist`):** [`packages/core/neocyclist.mjs#L40`](https://codeberg.org/uzu/strudel/src/branch/main/packages/core/neocyclist.mjs#L40) instantiates `new SharedWorker(new URL('./clockworker.js', import.meta.url))`. Vite handles `new URL(..., import.meta.url)` automatically, but verify your bundler preserves `clockworker.js` if you enable `sync: true`.

### 6.2 Browser APIs, Security Context, CSP, CORS & `SharedArrayBuffer`

- **Secure Context (HTTPS or `localhost`):** `AudioWorklet` (`audioCtx.audioWorklet.addModule(...)`) and WebMIDI (`navigator.requestMIDIAccess`) require a secure context (`https://` or `http://localhost`). Serving over plain LAN `http://192.168.x.x` will break AudioWorklet effects (`initAudio` catches and logs `could not load AudioWorklet effects`, disabling `supersaw`, `pulse`, `ladder`, `distort`, `crush`, `coarse`, `shape`, `djf`, `stretch`, `lfo`, etc.; [`superdough.mjs#L309-L314`](https://codeberg.org/uzu/strudel/src/branch/main/packages/superdough/superdough.mjs#L309-L314)).
- **Content Security Policy (CSP) gotchas:**
  - Strudel's `evaluate.mjs` uses `Function(...)` to evaluate user pattern code, and `@strudel/soundfonts`'s `fontloader.mjs` uses `new Function(...)` to parse WebAudioFont JS files — requiring `'unsafe-eval'` in `script-src` if you use code evaluation or WebAudioFont soundfonts.
  - `superdough`'s inlined AudioWorklet uses a `data:text/javascript;base64,...` URL — ensure CSP `script-src` / `worker-src` permits `data:` if you enforce strict CSP.
- **`SharedArrayBuffer` & COOP/COEP headers:**
  - Standard `superdough` does **NOT** use `SharedArrayBuffer` and does **NOT** require `COOP`/`COEP` headers.
  - Those headers (`Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`) appear in [`website/astro.config.mjs#L147-L155`](https://codeberg.org/uzu/strudel/src/branch/main/website/astro.config.mjs#L147-L155) **specifically for the experimental C/WASM `dough` engine** (`@strudel/dough`), which uses shared memory. Note that `COEP: require-corp` would break cross-origin sample fetches lacking `Cross-Origin-Resource-Policy` headers, which is why Strudel uses `credentialless`.
- **Browser quirks verified in primary sources:**
  - `coarse` effect: docs warn *"Caution: This effect seems to only work in chromium based browsers"* ([Audio Effects Docs](https://strudel.cc/learn/effects/)).
  - `OfflineAudioContext.suspend`: unsupported on Firefox (`renderPatternAudio` falls back to whole-buffer rendering, [`webaudio.mjs#L67-L72`](https://codeberg.org/uzu/strudel/src/branch/main/packages/webaudio/webaudio.mjs#L67-L72)).
  - `SharedWorker` (`NeoCyclist` multi-tab sync): unsupported on mobile Chrome (`repl.mjs` falls back to `Cyclist`).
  - Background tab throttling: browsers throttle `requestAnimationFrame` to ≤1fps and clamp `setInterval` in inactive tabs; `Drawer` caps query catch-up to `0.1` cycles per frame (`draw.mjs#L64, L158`).
- **CORS & External CDN Dependencies:**
  - All remote sample audio files and `strudel.json` manifests are loaded via `fetch()`, so remote servers **must send valid CORS headers** (`Access-Control-Allow-Origin`).
  - Default external domains used by `strudel.cc` / `@strudel/repl` / `@strudel/soundfonts` (confirmed in [`website/astro.config.mjs#L68-L77`](https://codeberg.org/uzu/strudel/src/branch/main/website/astro.config.mjs#L68-L77), [`website/src/repl/prebake.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/website/src/repl/prebake.mjs), [`packages/repl/prebake.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/repl/prebake.mjs), [`packages/soundfonts/fontloader.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/packages/soundfonts/fontloader.mjs)):
    - `https://strudel.b-cdn.net/*` (`strudel.cc` default samples)
    - `https://raw.githubusercontent.com/*` (`@strudel/repl` defaults & `github:` shortcut)
    - `https://felixroos.github.io/webaudiofontdata/sound/*` (`@strudel/soundfonts` default GM bank)
    - `https://cdn.freesound.org/*` / `https://shabda.ndre.gr/*` (`shabda:` shortcut)
  - **Offline / self-hosted setup:** Do not rely on third-party GitHub/BunnyCDN URLs if you want reliable offline operation. Host your own `strudel.json` + audio files on your origin (or cache them via Service Worker / Workbox `CacheFirst` as in [`website/astro.config.mjs`](https://codeberg.org/uzu/strudel/src/branch/main/website/astro.config.mjs) and [Offline Docs](https://strudel.cc/learn/pwa/)), and call `setSoundfontUrl('/soundfonts')` if self-hosting GM soundfonts.
  - **HTTP caching of `strudel.json`:** Browsers aggressively cache `strudel.json`; append a query string (e.g. `?v=2`) when iterating on sample manifests ([Samples Docs](https://strudel.cc/learn/samples/)).
- **SSR / Node Gotchas:**
  - Importing `@strudel/soundfonts` statically fails in SSR/Node (`window is not defined` inside `soundfont2`); always dynamically `import('@strudel/soundfonts')` on the client ([`website/src/repl/prebake.mjs#L21-L24`](https://codeberg.org/uzu/strudel/src/branch/main/website/src/repl/prebake.mjs#L21-L24)).
  - `evalScope()` writes directly to `globalThis`; guard browser-only initialization (`initAudio`, `getDrawContext`, `StrudelMirror`) behind `typeof window !== 'undefined'`.

---

## 7. Design Recommendations for a Custom Strudel UI

1. **Use Direct Lower-Level Composition (`@strudel/core` + `@strudel/mini` + `@strudel/transpiler` + `@strudel/webaudio` + `@strudel/draw` + `@strudel/tonal`):** Avoid `@strudel/embed` (no programmatic control) and be cautious with `@strudel/web` (singleton `repl`, minimal `prebake`) if you need full UI ownership, custom transport, multi-panel visualizations, or custom audio routing.
2. **Use `onSchedule` (never `onTrigger` or `defaultOutput`)** and explicitly call `await getAudioContext().resume()` before `await initAudio()` inside a user gesture handler to work around the `initAudio` line-302 resume bug.
3. **Bridge UI controls to live patterns via `ref()` / `signal()`:** Expose a clean reactive parameter API in `evalScope` (backed by `ref(() => store.get(id))`) and/or reflect `state.sliders` from the transpiler so knobs, faders, mutes, and XY pads modulate live music with zero re-evaluation glitches.
4. **Drive visuals from `Drawer` + `getAnalyzerData` + `soundMap`:**
   - Use `Drawer` (`@strudel/draw`) for frame-accurate playheads, active-step highlights, and pianorolls/punchcards.
   - Use `getAnalyserById` / `getAnalyzerData` (`superdough`) for real-time audio meters, scopes, and spectrums.
   - Subscribe to `soundMap` (`nanostores`) for a live sound/sample/synth browser, and optionally import `@strudel/reference` to power searchable docs and autocomplete.
5. **Plan for AGPL-3.0-or-later compliance & naming early:** Ensure the project license, source distribution plan, UI copyright attribution, and final project name align with Strudel's [`LICENSE`](https://codeberg.org/uzu/strudel/src/branch/main/LICENSE) and [FAQ](https://strudel.cc/learn/faq/).

---

## 8. Items Not Directly Verified / Open Questions

- **Exact browser AudioWorklet `data:` URL behavior under strict CSP / older Safari:** `vite-plugin-bundle-audioworklet` inlines `worklets.mjs` as `data:text/javascript;base64,...`, which works in modern browsers on `strudel.cc`, but live cross-browser testing (especially Safari/iOS and strict CSP deployments) was not executed in a browser during this research.
- **Exact bundle sizes of individual npm packages:** Not measured via a test Vite production build yet; `@strudel/repl` bundles CodeMirror 6 + Hydra + Soundfonts + WebAudio, whereas direct composition lets you tree-shake unused modules.
- **Upstream `dough` (C/WASM) timeline:** `@strudel/dough` (`v1.4.0`) is currently `private: true` in the monorepo and marked *"still in development, so expect rough edges"* on [`dough.strudel.cc`](https://dough.strudel.cc/); plan around `superdough` as the stable production engine.
