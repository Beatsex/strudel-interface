import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('strum is tried out on a chord, kept, set back to none and undone', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#bpm-input').fill('240');
  await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":240'));
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    const notes = ['c3', 'e3', 'g3'].map((pitch) => ({ id: pitch, pitch, step: 0, length: 8 }));
    const grid = { kind: 'melodic', bars: 1, stepsPerBar: 16, drumLanes: [], notes };
    const clip = { id: 'c', name: 'Chord', startBar: 0, lengthBars: 4, mode: 'grid', patternOverride: '', rawCode: '', grid };
    doc.tracks = [{ ...doc.tracks[0], name: 'Keys', clips: [clip] }];
    localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
  });
  await page.reload();
  const offsets = async () => {
    await page.waitForTimeout(800);
    return page.evaluate(() => (JSON.parse(localStorage.getItem('patchcycle.autosave')!).tracks[0].clips[0].grid.notes as { offset?: number }[]).map((n) => n.offset ?? 0));
  };
  await page.getByText('Chord', { exact: true }).dblclick();
  await page.getByRole('button', { name: 'Strum', exact: true }).click();
  await page.getByRole('slider', { name: 'Width' }).fill('4');
  expect(await offsets()).toEqual([0, 0, 0]);
  await page.getByRole('button', { name: 'Keep' }).click();
  expect(await offsets()).toEqual([0, 1, 2]);
  await page.getByRole('button', { name: 'Strum', exact: true }).click();
  await page.getByRole('combobox', { name: 'Strum direction' }).selectOption('none');
  await page.getByRole('button', { name: 'Keep' }).click();
  expect(await offsets()).toEqual([0, 0, 0]);
  await page.keyboard.press('ControlOrMeta+z');
  expect(await offsets()).toEqual([0, 1, 2]);
  // and from the command palette
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('Strum chords');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Strum chords' })).toBeVisible();
  expect(errors).toEqual([]);
});
