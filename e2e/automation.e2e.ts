import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

/** How loud the export is around each of the given seconds (RMS over a tenth of a second of the left channel). */
async function loudness(page: Page, seconds: number[]): Promise<number[]> {
  const download = page.waitForEvent('download');
  await page.locator('#export-wav-btn').click();
  const wav = readFileSync(await (await download).path());
  const rate = wav.readUInt32LE(24);
  return seconds.map((at) => {
    let sum = 0;
    const first = Math.round((at - 0.05) * rate);
    for (let i = first; i < first + rate / 10; i++) sum += (wav.readInt16LE(44 + i * 4) / 32768) ** 2;
    return Math.sqrt(sum / (rate / 10));
  });
}

test('volume automation moves a held note, silence included, and Undo takes a point back', async ({ page }) => {
  await stubNetwork(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await page.locator('#bpm-input').fill('240'); // a bar is a second
  await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":240'));
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    const clip = { id: 'pad', name: 'Pad', startBar: 0, lengthBars: 4, mode: 'code', patternOverride: '', rawCode: 'note("c3").s("sawtooth").slow(4)' };
    doc.tracks = [{ ...doc.tracks[0], name: 'Pad', clips: [clip] }];
    Object.assign(doc, { totalBars: 4, loopStart: 0, loopEnd: 4 });
    localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
  });
  await page.reload();

  const times = [0.5, 1.5, 2.5, 3.5];
  const plain = await loudness(page, times);

  await page.getByRole('button', { name: 'Show automation: Pad' }).click();
  const lane = page.getByTestId('automation-volume');
  const box = (await lane.boundingBox())!;
  const bar = box.width / 4;
  // silent for a bar, up over the second, full from there
  for (const [at, down] of [[1, true], [2, false]] as const) {
    await page.waitForTimeout(500);
    await lane.click({ position: { x: at * bar, y: down ? box.height - 1 : 1 } });
  }
  await expect(lane.getByRole('slider')).toHaveCount(2);

  const moved = await loudness(page, times);
  const share = moved.map((v, i) => v / plain[i]);
  expect(share[0], 'at volume zero').toBeLessThan(0.001);
  for (const [i, expected] of [0, 0.5, 1, 1].entries()) expect(share[i], `at ${times[i]} s`).toBeCloseTo(expected, 1);

  // Delete on a focused point removes the point, not the selected Clip
  await lane.getByRole('slider').first().focus();
  await page.keyboard.press('Delete');
  await expect(lane.getByRole('slider')).toHaveCount(1);
  await expect(page.locator('.cursor-grab', { hasText: 'Pad' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(lane.getByRole('slider')).toHaveCount(2);

  // the other kinds play too
  await page.getByRole('combobox', { name: 'Automation: Pad' }).selectOption('lpf');
  const filter = page.getByTestId('automation-lpf');
  await filter.click({ position: { x: 1, y: box.height - 1 } });
  await page.getByRole('combobox', { name: 'Automation: Pad' }).selectOption('pan');
  await page.getByTestId('automation-pan').click({ position: { x: 1, y: 1 } });
  await page.screenshot({ path: 'test-results/automation.png' });
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(/^\d\d:\d:\d$/)).toHaveText(/^(?!01:1:)/);
  expect(errors).toEqual([]);
});
