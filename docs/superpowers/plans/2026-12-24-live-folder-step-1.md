# Live project folder import, step 1: folder in, Set found, files matched

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A person drops or chooses their whole Live project folder. The app finds the Live Set in it and imports it as an `.als` import does today. It also matches the sound files the Set points to, and lists by name the ones it could not find. Nothing is played or stored from the files yet; that is step 2.

**Architecture:**
- The Live Set reader (`parseLiveSet`) gets an optional folder: the Set's own path and a list of files with paths relative to the chosen folder. It stays free of browser code.
- File matching and "which `.als` is in this folder" are pure functions in a new `src/compiler/liveFiles.ts`.
- Reading a folder (drop entries, folder input, desktop dialog) lives in a new `src/platform/readFolder.ts`.
- The UI wires the drop, a button, a palette entry and a chooser for several Sets.

**Tech Stack:** TypeScript, React 19, Zustand, Vitest, Playwright 1.63, Tauri 2 (`@tauri-apps/plugin-dialog`, `@tauri-apps/plugin-fs`).

**Spec:** GitHub issue Beatsex/strudel-interface#46 ("Spec: Import a Live project folder with its sound files"). This plan covers its suggested first step, "folder and matching": user stories 1–14 and 18. Story 15 (files the browser cannot decode) moves to step 2, because decoding happens when a file is stored. Background is `docs/research/ableton-live-strudel.md`, section 2.

**Base:** branch `claude/trusting-archimedes-nw840u`. It contains `claude/trusting-carson-gwvh4l`, the unmerged branch that holds the Live Set import (`src/compiler/importLiveSet.ts`).

## Global Constraints

- **Matching:**
  - Resolve Live's stored relative path from the folder that holds the `.als`.
  - If that fails, match on file name plus stored file size.
  - Never use the stored checksum.
- **Comparison:** compare paths after `normalize('NFC')`.
- **Privacy:** never read, keep, show or log the absolute `Path` from the Set. Missing files are shown by file name only, never by folder.
- **Backup:** `.als` files inside a folder named `Backup` (any depth) are ignored.
- **Long lists:** a group of names longer than ten shows the first ten names and a count of the rest.
- **Several Sets:** if a folder holds several Sets, ask which one to import. A folder with none says so.
- **`.als` alone:** opening the `.als` alone keeps working as today. If the Set points to sound files, it adds a note that the project folder would bring them.
- **Translations:** every new text is translated into German, Spanish and French (`src/locales/{de,es,fr}.json`). Lines in the "What did not come along" list must match a dictionary key through `trMessage`, so each needs ≥12 literal characters around its `{0}`.
- **Desktop:** the folder option of the system dialog, plus reading rights for that folder and what lies in it.
- **Untested:** no Live 12 Set has been tested. Do not claim Live 12 support anywhere.
- **No real names in tests:** no file, track or sample name from a real person's Set goes into the repository.

## Review Focus

1. **Folder dropped one level up.** Someone drops a folder that contains `Song Project/`, or a whole projects folder. The Set must still be found, and its files resolved from the Set's own folder.
2. **macOS accents.** A file name written in NFD (decomposed) on disk must match the NFC name stored in the Set, or the reverse.
3. **Same name twice.** Two `kick.wav` files of the same size in different folders: the relative path decides, and the wrong one is never picked.
4. **Only a backup.** A folder whose only `.als` is in `Backup/` reports "no Live Set". It does not import the backup.
5. **Cancelled chooser.** Cancelling the choice between Sets imports nothing and shows no error.

Each is pinned by a test in the task that owns the code (marked *RF1*–*RF5*).

---

### Task 1: Read the Set's sound file references and match them to a folder

**Files:**
- Create: `src/compiler/liveFiles.ts`
- Create: `src/compiler/liveFiles.test.ts`
- Modify: `src/compiler/importLiveSet.ts`
- Modify: `src/compiler/importMidi.ts` (only the `MidiSong` type)
- Test: `src/compiler/importLiveSet.test.ts`

**Interfaces:**
- Produces, in `liveFiles.ts`:
  ```ts
  /** A file in the chosen folder. `path` is relative to the chosen folder, `/`-separated, no leading slash. */
  export interface FolderFile { path: string; size: number }
  /** What the Set says about one sound file. Never the absolute path. */
  export interface SampleRef { relativePath?: string; name: string; size?: number }
  export interface LiveFolder { setPath: string; files: FolderFile[] }
  export function liveSetsIn(paths: string[]): string[]
  export function matchSample(ref: SampleRef, folder: LiveFolder): FolderFile | undefined
  export function namesList(names: string[]): { names: string; more: number }
  ```
- Produces, in `importLiveSet.ts`: `parseLiveSet(bytes: Uint8Array<ArrayBuffer>, folder?: LiveFolder): Promise<MidiSong>`.
- Produces, in `importMidi.ts`: `MidiSong` gains `files?: string[]`. These are the `FolderFile.path` values of the matched files, deduplicated, in first-use order. The field is present only when a folder was given.

**Where Live keeps the references:**
- Every `SampleRef` element below a Track's `DeviceChain` holds one `FileRef`. That covers Simpler, Sampler and Drum Rack pads, and `AudioClip`s.
- Skip references that sit below `TakeLanes` or `FreezeSequencer`, or inside an `AudioClip` whose `Disabled` value is `true`.
- `FileRef` comes in two shapes:
  - **Live 11:** `<RelativePath Value="Samples/Imported/kick.wav"/>`, `<OriginalFileSize Value="1234"/>`, and `<Path Value="…"/>`, which must never be read.
  - **Live 9/10:** `<RelativePath>` holding `<RelativePathElement Dir="Samples"/>` children, plus `<Name Value="kick.wav"/>` and `<SearchHint><FileSize Value="1234"/></SearchHint>`.
- `name` is the last segment of the relative path, or `Name`. If neither exists, the reference is skipped.
- The Live 9/10 shape is from memory of real Sets, not from the research note. State that in a code comment.
- `RelativePathType` 1 or 5 means outside the project folder. Such a reference has no `relativePath` and can only match by name and size.

- [ ] **Step 1: Write the failing tests in `src/compiler/liveFiles.test.ts`**

```ts
describe('liveSetsIn', () => {
  it('finds Sets at any depth and ignores Live’s Backup folder', () => {
    expect(liveSetsIn(['Song Project/Song.als', 'Song Project/Backup/Song [2026-12-01 101010].als', 'Song Project/Samples/x.wav', 'Other/B.ALS']))
      .toEqual(['Other/B.ALS', 'Song Project/Song.als']);
  });
  it('finds nothing when the only Set is a backup (RF4)', () => {
    expect(liveSetsIn(['P/Backup/Song.als'])).toEqual([]);
  });
});

describe('matchSample', () => {
  const folder = (files: Array<[string, number]>, setPath = 'Parent/Song Project/Song.als') =>
    ({ setPath, files: files.map(([path, size]) => ({ path, size })) });
  it('resolves the relative path from the Set’s own folder, also when dropped one level up (RF1)', () => {
    const f = folder([['Parent/Song Project/Samples/Imported/kick.wav', 10], ['Parent/kick.wav', 10]]);
    expect(matchSample({ relativePath: 'Samples/Imported/kick.wav', name: 'kick.wav', size: 10 }, f)?.path).toBe('Parent/Song Project/Samples/Imported/kick.wav');
  });
  it('falls back to name and size when the file moved, never to a same-named file of another size', () => {
    const f = folder([['Parent/Song Project/Samples/kick.wav', 99], ['Parent/Song Project/moved/kick.wav', 10]]);
    expect(matchSample({ relativePath: 'Samples/Imported/kick.wav', name: 'kick.wav', size: 10 }, f)?.path).toBe('Parent/Song Project/moved/kick.wav');
    expect(matchSample({ relativePath: 'Samples/Imported/kick.wav', name: 'kick.wav', size: 5 }, f)).toBeUndefined();
  });
  it('lets the relative path decide between two files of the same name and size (RF3)', () => {
    const f = folder([['Parent/Song Project/a/kick.wav', 10], ['Parent/Song Project/b/kick.wav', 10]]);
    expect(matchSample({ relativePath: 'b/kick.wav', name: 'kick.wav', size: 10 }, f)?.path).toBe('Parent/Song Project/b/kick.wav');
  });
  it('matches accented names written decomposed on disk (RF2)', () => {
    const f = folder([['Parent/Song Project/Samples/cafe\u0301.wav', 10]]);
    expect(matchSample({ relativePath: 'Samples/caf\u00e9.wav', name: 'caf\u00e9.wav', size: 10 }, f)).toBeDefined();
  });
});

describe('namesList', () => {
  it('shows ten names and counts the rest', () => {
    const names = Array.from({ length: 12 }, (_, i) => `s${i}.wav`);
    expect(namesList(names)).toEqual({ names: names.slice(0, 10).join(', '), more: 2 });
  });
});
```

- [ ] **Step 2: Run `npx vitest run src/compiler/liveFiles.test.ts`.** Expected: FAIL, module not found.

- [ ] **Step 3: Implement `liveFiles.ts`.**
  - `liveSetsIn` returns the matching paths sorted with `localeCompare`.
  - **Path resolution:** `matchSample` joins the Set's folder (`setPath` without its last segment) with `relativePath`, folding `.` and `..` segments.
  - **Fallback:** name compare is NFC and case-insensitive. The size must be equal when the reference has a size. Without a size, accept the fallback only if exactly one file has that name.
  - **Ties:** if several files match by name and size, take the first in sorted path order.

- [ ] **Step 4: Run the same command.** Expected: PASS.

- [ ] **Step 5: Add failing tests to `src/compiler/importLiveSet.test.ts`.**

  Use the file's existing XML helpers. Add a `fileRef(rel, size)` helper writing the Live 11 shape and a `legacyRef(dirs, name, size)` helper writing the Live 9/10 shape. Put a fake absolute `Path` of `/Users/someone/…` into the Live 11 helper so that the privacy test has something to catch.

```ts
it('names the files the Set uses and lists those not found by name only', async () => {
  const simpler = `<OriginalSimpler><Player><MultiSampleMap><SampleParts><MultiSamplePart><SampleRef>${fileRef('Samples/Imported/lead.wav', 10)}</SampleRef></MultiSamplePart></SampleParts></MultiSampleMap></Player></OriginalSimpler>`;
  const audio = `<AudioTrack Id="3"><DeviceChain><MainSequencer><Sample><ArrangerAutomation><Events><AudioClip Id="0">${v('Disabled', false)}<SampleRef>${legacyRef(['Samples', 'Recorded'], 'vox.wav', 20)}</SampleRef></AudioClip></Events></ArrangerAutomation></Sample></MainSequencer></DeviceChain></AudioTrack>`;
  const song = await parseLiveSet(liveSet(track({ name: 'Lead', devices: simpler, arranged: clip({ notes: note(0, 1) }) }) + audio), {
    setPath: 'P/Song.als',
    files: [{ path: 'P/Samples/Imported/lead.wav', size: 10 }],
  });
  expect(song.files).toEqual(['P/Samples/Imported/lead.wav']);
  expect(song.lost).toContain('Sound files not found in the project folder. Collect All and Save in Live, then import again: vox.wav');
  expect(JSON.stringify(song)).not.toContain('/Users/');
});

it('stores a file used twice once, and leaves out takes, frozen copies and disabled clips', async () => {
  // Same lead.wav in two Simpler tracks; a vox.wav only in TakeLanes, only in FreezeSequencer, and in a Disabled AudioClip
  // expect(song.files).toEqual(['P/Samples/Imported/lead.wav']) and no 'vox.wav' anywhere in song.lost
});

it('shortens a long list of missing files', async () => {
  // 12 distinct missing files
  // expect(song.lost).toContain(`Sound files not found in the project folder. Collect All and Save in Live, then import again: ${first ten} and 2 more`)
});

it('says the project folder would bring the sounds when only the .als was opened', async () => {
  // the Simpler track above, parsed without a folder
  // expect(song.files).toBeUndefined()
  // expect(song.lost).toContain('This Live Set plays sound files. Open its whole project folder to see which are missing')
});

it('keeps today’s result for a Set without sound files', async () => {
  // a Set with one MIDI track, no SampleRef
  // expect(song.lost) not to contain that note
});
```

  Write the bodies of the commented tests with the same helpers. The assertions are as given.

- [ ] **Step 6: Run `npx vitest run src/compiler/importLiveSet.test.ts`.** Expected: the new tests FAIL. The old tests PASS.

- [ ] **Step 7: Extend `parseLiveSet`.**
  - Collect the references as described above.
  - With a folder: match each reference and fill `files`.
    - If some are not found, push `Sound files not found in the project folder. Collect All and Save in Live, then import again: {names}`. When `namesList` reports `more > 0`, use `…: {names} and {more} more` instead.
  - Without a folder, if there is at least one reference: push `This Live Set plays sound files. Open its whole project folder to see which are missing`.
  - With a folder, change the existing audio line to `Audio clips are not imported yet: {0}`. Its reason ("only points to the sound files") no longer holds. Step 3 of the issue removes the line.
  - Add `files?: string[]` with a one-line doc comment to `MidiSong` in `importMidi.ts`.

- [ ] **Step 8: Run `npx vitest run && npx tsc -b`.** Expected: all PASS, no type errors.

- [ ] **Step 9: Commit.** `git add src/compiler && git commit -m "Live Set import: match the sound files of a project folder"`

---

### Task 2: Read a folder from a drop, a folder input or the desktop dialog

**Files:**
- Create: `src/platform/readFolder.ts`
- Create: `src/platform/readFolder.test.ts`
- Modify: `src/platform/openProjectFile.ts`
- Modify: `src-tauri/capabilities/default.json`

**Interfaces:**
- Consumes:
  - `FolderFile`, `LiveFolder`, `liveSetsIn` from Task 1.
  - `parseLiveSet(bytes, folder)` from Task 1.
- Produces, in `readFolder.ts`:
  ```ts
  /** A file of the chosen folder, read only when needed. */
  export interface PickedFile extends FolderFile { read: () => Promise<Blob> }
  /** Call synchronously inside the drop handler: browsers drop the entries once it returns. Null when nothing dropped is a folder. */
  export function foldersFromDrop(data: DataTransfer): Array<Promise<PickedFile[]>> | null
  /** Folder input in the browser, folder dialog in the desktop app. Empty list when cancelled. */
  export function pickFolder(): Promise<PickedFile[]>
  ```
- Produces, in `openProjectFile.ts`:
  ```ts
  export type ChooseSet = (sets: string[]) => Promise<string | null>;
  /** Finds the Set (asking via `choose` when there are several) and reads it with the folder. Null when the choice was cancelled. */
  export function readLiveFolder(files: PickedFile[], choose: ChooseSet): Promise<ReadProjectResult | null>
  ```
  The result is `{ error: 'This folder holds no Live Set (.als)' }` when `liveSetsIn` finds none. Otherwise it is the result type `readProjectFile` already uses for `.als`.

- [ ] **Step 1: Write failing tests in `readFolder.test.ts`.** Use plain-object fakes of `FileSystemDirectoryEntry` and `FileSystemFileEntry`. No DOM is needed.

```ts
it('walks a dropped folder into relative paths, including more than one readEntries batch', async () => {
  // fake DataTransfer with items[0].webkitGetAsEntry() → directory "Song Project" holding "Song.als" and "Samples/kick.wav";
  // its reader returns the two children in two batches, then []
  const [walk] = foldersFromDrop(data)!;
  expect((await walk).map((f) => [f.path, f.size])).toEqual([['Song Project/Samples/kick.wav', 3], ['Song Project/Song.als', 5]]);
});
it('returns null when only files were dropped', () => {
  expect(foldersFromDrop(fakeWithOnlyFileEntries)).toBeNull();
});
```

  And in `src/platform/openProjectFile.test.ts` (create it):

```ts
it('asks which Set to import when there are several, and imports nothing when cancelled (RF5)', async () => {
  const choose = vi.fn().mockResolvedValue(null);
  expect(await readLiveFolder([picked('P/A.als', setBytes), picked('P/B.als', setBytes)], choose)).toBeNull();
  expect(choose).toHaveBeenCalledWith(['P/A.als', 'P/B.als']);
});
it('says when a folder holds no Live Set', async () => {
  expect(await readLiveFolder([picked('P/Backup/A.als', setBytes)], vi.fn())).toEqual({ error: 'This folder holds no Live Set (.als)' });
});
it('passes the folder to the reader, without asking for a single Set', async () => {
  // one Set using Samples/x.wav, folder holds it
  // expect(result).toMatchObject({ midi: { files: ['P/Samples/x.wav'] } }); choose not called
});
```

  Build `setBytes` with `gzipSync` the same way `importLiveSet.test.ts` does. `picked(path, bytes)` returns `{ path, size, read: async () => new Blob([bytes]) }`.

- [ ] **Step 2: Run `npx vitest run src/platform`.** Expected: FAIL.

- [ ] **Step 3: Implement.**
  - **`foldersFromDrop`:**
    - Calls `webkitGetAsEntry()` on every item synchronously.
    - Walks each directory with `createReader().readEntries` until an empty batch.
    - Uses `entry.fullPath` without its leading `/` as `path`, and `file()` for size and `read`.
    - Paths are NFC-normalised.
  - **`pickFolder` in the browser:** a hidden `<input type="file" webkitdirectory>` built like `browserPick` in `openFile.ts`, with `webkitRelativePath` as path.
  - **`pickFolder` in Tauri:**
    - `open({ directory: true, recursive: true })`.
    - Then a recursive `readDir` from `@tauri-apps/plugin-fs`, `stat` for size, and `readFile` inside `read`.
    - Paths are relative to the chosen folder, prefixed with its own name like the browser's.
    - Never log the chosen absolute path.
  - **`readLiveFolder`:**
    - `liveSetsIn(files.map((f) => f.path))`.
    - With exactly one Set, uses it without asking. With several, calls `choose`.
    - Reads the Set's bytes and calls `parseLiveSet(bytes, { setPath, files })`. It maps errors and "no notes" exactly as `readProjectFile` does for `.als`.
    - **Shared code:** pull that mapping into one local function so the two paths share it.
  - **Desktop rights:** add `"fs:allow-read-dir"` and `"fs:allow-stat"` to `src-tauri/capabilities/default.json`.

- [ ] **Step 4: Run `npx vitest run && npx tsc -b`.** Expected: PASS.

- [ ] **Step 5: Commit.** `git add src/platform src-tauri/capabilities/default.json && git commit -m "Read a dropped or chosen folder, and find the Live Set in it"`

---

### Task 3: Drop, button, palette entry and the Set chooser

**Files:**
- Modify: `src/components/MidiDrop.tsx`
- Create: `src/components/LiveSetChooser.tsx` (the dialog, and a small promise-based opener used by `ChooseSet`)
- Modify: `src/components/TransportBar.tsx`, next to the existing open button (`aria-label` "Open project, MIDI file or Live Set", line ~228)
- Modify: `src/components/CommandPalette.tsx`
- Modify: `src/locales/de.json`, `src/locales/es.json`, `src/locales/fr.json`
- Modify: `docs/guide.md` (section "Bring in MIDI files and Live Sets"), `README.md` and `docs/README.{de,es,fr}.md` (wherever they describe the Live Set import)
- Test: `e2e/liveSet.e2e.ts`

**Interfaces:**
- Consumes from Task 2: `foldersFromDrop`, `pickFolder`, `readLiveFolder`, `ChooseSet`.
- Consumes from the store: `importMidi(song)`, unchanged.
- Produces, in `LiveSetChooser.tsx`: `chooseLiveSet: ChooseSet`, which opens the dialog and resolves with the chosen path or `null`.

**Behaviour, with the exact texts:**
- **Drop:**
  - In the drop handler, call `foldersFromDrop(e.dataTransfer)` first, synchronously.
  - For each folder:
    - Show the hint `Reading the project folder…` (tone `active`).
    - Run `readLiveFolder(files, chooseLiveSet)`.
    - Then import and show the existing `Added {0}` hint with the Set's file name.
  - Plain files keep today's path.
  - The drop overlay text becomes `Drop a MIDI file, Live Set or Live project folder to add its tracks`.
  - The warning becomes `Only MIDI files (.mid), Live Sets (.als) and Live project folders can be dropped here`.
  - Replace the old keys in all three locales; don't add them alongside.
- **Button:**
  - An icon button next to the open button, `aria-label` and title `Open Live project folder…`, using a folder icon from the icon set the bar already uses.
  - It runs `pickFolder`, then `readLiveFolder`. Errors go through the bar's existing `setFileError(trMessage(…))`.
- **Palette:** entry `project.openLiveFolder`, label `Open Live project folder…`, group `Project`, no shortcut, same flow.
- **Chooser dialog:**
  - `role="dialog"`, `aria-modal="true"`, `aria-label` `Which Live Set should be imported?`, the same visible heading, and one button per Set showing its path relative to the chosen folder.
  - A `Cancel` button closes it. Esc means Cancel too.
  - Focus moves to the first Set on open and returns to the element focused before.
  - Style it like the existing "What did not come along" panel in `MidiDrop.tsx` (`studio-module`, same text sizes).
- **Translations:** every new text and every new `lost` line from Task 1 goes into `de`, `es` and `fr`:
  - `Sound files not found in the project folder. Collect All and Save in Live, then import again: {0}`
  - `Sound files not found in the project folder. Collect All and Save in Live, then import again: {0} and {1} more`
  - `This Live Set plays sound files. Open its whole project folder to see which are missing`
  - `Audio clips are not imported yet: {0}`
  - `This folder holds no Live Set (.als)`
  - plus the UI texts above.
  - In the German text, keep "Collect All and Save" as Live's own command name.
- **Docs:** one or two sentences in `docs/guide.md` and the READMEs. You can drop or choose the project folder. Missing files are listed so you can use Collect All and Save. Playing the sounds comes later; do not promise it.

- [ ] **Step 1: Write the failing e2e test in `e2e/liveSet.e2e.ts`.**

```ts
test('open a Live project folder: its Set is found and missing sound files are named', async ({ page }) => {
  // mkdtemp a folder "Song Project" holding night.als (a gzipped Set whose MIDI track has a Simpler with two FileRefs:
  // Samples/Imported/tone.wav, present (any bytes, size as written), and Samples/Imported/gone.wav, absent)
  // and Backup/old.als (a copy)
  await stubNetwork(page);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open Live project folder…' }).click();
  await (await chooser).setFiles(dir);
  await expect(page.getByText('Night Bass', { exact: true }).first()).toBeVisible();
  const left = page.getByRole('status', { name: 'Imported from the Live Set' });
  await expect(left).toContainText('Sound files not found in the project folder. Collect All and Save in Live, then import again: gone.wav');
  await expect(left).not.toContainText('tone.wav');
});

test('a folder with two Live Sets asks which one, and Cancel imports nothing', async ({ page }) => {
  // folder with A.als and B.als
  // click the button, setFiles(dir), expect dialog 'Which Live Set should be imported?' with two buttons, press Escape,
  // expect the dialog hidden and no 'Imported from the Live Set' status
});
```

- [ ] **Step 2: Run `npx playwright test e2e/liveSet.e2e.ts --trace off`.** Expected: the new tests FAIL, the existing one PASSES.

- [ ] **Step 3: Implement the behaviour above.**

- [ ] **Step 4: Run `npx playwright test e2e/liveSet.e2e.ts --trace off && npx vitest run && npx tsc -b`.** Expected: all PASS. The i18n test "translates texts the app still uses" fails if you left stale keys behind; remove them.

- [ ] **Step 5: Check it in the browser.**
  - Drop a real folder onto the window. Playwright cannot fake a folder drop, so use `page.evaluate` with a `DataTransfer` built from `webkitGetAsEntry` mocks only if that proves easy; otherwise say in the report that the drop was not exercised.
  - Screenshot the chooser at deviceScaleFactor 1 into the scratchpad, not the repo.

- [ ] **Step 6: Commit.** `git add -A src e2e docs README.md && git commit -m "Drop or choose a Live project folder"`
