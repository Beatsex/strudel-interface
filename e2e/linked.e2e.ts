import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('a linked copy follows an edit until it is made unique, and is still linked after a reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#bpm-input').fill('240');
  await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":240'));
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    const grid = { kind: 'drums', bars: 1, stepsPerBar: 16, drumLanes: [{ id: 'k', sound: 'bd', steps: [0] }], notes: [] };
    const clip = { id: 'c', name: 'Beat', startBar: 0, lengthBars: 2, mode: 'grid', patternOverride: '', rawCode: '', grid };
    doc.tracks = [{ ...doc.tracks[0], name: 'Kit', clips: [clip] }];
    localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
  });
  await page.reload();
  const steps = async () => {
    await page.waitForTimeout(800);
    return page.evaluate(() =>
      (JSON.parse(localStorage.getItem('patchcycle.autosave')!).tracks[0].clips as { grid: { drumLanes: { steps: number[] }[] } }[]).map((c) => c.grid.drumLanes[0].steps.length),
    );
  };
  await page.getByText('Beat', { exact: true }).click();
  await page.getByRole('button', { name: 'Duplicate linked: editing one edits both' }).click();
  await expect(page.getByRole('img', { name: 'Linked clip' })).toHaveCount(2);
  expect(await steps()).toEqual([1, 1]);
  await page.reload();
  await expect(page.getByRole('img', { name: 'Linked clip' })).toHaveCount(2);
  await page.getByText('Beat', { exact: true }).dblclick();
  // Undo would otherwise join this edit to the reload
  await page.waitForTimeout(600);
  await page.getByRole('button', { name: /step 5$/i }).first().click();
  expect(await steps()).toEqual([2, 2]);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await steps()).toEqual([1, 1]);
  await page.getByRole('button', { name: 'Make unique' }).click();
  await expect(page.getByRole('img', { name: 'Linked clip' })).toHaveCount(0);
  await page.getByRole('button', { name: /step 5$/i }).first().click();
  expect(await steps()).toEqual([2, 1]);
  expect(errors).toEqual([]);
});
