import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { stubNetwork, wavFile } from './stubNetwork';

const tone = { name: 'My Tone.wav', mimeType: 'audio/wav', buffer: wavFile(true) };

/** Empties the storage and restarts with a Project that plays `sample`, the name of files without Latin letters. */
async function openToneProjectWithSamples(page: Page) {
  await savedToAutosave(page);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
        doc.tracks[0].clips[0].rawCode = 's("sample*4")';
        localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
        indexedDB.deleteDatabase('patchcycle.samples').onsuccess = () => resolve();
      }),
  );
  await page.reload();
}

/** Opens a Project that plays nothing but `sound`. */
async function openToneProject(page: Page, sound = 'my_tone') {
  await page.locator('#bpm-input').fill('121');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('patchcycle.autosave'))).toContain('"bpm":121');
  const doc = await page.evaluate((sound) => {
    const project = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    const [track] = project.tracks;
    track.clips = [{ ...track.clips[0], startBar: 0, lengthBars: 1, mode: 'code', rawCode: `s("${sound}*4")` }];
    return { ...project, id: 'prj_tone', name: 'Tone', tracks: [track], loopStart: 0, loopEnd: 1, loopEnabled: true };
  }, sound);
  page.once('dialog', (dialog) => void dialog.accept()); // the Project brings code
  await choose(page, '#import-json-btn', { name: 'tone.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(doc)) });
  await expect(page.locator('#preset-select')).toHaveValue('custom');
}

async function choose(page: Page, button: string, file: typeof tone) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator(button).click()]);
  await chooser.setFiles(file);
}

async function addTone(page: Page) {
  await page.locator('#samples-toggle-btn').click();
  await choose(page, 'button:has-text("Add Audio")', tone);
  await expect(page.getByText('My Tone.wav', { exact: true })).toBeVisible();
}

const savedToAutosave = (page: Page) => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));

const storedFiles = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open('patchcycle.samples', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction('files').objectStore('files').count();
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
        };
      }),
  );

/** Plays until the track's peak meter shows a signal, then stops. */
async function expectSound(page: Page) {
  const peak = page.getByRole('button', { name: /^(?!Master).*highest peak/ });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(peak).toHaveAccessibleName(/peak −?\d/);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
}

/** Plays past the first beat without a signal, then stops. */
async function expectSilence(page: Page) {
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(/^\d\d:\d:\d$/)).toHaveText(/^01:[34]:/, { timeout: 10_000 });
  const peak = page.getByRole('button', { name: /^(?!Master).*highest peak/ });
  // A stopped orbit's analyser can still hand out its last samples to the first frames after Play; drop what they left
  await peak.click();
  await page.waitForTimeout(600); // the next hit of s("x*4") comes within this and would be held
  await expect(peak).toHaveAccessibleName(/peak −∞/);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
}

/** Loudest sample of the exported WAV, 0 to 32768. */
async function exportedPeak(page: Page): Promise<number> {
  if (!(await page.getByRole('button', { name: 'Output', exact: true }).isVisible())) await page.locator('#strudel-toggle-btn').click();
  await page.getByRole('button', { name: 'Output', exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Export WAV/ }).click()]);
  const wav = readFileSync(await download.path());
  let peak = 0;
  for (let i = 44; i + 1 < wav.length; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)));
  return peak;
}

test.beforeEach(async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  await openToneProject(page);
});

test('a local sample plays and exports after a reload', async ({ page }) => {
  await addTone(page);
  await savedToAutosave(page);
  await page.reload();
  expect(await exportedPeak(page)).toBeGreaterThan(1000);
  await expectSound(page);
});

test('a saved Project brings its samples back until it is deleted', async ({ page }) => {
  await addTone(page);
  await page.locator('#projects-toggle-btn').click();
  await expect(page.getByText('Share links and exported JSON leave the audio out.')).toBeVisible();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('#preset-select').selectOption('new-empty');
  await savedToAutosave(page);
  await page.reload();

  await page.locator('#projects-toggle-btn').click();
  await page.getByTitle('Open "Tone"').click();
  await expectSound(page);

  // Deleted while undo can still bring it back: the audio stays until the next start
  const deleteTone = async () => {
    page.once('dialog', (dialog) => void dialog.accept());
    await page.locator('#projects-toggle-btn').click();
    await page.getByRole('button', { name: 'Delete Tone' }).click();
    await expect(page.getByText('No saved projects yet.')).toBeVisible();
    await page.locator('#projects-toggle-btn').click();
  };
  await page.locator('#preset-select').selectOption('new-empty');
  await deleteTone();
  await page.locator('#undo-btn').click();
  await expectSound(page);

  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('#preset-select').selectOption('new-empty');
  await savedToAutosave(page);
  await page.reload();
  expect(await storedFiles(page)).toBe(1);
  await deleteTone();
  await expect.poll(() => storedFiles(page)).toBe(0);
});

test('removing a sample frees its storage unless a saved Project uses it', async ({ page }) => {
  await addTone(page);
  await page.getByRole('button', { name: 'Remove custom sample' }).click();
  await expect.poll(() => storedFiles(page)).toBe(0);

  await choose(page, 'button:has-text("Add Audio")', tone);
  await expect(page.getByText('My Tone.wav', { exact: true })).toBeVisible();
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('#samples-toggle-btn').click();
  await page.getByRole('button', { name: 'Remove custom sample' }).click();
  await savedToAutosave(page);
  expect(await storedFiles(page)).toBe(1);
});

test('files of a replaced, unsaved Project go at the next start, but not while another tab is open', async ({ page, context }) => {
  await addTone(page);
  await page.locator('#preset-select').selectOption('new-empty');
  await savedToAutosave(page);

  const second = await context.newPage();
  await stubNetwork(second);
  await second.goto('/');
  await savedToAutosave(second);
  expect(await storedFiles(second)).toBe(1);
  await page.locator('#undo-btn').click();
  await savedToAutosave(page);
  await second.reload(); // both tabs now have the Project open
  await second.locator('#samples-toggle-btn').click();
  await second.getByRole('button', { name: 'Remove custom sample' }).click();
  await savedToAutosave(second);
  expect(await storedFiles(second)).toBe(1);
  await second.close();

  await expectSound(page);
  await page.locator('#preset-select').selectOption('new-empty');
  await savedToAutosave(page);
  await page.reload();
  await expect.poll(() => storedFiles(page)).toBe(0);
});

test('a file that cannot be stored is reported and still plays, then shows as missing and can be added again', async ({ page }) => {
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await addTone(page);
  await expect(page.getByRole('alert')).toContainText('Could not store My Tone.wav');
  await expectSound(page);
  await savedToAutosave(page);
  await page.reload();

  const missing = page.getByText('Audio missing. Add the file again.');
  await page.locator('#samples-toggle-btn').click();
  await expect(missing).toBeVisible();
  await expectSilence(page);

  await page.locator('#samples-toggle-btn').click();
  await expect(missing).toBeVisible();
  await choose(page, 'button:has-text("Add Audio")', tone);
  await expect(missing).toHaveCount(0);
  await expect(page.getByText('My Tone.wav', { exact: true })).toHaveCount(1);
  await savedToAutosave(page);
  await page.reload();
  await expectSound(page);
});

test('a file named like a pack sound replaces it, and the pack sound returns when the file is removed', async ({ page }) => {
  await openToneProject(page, 'sd');
  await expectSilence(page); // the stubbed packs are silent
  await page.locator('#samples-toggle-btn').click();
  await page.locator('#sample-pack-url-input').fill('https://packs.test/strudel.json');
  await page.getByRole('button', { name: 'Load', exact: true }).click();
  await expect(page.getByTitle('https://packs.test/strudel.json')).toBeVisible();
  await choose(page, 'button:has-text("Add Audio")', { ...tone, name: 'sd.wav' });
  await expect(page.getByText('sd.wav', { exact: true })).toBeVisible();
  await savedToAutosave(page);
  await page.reload();
  await expectSound(page);
  await page.locator('#samples-toggle-btn').click();
  await page.getByRole('button', { name: 'Remove custom sample' }).last().click();
  await expectSilence(page);
});

test('a share link that replaces the restored Project keeps its files for undo', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Copy share link' }).click();
  await expect(page.getByText(/Share link copied/)).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  await addTone(page);
  await savedToAutosave(page);

  await page.goto('about:blank');
  page.once('dialog', (dialog) => void dialog.accept()); // the Project brings code
  await page.goto(link);
  await expect(page.locator('#undo-btn')).toBeEnabled();
  await savedToAutosave(page);
  await page.locator('#undo-btn').click();
  await expectSound(page);
});

test('files added again go to the samples they came from', async ({ page }) => {
  const other = { ...tone, name: 'снейр.wav', buffer: wavFile() };
  await page.locator('#samples-toggle-btn').click();
  for (const file of [{ ...tone, name: 'кик.wav' }, other]) {
    await choose(page, 'button:has-text("Add Audio")', file);
    await expect(page.getByText(file.name, { exact: true })).toBeVisible();
  }
  await openToneProjectWithSamples(page);
  await page.locator('#samples-toggle-btn').click();
  const missing = page.getByText('Audio missing. Add the file again.');
  await expect(missing).toHaveCount(2);
  await choose(page, 'button:has-text("Add Audio")', other);
  await expect(missing).toHaveCount(1);
  await expectSilence(page); // `sample` is the other file and still missing
  await page.locator('#samples-toggle-btn').click();
  await choose(page, 'button:has-text("Add Audio")', { ...tone, name: 'кик.wav' });
  await expect(missing).toHaveCount(0);
  await expectSound(page);
});

test('removing a sample keeps its audio for a copy of the Project that undo brings back', async ({ page }) => {
  await addTone(page);
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByTitle('Open "Tone"').click();
  page.once('dialog', (dialog) => void dialog.accept());
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Delete Tone' }).click();
  await savedToAutosave(page); // edits closer than 400 ms share an undo step
  await page.locator('#samples-toggle-btn').click();
  await page.getByRole('button', { name: 'Remove custom sample' }).click();
  await savedToAutosave(page);
  const undo = page.locator('#undo-btn');
  await undo.click(); // the removal itself stays
  await undo.click();
  await expectSound(page);
});

test('sample packs can still be loaded when only local sounds are there', async ({ page }) => {
  await addTone(page);
  await savedToAutosave(page);
  await page.route('**/*.json', (route) => route.abort());
  await page.reload();
  await page.locator('#samples-toggle-btn').click();
  await page.getByRole('button', { name: 'Load packs' }).last().click();
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});
