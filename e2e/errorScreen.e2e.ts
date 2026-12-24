import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

const AUTOSAVE_KEY = 'patchcycle.autosave';

test.beforeEach(({ page }) => stubNetwork(page));

test('a crash while playing stops the sound and lets the Project out', async ({ page }) => {
  await page.goto('/');
  await page.locator('#bpm-input').fill('97');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();

  // The transport redraws its scope when the loop changes, so a broken canvas crashes a component. Also counts
  // the sounds started from here on: every Strudel voice goes through an AudioNode.
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.getContext = () => {
      throw new Error('broken canvas');
    };
    const w = window as unknown as { started: number };
    w.started = 0;
    const connect = AudioNode.prototype.connect as (...args: unknown[]) => AudioNode;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      w.started++;
      return connect.apply(this, args);
    } as AudioNode['connect'];
  });
  const started = () => page.evaluate(() => (window as unknown as { started: number }).started);
  await expect.poll(started).toBeGreaterThan(0);
  await page.locator('#loop-toggle-btn').click();

  const screen = page.getByRole('alert');
  await expect(screen).toContainText('broken canvas');
  // Voices already on their way may still start; playback that goes on never stays quiet for three beats
  await expect(async () => {
    const before = await started();
    await page.waitForTimeout(1500);
    expect(await started()).toBe(before);
  }).toPass({ timeout: 10_000 });

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    screen.getByRole('button', { name: 'Download project (JSON)' }).click(),
  ]);
  const file = { name: download.suggestedFilename(), mimeType: 'application/json', buffer: readFileSync(await download.path()) };

  await screen.getByRole('button', { name: 'Reload' }).click();
  await expect(page.locator('#bpm-input')).toHaveValue('97');

  await page.locator('#bpm-input').fill('140');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#import-json-btn').click()]);
  await chooser.setFiles(file);
  await expect(page.locator('#bpm-input')).toHaveValue('97');
});

// Both pass the check for stored Projects: a broken Clip crashes the drawing, a broken module already the loading
for (const [part, damage] of [
  ['Clip', { clips: [null] }],
  ['module', { nodes: [null] }],
] as const) {
  test(`a Project with a damaged ${part} can be replaced by an empty one`, async ({ page }) => {
    await page.goto('/');
    await page.locator('#bpm-input').fill('97');
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY)).toContain('"bpm":97');
    await page.evaluate(
      ([key, broken]) => {
        const doc = JSON.parse(localStorage.getItem(key)!);
        Object.assign(doc.tracks[0], broken);
        localStorage.setItem(key, JSON.stringify(doc));
      },
      [AUTOSAVE_KEY, damage] as const,
    );
    await page.reload();

    const screen = page.getByRole('alert');
    await expect(screen).toBeVisible();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      screen.getByRole('button', { name: 'Download project (JSON)' }).click(),
    ]);
    expect(JSON.parse(readFileSync(await download.path(), 'utf8'))).toMatchObject({ bpm: 97 });

    const startEmpty = screen.getByRole('button', { name: 'Start with an empty project' });
    page.once('dialog', (dialog) => {
      expect(dialog.message()).toContain('Download it first');
      void dialog.dismiss();
    });
    await startEmpty.click();
    await expect(screen).toBeVisible();

    // In the desktop app the answer arrives as a promise
    await page.evaluate(() => {
      window.confirm = (async () => false) as unknown as typeof window.confirm;
    });
    await startEmpty.click();
    await page.waitForTimeout(300);
    expect(await page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY)).toContain('"bpm":97');
    await page.evaluate(() => {
      window.confirm = (async () => true) as unknown as typeof window.confirm;
    });
    await startEmpty.click();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    await expect(page.locator('#preset-select')).toHaveValue('custom');
    await expect(page.locator('#bpm-input')).not.toHaveValue('97');
  });
}
