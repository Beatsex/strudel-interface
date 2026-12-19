# Gestimmte Drum-Kanäle und direkter Doppelklick – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Doppelklick auf einen Clip öffnet sofort den passenden Editor, und jeder Drum-Kanal lässt sich im Piano Roll mit Tonhöhe und Länge pro Schlag bearbeiten.

**Architecture:** `DrumLane` bekommt optionale Maps `pitch` und `length` pro Schritt (wie `chance`). Gestimmte Kanäle werden als eigene Schicht `s("…").note("…")` übersetzt, mit identischer Form beider Strings. Das vorhandene Piano Roll arbeitet über eine Notenliste plus Setter und kann so Clip-Noten oder Kanal-Noten bearbeiten. `openClipEditor` wandelt Pattern-Clips still ins Raster, wenn das verlustfrei geht.

**Tech Stack:** React 19, TypeScript, Zustand, Vitest, `@strudel/mini` (`m(src).queryArc`), superdough (Sample-Transposition relativ zu MIDI 36 = `c2`).

**Spec:** `docs/superpowers/specs/2026-12-19-tuned-drum-lanes-design.md`

## Global Constraints

- Ein Kanal ohne `pitch`/`length`-Einträge erzeugt exakt denselben Mini-Notation-String wie heute (bestehende Tests bleiben grün, ohne Anpassung).
- Sample-Grundton ist `c2`; Schritte ohne Eintrag in `pitch` spielen `c2`.
- `length` wird nur gespeichert, wenn ≠ 1.
- Hat ein Kanal mindestens eine Länge ≠ 1, bekommt seine Schicht `.clip(1)`.
- Keine Migration gespeicherter Projekte; alle neuen Felder sind optional.
- Kein Umwandeln, das Musik verliert, ohne ausdrücklichen Klick auf „Trotzdem umwandeln“.
- UI-Texte englisch wie im Rest der App; Hinweistext: `This clip has rhythms the 16-step grid can't show exactly. Converting rounds them.` Button: `Convert anyway`.
- Kanal-Piano-Roll: Velocity-Leiste ausgeblendet.

## Review Focus

1. Schritt im Step Sequencer löschen und wieder setzen → er spielt wieder `c2` mit Länge 1, keine „Geister“-Tonhöhe (Test in Task 1: `withoutStep`).
2. Umschalten 8↔16 Schritte → Tonhöhen wandern mit ihren Schlägen, Längen skalieren mit (Test in Task 1: `remapLaneSteps`).
3. Gestimmter Kanal mit mehreren gleichen Schlägen hintereinander → `s`- und `note`-String haben dieselbe Form; kein `bd!3` gegen `c2 c2 c2` (Test in Task 1).
4. Zwei Noten auf demselben Schritt im Kanal-Piano-Roll (verschoben/gemalt) → der Kanal speichert genau einen Schlag, die höhere Tonhöhe gewinnt (Test in Task 3: `notesToLane`).
5. Clip mit `<…>`-Wechsel über mehrere Takte → gilt als nicht verlustfrei, weil die Prüfung über die ganze Cliplänge läuft (Test in Task 2).

---

### Task 1: Datenmodell und Übersetzung gestimmter Kanäle

**Files:**
- Modify: `src/types/project.ts` (`DrumLane`)
- Modify: `src/compiler/compileGrid.ts`
- Modify: `src/compiler/compileGraph.ts` (`GraphSourceReplacement.layers`, `layerExpr`)
- Create: `src/compiler/laneNotes.ts` (reine Helfer für Kanal-Schritte)
- Test: `src/compiler/features.test.ts` (neuer `describe('tuned drum lanes')`), `src/compiler/laneNotes.test.ts`

**Interfaces:**
- Produces:
  - `DrumLane.pitch?: Record<number, string>`, `DrumLane.length?: Record<number, number>` (Schlüssel = absoluter Schritt)
  - `withoutStep(lane: DrumLane, step: number): DrumLane` – entfernt Schritt samt `chance`/`pitch`/`length`-Eintrag
  - `remapLaneSteps(lane: DrumLane, from: 8 | 16, to: 8 | 16): DrumLane` – mappt `steps`, `pitch`, `length` (Länge ×2 bzw. /2, min 1); `chance` wird wie bisher verworfen
  - `isTunedLane(lane: DrumLane): boolean` – true, wenn `pitch` oder `length` mindestens einen Eintrag hat
  - `compileGridLayers(grid)` liefert zusätzlich für jeden gestimmten Kanal eine eigene Schicht `{ mini: string; velocity: number; note: string; clip: boolean }` (`note`/`clip` nur bei gestimmten Kanälen gesetzt)
  - `GraphSourceReplacement.layers` akzeptiert `note?: string; clip?: boolean`; `layerExpr` hängt `.note("<note>")` und bei `clip` `.clip(1)` an

- [ ] **Step 1: Failing tests schreiben**

```ts
// laneNotes.test.ts
it('withoutStep drops the step and its pitch, length and chance', () => {
  const lane = { id: 'l', sound: 'bd', steps: [0, 4], pitch: { 4: 'eb2' }, length: { 4: 3 }, chance: { 4: 0.5 } };
  expect(withoutStep(lane, 4)).toEqual({ id: 'l', sound: 'bd', steps: [0], pitch: {}, length: {}, chance: {} });
});
it('remapLaneSteps moves pitch with its hit and scales length', () => {
  const lane = { id: 'l', sound: 'bd', steps: [2], pitch: { 2: 'g1' }, length: { 2: 4 } };
  expect(remapLaneSteps(lane, 16, 8)).toMatchObject({ steps: [1], pitch: { 1: 'g1' }, length: { 1: 2 } });
});

// features.test.ts – describe('tuned drum lanes')
it('leaves untuned lanes byte-identical', () => {
  // grid mit bd [0,8] ohne pitch/length → compileGridToMini unverändert: 'bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~'
});
it('compiles a tuned lane as s(...).note(...) of the same shape', () => {
  // lane sound '808', steps [0,1,2,8], pitch {8:'eb2'}, length {8:4}
  // erwartete Schicht: mini '808 808 808 ~ ~ ~ ~ ~ 808@4 ~ ~ ~ ~', note 'c2 c2 c2 ~ ~ ~ ~ ~ eb2@4 ~ ~ ~ ~', clip true
  // und compileTrackGraph(...).expression enthält 's("808 808 808') , '.note("c2 c2 c2' und '.clip(1)'
});
```

- [ ] **Step 2: Tests laufen lassen** – `npx vitest run src/compiler/laneNotes.test.ts src/compiler/features.test.ts` → FAIL (`withoutStep` nicht definiert, Schicht fehlt).

- [ ] **Step 3: Implementieren.** `laneNotes.ts` mit den drei Helfern. In `compileGrid.ts`: Kanäle mit `isTunedLane` werden aus `compileDrumBar` herausgenommen und in `compileGridLayers` je als eigene Schicht gebaut. Beide Strings werden Takt für Takt aus derselben Token-Liste erzeugt (gleiche Regeln: `~`, `@n` für Länge, auf das Taktende begrenzt, `?p` nur im `s`-String). `compressRuns` wird für gestimmte Kanäle **nicht** angewendet. Mehrtaktig gilt dieselbe `<[..] [..]>`-Hülle wie bei `compileGridToMini`. `compileGridToMini` (für Vorschau und Arrangement) bleibt bei allen Kanälen ohne Tonhöhen; gestimmte Kanäle erscheinen dort weiter als ihr Sound.

- [ ] **Step 4: Tests grün** – `npx vitest run` → alle bisherigen 95 plus neue PASS.

- [ ] **Step 5: Commit** – `git commit -m "Tuned drum lanes: per-step pitch and length compile to s().note()"`

### Task 2: Doppelklick öffnet den Editor, verlustfrei still umwandeln

**Files:**
- Modify: `src/compiler/seedGrid.ts`
- Modify: `src/store/useProjectStore.ts` (`openClipEditor`)
- Modify: `src/components/ClipEditor/ClipEditorDeck.tsx` (Hinweiszeile statt „Convert to Grid“-Gate)
- Test: `src/compiler/compile.test.ts` (neuer `describe('isLosslessGrid')`), `src/store/openClipEditor.test.ts`

**Interfaces:**
- Produces:
  - `isLosslessGrid(source: string, kind: GridKind, grid: ClipGrid, bars: number): boolean` in `seedGrid.ts` – vergleicht über `[0, bars)` die Anschläge (Beginn + Wert) von `m(source)` mit `m(compileGridToMini(grid))`; bei `kind === 'melodic'` zusätzlich die Notenenden. Nur Haps mit `whole.begin === part.begin`.
  - `openClipEditor(trackId, clipId)`: wie bisher, aber wenn der Clip nicht `grid`/`code` ist, eine Quelle hat und `isLosslessGrid(src, kind, seedGridFromPattern(src, kind), clip.lengthBars)` gilt, setzt es im selben `set` `mode: 'grid'` und `grid` (ein Undo-Schritt).

- [ ] **Step 1: Failing tests**

```ts
it('is lossless for plain 16ths and lossy for triplets and slow alternation', () => {
  const ok = 'bd ~ bd bd, ~ sd ~ [sd sd], hh*8';
  expect(isLosslessGrid(ok, 'drums', seedGridFromPattern(ok, 'drums'), 4)).toBe(true);
  const tri = 'hh*8 [hh*3] hh*2 [hh*6]';
  expect(isLosslessGrid(tri, 'drums', seedGridFromPattern(tri, 'drums'), 1)).toBe(false);
  const slow = '<[d4,a4] [d4,b4] [e4,b4] [e4,a4]>/2';
  expect(isLosslessGrid(slow, 'melodic', seedGridFromPattern(slow, 'melodic'), 4)).toBe(false);
});
// openClipEditor.test.ts: Preset „Midnight Electro“ (clonePreset), Drums-Clip „Four-on-Floor“
// → nach openClipEditor: clip.mode === 'grid', bottomTab === 'clip'.
// Ein Clip mit patternOverride 'hh*8 [hh*3] hh*2 [hh*6]' → mode bleibt 'pattern', bottomTab === 'clip'.
```

- [ ] **Step 2: Laufen lassen** → FAIL.

- [ ] **Step 3: Implementieren** (`isLosslessGrid`, `openClipEditor`). In `ClipEditorDeck` ersetzt eine Zeile über dem leeren Editor das bisherige Gate: Hinweistext und Button `Convert anyway` (ruft `handleConvertToGrid(true)`), daneben weiter `Start Empty Grid`. Für Code-Clips bleibt der bisherige Text.

- [ ] **Step 4: Grün** – `npx vitest run`.

- [ ] **Step 5: Commit** – `git commit -m "Open clips straight into the editor, converting silently when lossless"`

### Task 3: Piano Roll für Kanal-Noten

**Files:**
- Modify: `src/components/ClipEditor/PianoRoll.tsx`
- Modify: `src/compiler/laneNotes.ts`
- Test: `src/compiler/laneNotes.test.ts`

**Interfaces:**
- Consumes: `DrumLane.pitch/length` (Task 1)
- Produces:
  - `laneToNotes(lane: DrumLane): MelodicNote[]` – ein Eintrag je Schritt, `id: \`${lane.id}:${step}\``, `pitch` aus `lane.pitch[step] ?? 'c2'`, `length` aus `lane.length[step] ?? 1`
  - `notesToLane(lane: DrumLane, notes: MelodicNote[]): DrumLane` – `steps` = eindeutige Notenanfänge sortiert; `pitch` nur ≠ `'c2'`; `length` nur ≠ 1; bei zwei Noten auf einem Schritt gewinnt die höhere Tonhöhe (`noteMidi`); `chance` bleibt für weiter belegte Schritte erhalten
  - `PianoRoll`-Props werden zu `{ track; notes: MelodicNote[]; onChangeNotes: (fn: (notes: MelodicNote[]) => MelodicNote[]) => void; activeBar; activeStep; showVelocity?: boolean (default true); defaultOctave?: number (default 2) }`. Alle internen `updateClipGrid(...prev.notes...)`-Aufrufe gehen über `onChangeNotes`. Die Mini-Vorschau-Zeile zeigt im Kanal-Modus nichts (Prop `preview?: string`, vom Deck befüllt).

- [ ] **Step 1: Failing tests**

```ts
it('round-trips a lane through notes', () => {
  const lane = { id: 'l', sound: '808', steps: [0, 8], pitch: { 8: 'eb2' }, length: { 8: 4 } };
  expect(notesToLane(lane, laneToNotes(lane))).toEqual(lane);
});
it('keeps one hit per step, the higher pitch wins', () => {
  const lane = { id: 'l', sound: '808', steps: [] };
  const out = notesToLane(lane, [
    { id: 'a', pitch: 'c2', step: 4, length: 1 },
    { id: 'b', pitch: 'g2', step: 4, length: 2 },
  ]);
  expect(out).toMatchObject({ steps: [4], pitch: { 4: 'g2' }, length: { 4: 2 } });
});
```

- [ ] **Step 2: Laufen lassen** → FAIL.

- [ ] **Step 3: Implementieren** (Helfer; `PianoRoll`-Props umstellen; `ClipEditorDeck` übergibt für Melodie-Clips `notes={grid.notes}` und `onChangeNotes={(fn) => updateClipGrid(track.id, clip.id, (g) => ({ ...g, notes: fn(g.notes) }))}`). Verhalten für Melodie-Clips bleibt unverändert.

- [ ] **Step 4: Grün** – `npx vitest run` und `npx tsc -b`.

- [ ] **Step 5: Commit** – `git commit -m "Piano roll edits any note list; lane <-> notes helpers"`

### Task 4: Kanal im Piano Roll öffnen und zurück

**Files:**
- Modify: `src/components/ClipEditor/StepSequencer.tsx`
- Modify: `src/components/ClipEditor/ClipEditorDeck.tsx`

**Interfaces:**
- Consumes: `withoutStep`, `remapLaneSteps` (Task 1), `laneToNotes`, `notesToLane`, neue `PianoRoll`-Props (Task 3)
- Produces: `StepSequencer`-Prop `onOpenLane: (laneId: string) => void`

- [ ] **Step 1: Step Sequencer.** `setCell` nutzt beim Entfernen `withoutStep`, `handleSetStepsPerBar` nutzt `remapLaneSteps`. Pro Kanal neben dem Namen ein Button mit `lucide` `Piano`-Icon, `aria-label={\`Open ${lane.sound} in piano roll\`}`, ruft `onOpenLane(lane.id)`. Rechtsklick auf die Kanalzeile (außerhalb der Pads) öffnet über `useContextMenu` die Einträge `Open in piano roll`, `Mute`/`Unmute`, `Remove lane`.

- [ ] **Step 2: Deck.** State `openLaneId: string | null`, zurückgesetzt bei Clipwechsel. Ist er gesetzt und `grid.kind === 'drums'`, rendert das Deck `PianoRoll` mit `notes={laneToNotes(lane)}`, `onChangeNotes={(fn) => updateClipGrid(..., (g) => ({ ...g, drumLanes: g.drumLanes.map((l) => l.id === lane.id ? notesToLane(l, fn(laneToNotes(l))) : l) }))}`, `showVelocity={false}`, `defaultOctave={1}`, `key={lane.id}`. Kopfzeile: nach dem Clip-Select ` / ` und ein Button mit dem Kanalnamen, der zurückführt; Esc im Editor führt ebenfalls zurück (nur wenn keine Auswahl im Piano Roll aktiv ist – das Piano Roll stoppt Esc dann selbst).

- [ ] **Step 3: Im Browser prüfen** (`npm run build`, `npx vite preview`, Playwright): Drums-Clip öffnen → `sd` über das Klavier-Icon öffnen → Note auf `eb2` ziehen und auf 4 Schritte verlängern → Code-Panel enthält `.note("` und `.clip(1)` → Esc → Step Sequencer zeigt den Schlag weiter gesetzt. Doppelklick auf „Four-on-Floor“ öffnet direkt den Step Sequencer; Doppelklick auf einen Clip mit Triolen zeigt die Hinweiszeile.

- [ ] **Step 4: `npx vitest run` und `npx tsc -b` grün.**

- [ ] **Step 5: Commit** – `git commit -m "Open a drum lane in the piano roll from the step sequencer"`
