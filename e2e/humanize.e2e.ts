import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('humanize is tried out on a drum lane, kept as ordinary velocities and undone in one step', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#bpm-input').fill('240');
  await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":240'));
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    const grid = { kind: 'drums', bars: 1, stepsPerBar: 16, drumLanes: [{ id: 'k', sound: 'bd', steps: [0, 8] }, { id: 'h', sound: 'hh', steps: [2, 6] }], notes: [] };
    const clip = { id: 'c', name: 'Beat', startBar: 0, lengthBars: 4, mode: 'grid', patternOverride: '', rawCode: '', grid };
    doc.tracks = [{ ...doc.tracks[0], name: 'Kit', clips: [clip] }];
    localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
  });
  await page.reload();
  const lanes = async () => {
    await page.waitForTimeout(800);
    return page.evaluate(() => JSON.parse(localStorage.getItem('patchcycle.autosave')!).tracks[0].clips[0].grid.drumLanes as { velocity?: object }[]);
  };
  await page.getByText('Beat', { exact: true }).dblclick();
  await page.getByRole('button', { name: 'Humanize', exact: true }).click();
  await page.getByRole('combobox', { name: 'Lane to change' }).selectOption('h');
  await page.getByRole('slider', { name: 'Raise or lower' }).fill('-30');
  expect((await lanes())[1].velocity).toBeUndefined();
  await page.getByRole('button', { name: 'Keep' }).click();
  const kept = await lanes();
  expect(Object.keys(kept[1].velocity!)).toEqual(['2', '6']);
  expect(kept[0].velocity).toBeUndefined();
  await page.keyboard.press('ControlOrMeta+z');
  expect((await lanes())[1].velocity).toBeUndefined();
  // and from the command palette
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('Humanize loudness');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('group', { name: 'Humanize loudness' })).toBeVisible();
  expect(errors).toEqual([]);
});
