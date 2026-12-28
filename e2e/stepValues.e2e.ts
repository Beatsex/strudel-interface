import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

/** Loudness (RMS) of the export in the tenth of a second from each of the given seconds. */
async function loudness(page: Page, seconds: number[]): Promise<number[]> {
  const download = page.waitForEvent('download');
  await page.locator('#export-wav-btn').click();
  const wav = readFileSync(await (await download).path());
  const rate = wav.readUInt32LE(24);
  return seconds.map((at) => {
    let sum = 0;
    const first = Math.round(at * rate);
    for (let i = first; i < first + rate / 10; i++) sum += (wav.readInt16LE(44 + i * 4) / 32768) ** 2;
    return Math.sqrt(sum / (rate / 10));
  });
}

test('loudness is dragged across hits, a hit rolls, both are exported and each undone in one step', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#bpm-input').fill('60'); // a beat is a second
  await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":60'));
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    const grid = { kind: 'drums', bars: 1, stepsPerBar: 4, drumLanes: [{ id: 'l', sound: 'sine', steps: [0, 1] }], notes: [] };
    const clip = { id: 'c', name: 'Beeps', startBar: 0, lengthBars: 1, mode: 'grid', patternOverride: '', rawCode: '', grid };
    doc.tracks = [{ ...doc.tracks[0], name: 'Kit', clips: [clip] }];
    Object.assign(doc, { totalBars: 1, loopStart: 0, loopEnd: 1 });
    localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
  });
  await page.reload();
  const lane = async () => {
    await page.waitForTimeout(800);
    return page.evaluate(() => JSON.parse(localStorage.getItem('patchcycle.autosave')!).tracks[0].clips[0].grid.drumLanes[0] as { velocity?: Record<string, number>; roll?: Record<string, number> });
  };
  const plain = await loudness(page, [0, 1]);
  await page.getByText('Beeps', { exact: true }).dblclick();

  await page.getByRole('button', { name: 'Loudness', exact: true }).click();
  const first = (await page.locator('[data-pad="0:0"]').boundingBox())!;
  const second = (await page.locator('[data-pad="0:1"]').boundingBox())!;
  const low = first.y + first.height * 0.75;
  await page.mouse.move(first.x + first.width / 2, low);
  await page.mouse.down();
  await page.mouse.move(second.x + second.width / 2, low, { steps: 8 });
  await page.mouse.up();
  const quiet = (await lane()).velocity!;
  expect(Object.keys(quiet)).toEqual(['0', '1']);
  const softer = await loudness(page, [0, 1]);
  for (const i of [0, 1]) expect(softer[i]).toBeLessThan(plain[i] * 0.6);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await lane()).velocity).toBeUndefined();

  await page.getByRole('button', { name: 'Rolls', exact: true }).click();
  await page.locator('[data-pad="0:0"]').click();
  expect((await lane()).roll).toEqual({ '0': 2 });
  // the second of two hits starts half way into the step
  const [rolled] = await loudness(page, [0.5]);
  expect(rolled).toBeGreaterThan(plain[0] * 0.5);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await lane()).roll).toBeUndefined();
  expect(errors).toEqual([]);
});
