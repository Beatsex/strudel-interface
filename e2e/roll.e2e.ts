import { test, expect } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('a rolled beat is tried out, kept as ordinary steps and undone in one step', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#bpm-input').fill('240');
  await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":240'));
  // one drum Track with an empty Grid Clip
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    const grid = { kind: 'drums', bars: 1, stepsPerBar: 16, drumLanes: [], notes: [] };
    const clip = { id: 'c', name: 'Empty', startBar: 0, lengthBars: 4, mode: 'grid', patternOverride: '', rawCode: '', grid };
    doc.tracks = [{ ...doc.tracks[0], name: 'Kit', clips: [clip] }];
    localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
  });
  await page.reload();
  const lanes = async () => {
    await page.waitForTimeout(800);
    return page.evaluate(() => JSON.parse(localStorage.getItem('patchcycle.autosave')!).tracks[0].clips[0].grid.drumLanes as { steps: number[] }[]);
  };
  await page.getByText('Empty', { exact: true }).dblclick();
  const roll = page.getByRole('combobox', { name: 'Roll the dice' });
  await roll.selectOption('beat');
  await page.getByRole('button', { name: 'Roll again' }).click();
  expect(await lanes()).toEqual([]);
  await page.getByRole('button', { name: 'Keep' }).click();
  expect((await lanes()).flatMap((l) => l.steps).length).toBeGreaterThan(0);
  await page.keyboard.press('Control+z');
  expect(await lanes()).toEqual([]);
  // the command palette rolls too
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('New drum beat');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Keep' })).toBeVisible();
  expect(errors).toEqual([]);
});
