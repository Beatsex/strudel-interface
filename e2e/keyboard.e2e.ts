import { test, expect } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('computer keys play the selected Track and record into a Grid Clip, undone in one step', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#bpm-input').fill('240');
  await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":240'));
  // one drum Track with no Clips yet
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    doc.tracks = [{ ...doc.tracks[0], name: 'Kit', clips: [] }];
    localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
  });
  await page.reload();
  const clips = async () => {
    await page.waitForTimeout(800);
    return page.evaluate(() => JSON.parse(localStorage.getItem('patchcycle.autosave')!).tracks[0].clips as unknown[]);
  };
  await page.getByText('Kit', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Play with the keyboard' }).click();
  await page.getByLabel('Count-in').uncheck();
  await page.locator('#record-notes-btn').click();
  await page.waitForTimeout(600);
  for (const key of ['a', 's']) {
    await page.keyboard.down(key);
    await page.waitForTimeout(150);
    await page.keyboard.up(key);
    await page.waitForTimeout(250);
  }
  await page.locator('#record-notes-btn').click();
  const taken = await clips();
  for (const sound of ['"sbd"', '"sd"']) expect(JSON.stringify(taken)).toContain(sound);
  await page.keyboard.press('Control+z');
  expect(await clips()).toEqual([]);
  // Shift+K leaves the keys to the shortcuts again
  await page.keyboard.press('Shift+K');
  await expect(page.locator('#record-notes-btn')).toBeHidden();
  expect(errors).toEqual([]);
});
