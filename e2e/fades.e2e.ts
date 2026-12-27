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

test('a held note fades in and out, and Undo takes a fade back', async ({ page }) => {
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

  const times = [0.1, 1, 2, 3, 3.9];
  const plain = await loudness(page, times);
  await expect(page.getByTestId('clip-fades')).toHaveCount(0);

  await page.locator('.cursor-grab', { hasText: 'Pad' }).click();
  const fadeIn = page.getByRole('spinbutton', { name: 'Fade in' });
  const fadeOut = page.getByRole('spinbutton', { name: 'Fade out' });
  // Edits closer together than 400 ms are one Undo step
  await page.waitForTimeout(500);
  await fadeIn.fill('1');
  await fadeIn.press('Enter');
  await fadeOut.fill('2');
  await fadeOut.press('Enter');
  await expect(page.getByTestId('clip-fades')).toBeVisible();

  const faded = await loudness(page, times);
  const share = faded.map((v, i) => v / plain[i]);
  for (const [i, expected] of [0.1, 1, 1, 0.5, 0.05].entries()) expect(share[i], `at ${times[i]} s`).toBeCloseTo(expected, 1);

  // The fade-out takes no more room than the fade-in leaves
  await page.waitForTimeout(500);
  await fadeOut.fill('9');
  await fadeOut.press('Enter');
  await expect(fadeOut).toHaveValue('3');

  await page.keyboard.press('ControlOrMeta+z');
  await expect(fadeOut).toHaveValue('2');

  // Clicking on into the Arrangement keeps what was typed
  await page.waitForTimeout(500);
  await fadeIn.fill('2');
  await page.getByRole('button', { name: 'Close clip bar' }).click();
  await page.locator('.cursor-grab', { hasText: 'Pad' }).click();
  await expect(fadeIn).toHaveValue('2');
  await page.locator('.cursor-grab', { hasText: 'Pad' }).click({ button: 'right', modifiers: ['Shift'] });
  await page.getByRole('menuitem', { name: 'Remove fades' }).click();
  await expect(page.getByTestId('clip-fades')).toHaveCount(0);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(/^\d\d:\d:\d$/)).toHaveText(/^(?!01:1:)/);
  expect(errors).toEqual([]);
});
