# Zoom für Timeline und Piano Roll – Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Die Arrangement-Timeline lässt sich horizontal zoomen (Strg/Cmd + Mausrad, Buttons, Tastatur), die Piano Roll vertikal (Zeilenhöhe). Der Zoom hält die Stelle unter dem Mauszeiger fest und überlebt ein Neuladen.

**Architecture:** Reine Zoom-Mathematik in `timelineZoom.ts` (testbar ohne DOM). `ArrangementTimeline` ersetzt die Konstante `BAR_WIDTH = 72` durch `barWidth = BASE_BAR_WIDTH * zoom`; alle Stellen, die Pixel in Takte umrechnen, lesen denselben Wert. Die Piano Roll bekommt eine Zeilenhöhe aus einer festen Stufenliste statt der Konstante `ROW_HEIGHT = 24`. Beide Zoomstufen liegen in `localStorage`, nicht im Projekt.

**Tech Stack:** React 19, TypeScript, Vitest, Tailwind 4.

**Execution:** Ein einzelner Opus-Agent (`model: opus`), Tasks der Reihe nach, in einem eigenen Worktree. Der Worktree kann auf einem alten Commit starten: als Allererstes `git reset --hard claude/laughing-mendel-qnwg7f` (nur der Wegwerf-Branch des Worktrees bewegt sich), dann `ln -s /home/user/strudel-interface/node_modules node_modules`. Nicht pushen, keinen PR öffnen. Tests nur im eigenen Baum: `npx vitest run --exclude '.claude/**' --exclude 'node_modules/**'`.

## Global Constraints

- Zoomstufen sind eine feste Liste: `[0.5, 0.75, 1, 1.5, 2, 3, 4]`. Standard ist `1` und ergibt exakt die heutigen 72 px pro Takt (nichts verschiebt sich für Nutzer, die nie zoomen).
- Der Zoom ist reine Ansicht: er ändert weder Projektdaten noch Undo-Verlauf noch den kompilierten Code.
- Alle Pixel-zu-Takt-Umrechnungen der Timeline gehen durch `barWidth`; nirgends bleibt ein hartes `72` oder `BAR_WIDTH` stehen.
- Strg/Cmd + Mausrad zoomt nur innerhalb der Timeline und ruft `preventDefault()` auf (dafür ein nicht-passiver `wheel`-Listener per `addEventListener`, nicht das React-`onWheel`). Mausrad ohne Strg scrollt wie bisher.
- Der Zoom hält den Takt unter dem Mauszeiger an derselben Bildschirmstelle (Buttons und Tastatur zoomen um die Mitte der sichtbaren Fläche).
- Gespeicherte Werte werden defensiv gelesen: ungültiger JSON, unbekannte Stufe oder werfender Speicher ergibt die Standardstufe.
- UI-Texte englisch wie im Rest der App. Buttons: `Zoom out`, `Zoom in`, `Fit` (aria-label gleich Titel).
- Keine neuen Abhängigkeiten.

## Review Focus

1. Zoom um den Mauszeiger: derselbe Takt bleibt unter dem Zeiger, auch am linken Rand (kein negatives `scrollLeft`) und am rechten Ende der Timeline (Test in Task 1: `zoomAround`).
2. Jede Stelle, die früher `BAR_WIDTH` nutzte, reagiert auf den Zoom: Clip ziehen (`deltaBars`), Playhead-Scrub, Loop-Klammer, Drop eines Samples auf die Spur, Rechtsklick/Doppelklick auf eine Spur (Task 2).
3. Die Clip-Vorschau (`ClipPreview`, SVG-`viewBox`) wird beim Zoomen nicht gestaucht oder abgeschnitten.
4. Bei Zoom 0.5 überlappen sich die Taktnummern im Lineal nicht (Nummern nur bei jedem 2. oder 4. Takt).
5. Zoomstufe der Piano Roll ändert nur die Zeilenhöhe: Notenpositionen, Ziehen und Skalen-Hervorhebung stimmen weiter (Task 3).

---

### Task 1: Zoom-Mathematik

**Files:**
- Create: `src/components/Timeline/timelineZoom.ts`
- Test: `src/components/Timeline/timelineZoom.test.ts`

**Interfaces:**
- Produces:
  - `ZOOM_STEPS: readonly number[]` = `[0.5, 0.75, 1, 1.5, 2, 3, 4]`, `DEFAULT_ZOOM = 1`, `BASE_BAR_WIDTH = 72`
  - `stepZoom(zoom: number, direction: 1 | -1): number` – nächste Stufe, an den Enden begrenzt; ein Wert zwischen den Stufen springt zur nächsten in Richtung
  - `zoomAround(args: { zoom: number; nextZoom: number; anchorPx: number; scrollLeft: number; totalBars: number; viewportWidth: number }): { zoom: number; scrollLeft: number }` – `anchorPx` ist die Zeigerposition relativ zur sichtbaren Fläche; der Takt unter dem Zeiger bleibt dort; `scrollLeft` wird auf `0 .. max(0, totalBars * BASE_BAR_WIDTH * nextZoom - viewportWidth)` begrenzt
  - `fitZoom(totalBars: number, viewportWidth: number): number` – größte Stufe, bei der alle Takte in die Breite passen, mindestens `ZOOM_STEPS[0]`
  - `rulerLabelEvery(zoom: number): 1 | 2 | 4` – 4 bei `zoom < 0.75`, 2 bei `zoom < 1`, sonst 1
  - `loadZoom(key: string, fallback: number, steps: readonly number[], storage?: Pick<Storage, 'getItem'>): number` und `saveZoom(key: string, zoom: number, storage?: Pick<Storage, 'setItem'>): void` – defensiv, schluckt Fehler

- [ ] **Step 1: Failing tests schreiben**

```ts
it('steps through the list and stops at both ends', () => {
  expect(stepZoom(1, 1)).toBe(1.5);
  expect(stepZoom(1, -1)).toBe(0.75);
  expect(stepZoom(4, 1)).toBe(4);
  expect(stepZoom(0.5, -1)).toBe(0.5);
  expect(stepZoom(1.2, 1)).toBe(1.5); // zwischen den Stufen
});
it('keeps the bar under the pointer fixed', () => {
  // Zeiger 200 px im Fenster, scrollLeft 100, Zoom 1: Takt-Position = (100+200)/72
  const r = zoomAround({ zoom: 1, nextZoom: 2, anchorPx: 200, scrollLeft: 100, totalBars: 64, viewportWidth: 800 });
  expect((r.scrollLeft + 200) / (72 * 2)).toBeCloseTo((100 + 200) / 72);
});
it('clamps scrollLeft at both ends', () => {
  const left = zoomAround({ zoom: 2, nextZoom: 1, anchorPx: 10, scrollLeft: 0, totalBars: 64, viewportWidth: 800 });
  expect(left.scrollLeft).toBe(0);
  const right = zoomAround({ zoom: 1, nextZoom: 4, anchorPx: 790, scrollLeft: 64 * 72 - 800, totalBars: 64, viewportWidth: 800 });
  expect(right.scrollLeft).toBeLessThanOrEqual(64 * 72 * 4 - 800);
});
it('fits all bars when they can fit', () => {
  expect(fitZoom(16, 1200)).toBe(1); // 16*72 = 1152 passt bei 1, bei 1.5 nicht
  expect(fitZoom(8, 1200)).toBe(2);  // 8*72*2 = 1152
  expect(fitZoom(500, 800)).toBe(0.5);
});
it('thins out the ruler numbers when zoomed out', () => {
  expect([0.5, 0.75, 1, 2].map(rulerLabelEvery)).toEqual([4, 2, 1, 1]);
});
it('loads defensively', () => {
  const store = (v: string | null) => ({ getItem: () => v });
  expect(loadZoom('k', 1, ZOOM_STEPS, store('1.5'))).toBe(1.5);
  expect(loadZoom('k', 1, ZOOM_STEPS, store('7'))).toBe(1);
  expect(loadZoom('k', 1, ZOOM_STEPS, store('abc'))).toBe(1);
  expect(loadZoom('k', 1, ZOOM_STEPS, { getItem: () => { throw new Error('x'); } })).toBe(1);
});
```

- [ ] **Step 2: Tests laufen lassen** – `npx vitest run src/components/Timeline/timelineZoom.test.ts` → FAIL (Modul fehlt).
- [ ] **Step 3: Implementieren** (alle Funktionen rein, ohne DOM; `loadZoom` speichert den Wert als Zahl-String).
- [ ] **Step 4: Tests grün.**
- [ ] **Step 5: Commit** – `git commit -m "Add pure timeline zoom math"`

### Task 2: Horizontaler Zoom in der Arrangement-Timeline

**Files:**
- Modify: `src/components/Timeline/ArrangementTimeline.tsx`

**Interfaces:**
- Consumes: alles aus Task 1
- Produces: kein neues öffentliches API; `ClipPreview` bekommt die Prop `barWidth: number`

- [ ] **Step 1: Konstante ablösen.** `BAR_WIDTH` löschen. In der Timeline-Komponente `const [zoom, setZoom] = useState(() => loadZoom('patchcycle.timelineZoom.v1', DEFAULT_ZOOM, ZOOM_STEPS))`, `const barWidth = BASE_BAR_WIDTH * zoom`, ein `useEffect`, das bei Änderung `saveZoom` aufruft. Jede Verwendung von `BAR_WIDTH` (Suche mit `grep -n BAR_WIDTH`; heute: `ClipPreview`, `totalWidth`, Playhead-`translateX`, `deltaBars` beim Ziehen, Scrub, Klick-/Doppelklick-Umrechnung, Clip-`left`/`width`, Lineal, Loop-Klammer und deren Schattenflächen, Lane-Hintergrund) auf `barWidth` umstellen. Der Playhead-Effekt braucht `barWidth` in seinen Abhängigkeiten.
- [ ] **Step 2: `ClipPreview`** nimmt `barWidth` als Prop; die `viewBox` bleibt `0 0 ${clip.lengthBars * barWidth} 100`, `preserveAspectRatio="none"` bleibt.
- [ ] **Step 3: Strg/Cmd + Mausrad.** Ref auf den Scroll-Container (`div.screen.overflow-x-auto`). In einem `useEffect` einen `wheel`-Listener mit `{ passive: false }` anmelden: nur bei `e.ctrlKey || e.metaKey` `preventDefault()`, `nextZoom = stepZoom(zoom, e.deltaY < 0 ? 1 : -1)`, dann `zoomAround` mit `anchorPx = e.clientX - rect.left`, danach `setZoom` und `el.scrollLeft` setzen (nach dem Rendern, per `requestAnimationFrame` oder `useLayoutEffect` mit einer Ref auf den Zielwert). Der Listener liest `zoom` über eine Ref, damit er nicht bei jedem Zoom neu angemeldet werden muss.
- [ ] **Step 4: Bedienelemente.** In der Kopfzeile der Timeline (neben den bestehenden Transport-/Loop-Elementen, an der Stelle, die zur bestehenden Optik passt) drei Buttons `Zoom out` (Minus-Icon), `Zoom in` (Plus-Icon), `Fit` (ruft `fitZoom(project.totalBars, viewportWidth)`), dazwischen die Anzeige `100%` (`Math.round(zoom * 100)`). Tastatur `Strg/Cmd + =` / `Strg/Cmd + -` / `Strg/Cmd + 0` (Standard zurücksetzen) nur, wenn der Fokus nicht in einem Eingabefeld liegt; vorher prüfen, dass kein bestehendes Kürzel in `src/commands.ts` oder `CommandPalette.tsx` kollidiert, und dort zusätzlich die Befehle `Timeline: zoom in`, `Timeline: zoom out`, `Timeline: fit` eintragen, falls die Befehlsliste das trägt (sonst weglassen und im Bericht erwähnen).
- [ ] **Step 5: Lineal.** Taktnummern nur bei `barIdx % rulerLabelEvery(zoom) === 0` ausgeben, die Taktstriche bleiben an jedem Takt.
- [ ] **Step 6: Im Browser prüfen** (`npm run build`, `npx vite preview --port 4173 --host 127.0.0.1`, Playwright; vorhandene Skripte im Scratchpad als Vorlage): Standardzoom sieht pixelgleich zu vorher aus (Lineal 72 px pro Takt); Strg+Rad auf Takt 5 hält Takt 5 unter dem Zeiger; Clip um einen Takt ziehen bei Zoom 2 verschiebt ihn genau einen Takt; Playhead-Klick auf Takt 3 bei Zoom 0.5 setzt den Playhead auf Takt 3; Neuladen behält die Stufe.
- [ ] **Step 7: `npx tsc -b`, `npx vitest run …`, `npm run build` grün.**
- [ ] **Step 8: Commit** – `git commit -m "Zoom the arrangement timeline horizontally"`

### Task 3: Zeilenhöhe der Piano Roll

**Files:**
- Modify: `src/components/ClipEditor/PianoRoll.tsx`
- Modify: `src/components/ClipEditor/rollMath.ts` (nur falls eine reine Hilfsfunktion nötig ist)

**Interfaces:**
- Consumes: `loadZoom`/`saveZoom` aus Task 1 (Import aus `../Timeline/timelineZoom`)
- Produces: `ROW_HEIGHTS = [16, 20, 24, 32, 40]` (Standard 24)

- [ ] **Step 1: Konstante ablösen.** `ROW_HEIGHT` und alle festen Zeilenhöhen (Tailwind `h-6` an den Tonzeilen, `ROW_HEIGHT` in Scroll- und Drag-Berechnungen; Kommentar „matches h-6 on pitch rows“ beachten) auf einen State `rowHeight` umstellen und per `style={{ height: rowHeight }}` setzen. Die Stufe wird mit `loadZoom('patchcycle.rollRowHeight.v1', 24, ROW_HEIGHTS)` geladen und gespeichert (die Funktion nimmt eine beliebige Stufenliste).
- [ ] **Step 2: Bedienung.** Zwei kleine Buttons `Zoom out` / `Zoom in` neben „Range“ in der Werkzeugleiste (Titel `Row height −` / `Row height +`), Strg/Cmd + Mausrad über dem Raster ändert die Stufe; ohne Strg scrollt das Raster wie bisher. Beschriftungen auf den Tasten werden bei Höhe < 20 ausgeblendet, damit nichts überläuft.
- [ ] **Step 3: Prüfen.** Bei Höhe 16 und 40: Note zeichnen, ziehen, löschen, Akkord stempeln, Skalen-Hervorhebung und Ghost-Noten sitzen auf den richtigen Zeilen (Screenshot und `.note(...)`-Text im Code-Panel vergleichen).
- [ ] **Step 4: `npx tsc -b`, `npx vitest run …`, `npm run build` grün.**
- [ ] **Step 5: Commit** – `git commit -m "Row height zoom for the piano roll"`

### Abschluss

- [ ] README: ein Satz im Abschnitt zur Timeline (Strg/Cmd + Mausrad zoomt, `Fit` zeigt alle Takte) und einer im Piano-Roll-Absatz (Zeilenhöhe per Strg/Cmd + Mausrad).
- [ ] Bericht an den Auftraggeber: Branch, Commit-Hashes, welche Kürzel tatsächlich frei waren, was nicht geprüft wurde.
