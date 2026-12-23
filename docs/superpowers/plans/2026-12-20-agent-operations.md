# Agent-Operationen: CLI, MCP und Hören – Implementation Plan

> **For agentic workers:** Arbeite die Tasks der Reihe nach ab, jeder Task ist ein eigener grüner Commit auf `claude/laughing-mendel-qnwg7f` (keine neue PR, falls nicht verlangt). Vor jedem Commit: `npx tsc -b`, `npx vitest run --exclude '.claude/**' --exclude 'node_modules/**'`, `npm run build`. Steps nutzen Checkboxen (`- [ ]`).

**Goal:** Ein Agent kann ein PatchCycle-**Project** (JSON-Datei) über benannte **Operations** anlegen, lesen, ändern und kompilieren, per CLI und per MCP, und das Ergebnis „hören“: rendern, messen, Spektrogramm ansehen.

**Herkunft:** Grilling-Sitzung vom 2026-12-20 (Q1–Q17, alle Empfehlungen übernommen). Begriffe **Project** und **Operation** stehen in `GLOSSARY.md`.

**Architecture:** Ein Befehlskern in `src/agent/` arbeitet auf `ProjectDocument`-Objekten und kennt weder Dateien noch Prozesse. Zwei dünne Adapter darüber: CLI (`vite-node`) und MCP-Server (stdio, `@modelcontextprotocol/sdk`). Die Adapter lesen und schreiben die Datei; jede Operation gibt dasselbe Ergebnisobjekt zurück. Rendern läuft getrennt (Task 5), der Weg wird vorher per Prototyp entschieden.

**Tech Stack:** TypeScript, Vitest (läuft bereits in reinem Node, ohne jsdom), `vite-node` (mit Vitest installiert), `@strudel/mini` zur Prüfung, vorhandene Module `src/types/project.ts`, `src/compiler/compileProject.ts`, `src/compiler/lane.ts`, `src/store/presets.ts`.

## Entscheidungen (aus dem Grilling)

- **Stufen:** Jetzt schreibt der Agent Projektdateien. Die laufende DAW bedienen kommt später auf demselben Kern (nicht in diesem Plan).
- **Sprache:** Fachliche Operations in Glossarsprache. Ausweg: `project show` (ganzes JSON lesen) und Code-Clips (`clip add --code`). Kein rohes JSON-Schreiben.
- **Adressierung:** Über Namen, IDs gehen auch. Track `Drums`; Clip `Drums@5` (Track@Starttakt) oder Clip-Name; Lane über ihren Sound (`sd`). Mehrdeutig oder unbekannt → Fehler mit Kandidatenliste (Name + ID), keine geratene Wahl.
- **Ergebnis:** `{ ok: boolean; summary: string; code?: string; warnings: string[]; error?: { message: string; candidates?: { id: string; name: string }[] } }`. `summary` ist lesbar (z. B. „Lane sd, Takt 1: Schläge auf 5, 13“), `code` ist der kompilierte Strudel-Code des betroffenen Tracks bzw. Projekts, `warnings` enthält Parser-Fehler.
- **Datei:** Exportformat der App. Schreiben atomar (Temp-Datei + `rename`), nur wenn `isValidProjectDocument` besteht. `--dry-run` schreibt nichts. Kein eigenes Undo (Git oder Kopie).
- **Tests:** Operations sind die Testoberfläche (Vitest, direkt mit Objekten). Pro Adapter ein Rauchtest.
- **Hören:** Ein Sprachmodell kann Audio nicht direkt hören. `render` liefert WAV + Messwerte (Spitze, RMS, LUFS, Clipping, Stille; gesamt und pro Track über Orbit-Kanäle; Anschläge gegen erwartetes Tempo; Bänder tief/mittel/hoch) + Spektrogramm-PNG.

## Global Constraints

- `src/agent/core/` importiert weder `fs`, `process` noch React oder den Zustand-Store. Nur `types/project`, `compiler/*`, `store/presets` (rein) und `@strudel/mini`.
- Keine Operation ändert das Eingabeobjekt; sie gibt ein neues `ProjectDocument` zurück.
- IDs neuer Objekte folgen dem Stil der App (`trk_…`, `clip_…`, `lane_…`).
- Lane-Änderungen nur über `src/compiler/lane.ts` (`setStep`, `updateLane`, `stepPitch` …), keine eigene Kopie der Regeln.
- Einzige neue Laufzeit-Abhängigkeit: `@modelcontextprotocol/sdk` (Task 4). Für Task 5 je nach Prototyp `playwright` als Dev-Abhängigkeit **oder** `node-web-audio-api`.

## Review Focus

1. Mehrdeutiger Trackname → Fehler mit beiden Kandidaten, Datei unverändert.
2. `--dry-run` schreibt nie; ungültiges Ergebnis wird nie geschrieben.
3. `lane set-step` auf einer 8-Schritt-Lane: Schrittnummer ist in Grid-Schritten, nicht Roll-Schritten.
4. Eine per CLI gebaute Datei öffnet in der App ohne „Invalid PatchCycle JSON file“ und zeigt denselben Code.

---

### Task 1: Kern – Ergebnisformat, Namensauflösung, Project- und Track-Operations

**Files:** Create `src/agent/core/result.ts`, `src/agent/core/resolve.ts`, `src/agent/core/operations.ts`, `src/agent/core/operations.test.ts`

**Interfaces:**
- `type OperationResult` (siehe Entscheidungen) und `type Applied = { project: ProjectDocument; result: OperationResult }`.
- `resolveTrack(project, ref)`, `resolveClip(project, ref)`, `resolveLane(grid, ref)` → Treffer oder `OperationResult` mit `error.candidates`.
- `projectNew({ preset?: string; name?: string }): Applied` (leer über `emptyProject()`, sonst `clonePreset(id)`).
- `projectShow(project): OperationResult` (`summary` = Übersicht Tracks/Clips, JSON im Adapter).
- `projectCompile(project): OperationResult` (`code` aus `compileProject`, Parser-Warnungen).
- `trackAdd(project, { name; kind?: 'drums' | 'melodic' }): Applied`, `trackList(project): OperationResult`.

- [ ] Failing tests: neues Projekt aus Preset hat dessen Tracks; `trackAdd` mit vorhandenem Namen → Fehler; `resolveTrack` mit zwei gleichnamigen Tracks → Fehler mit 2 Kandidaten; `projectCompile` liefert nicht-leeren Code und keine Warnungen für ein Preset.
- [ ] Implementieren, grün, Commit „Agent core: result format, name resolution, project and track operations“.

### Task 2: Clips und Lanes

**Files:** Modify `src/agent/core/operations.ts`, Test erweitern.

**Interfaces:**
- `clipAdd(project, { track; startBar; lengthBars; name?; grid?: 'drums' | 'melodic'; code?: string }): Applied` (Code-Clip: `mode: 'code'`, `rawCode`).
- `laneSetStep(project, { clip; lane; step; on }): Applied` (Schritt 1-basiert in Grid-Schritten des Clips; eine unbekannte Lane ist ein Fehler mit Kandidaten, neue Lanes legt `laneAdd` an).
- `laneAdd(project, { clip; sound }): Applied`, `laneSetPitch(project, { clip; lane; step; pitch; length? }): Applied`.
- Jede Lane-Operation gibt `code` des Tracks und `summary` der Lane im betroffenen Takt zurück.

- [ ] Failing tests: Beat bauen (bd 1/5/9/13, sd 5/13), `code` enthält `bd ~ ~ ~ bd`; Tonhöhe auf Schritt 9 → `.note(` im Code; 8-Schritt-Lane: Schritt 5 landet auf Grid-Schritt 4; Code-Clip mit ungültiger Mini-Notation → `ok: true` mit Warnung.
- [ ] Implementieren, grün, Commit „Agent operations for clips and lanes“.

### Task 3: CLI

**Files:** Create `src/agent/cli.ts`, `src/agent/file.ts` (lesen, prüfen, atomar schreiben), `src/agent/cli.test.ts`; `package.json` Script `"agent": "vite-node src/agent/cli.ts --"`.

- Aufruf: `npm run agent -- <operation> <datei> [--flags]`, z. B. `npm run agent -- lane set-step beat.json --clip Drums@1 --lane sd --step 5`.
- Ausgabe JSON auf stdout, `--text` für Menschen, Exit-Code 1 bei `ok: false`. `--dry-run` schreibt nicht.
- `help` listet alle Operations mit Flags.

- [ ] Rauchtest: `project new` in Temp-Verzeichnis, zwei Operations, Datei besteht `isValidProjectDocument`; `--dry-run` lässt Datei bytegleich.
- [ ] Grün, Commit „Agent CLI over the operations core“.

### Task 4: MCP-Server

**Files:** Create `src/agent/mcp.ts`, `src/agent/mcp.test.ts`; `npm i @modelcontextprotocol/sdk`; Script `"agent:mcp": "vite-node src/agent/mcp.ts"`; README-Abschnitt „Agent access“ (CLI-Beispiele, `claude mcp add patchcycle -- npm run agent:mcp` o. ä.).

- Ein Tool pro Operation, Parameter wie die CLI-Flags plus `file`. Antwort = JSON-Text des `OperationResult`.

- [ ] Rauchtest über den In-Memory-Transport: `tools/list` enthält alle Operations; ein `lane_set_step`-Aufruf ändert die Temp-Datei.
- [ ] Grün, Commit „Agent MCP server over the operations core“.
- [ ] Browser-Check: per CLI gebaute Datei in der App öffnen (Import-Button), Projekt lädt, Code-Panel zeigt denselben Code.

### Task 5: Hören (nach Prototyp)

**Prototyp vorher** (Wegwerf-Branch `prototype/agent-render`, darf parallel zu Task 1–4 laufen): Kann ein Projekt aus der CLI heraus gerendert werden?
- (a) Headless-Chromium über Playwright lädt die gebaute App bzw. eine kleine Render-Seite und ruft den vorhandenen `renderWav`-Weg auf (`src/engine/renderWav.ts`, `strudelEngine.exportWav` ohne Speichern-Dialog).
- (b) `node-web-audio-api` in Node mit superdough (unbewiesen: AudioWorklets).
- Messen: Dauer für 8 Takte, Klang hörbar korrekt (WAV am Ende von Menschen angehört), Samples-Laden (Netz oder Cache).
- Ergebnis in den Plan zurückschreiben; (b) nur wählen, wenn es sauber läuft, sonst (a).

**Prototyp-Ergebnis (2026-12-20, Branch `prototype/agent-render`, Commit `57c6f21`):** Beide Wege klingen gleich (Preset Midnight Electro, 8 Takte: Bänder auf 0,6 dB gleich, Hüllkurven-Korrelation 0,98). (a) Chromium: 2 s Laden + 9,5 s Rendern, braucht Playwright, Browser und eine laufende Vorschau der App. (b) Node: 1 s + 34 s (etwa 2× Echtzeit), braucht `node-web-audio-api`, DOM-Platzhalter für `window`/`document`, ein `close()` für `OfflineAudioContext` und `process.exit`. **Wahl: (b) Node** (entschieden am 2026-12-20). Der Prototyp-Branch bleibt lokal.

**Danach:** Operation `render(project, { cycles?; out })` → WAV-Datei, `analysis.json`, `spectrogram.png`; Messwerte im `summary` (z. B. „Bassdrum −9 dB unter Hats, Clipping 0, Stille ab Takt 5“). In CLI und MCP verfügbar. Tests: Analysefunktionen mit synthetischen Signalen (Sinus, Stille, Clipping, Klicks im Tempo); Rauchtest des Renderns separat markiert (braucht Browser/Netz).

## Bewusst nicht in diesem Plan

- Die laufende DAW live bedienen (Stufe 2).
- Patch-Module, Mixer, Effekte und Arrangement-Bearbeitung über Operations (folgen einzeln nach dem Durchstich).
  - Erledigt (2026-12-23): Mixer und Projekt (`track set`, `track remove`, `project set`); `render` beachtet jetzt Mute und Solo.
  - Erledigt (2026-12-23): Patch-Module, Effekte, LFOs und Kabel (`module types/list/add/set/lfo/remove/connect/disconnect`). Die Bereiche stehen in `src/types/moduleParams.ts` und müssen zu den Reglern in `AudioModuleNode.tsx` passen.
- Eigenes npm-Paket mit `bin`.

**Nachgezogen (2026-12-23):** Noten in melodischen Grids (`note add/remove/list`) und `clip set --grid-bars`.
