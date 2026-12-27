import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('make the song longer and shorter without cutting a Clip', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const bars = page.getByRole('spinbutton', { name: 'Bars' });
  const loopEnd = page.locator('#loop-end-input');
  await expect(bars).toHaveValue('16');

  await bars.fill('32');
  await bars.press('Enter');
  await bars.press('ArrowUp');
  await expect(bars).toHaveValue('33');
  // The loop did not reach the end, so it stays
  await expect(loopEnd).toHaveValue('8');

  // Edits closer together than 400 ms are one Undo step
  await page.waitForTimeout(500);
  // The demo's Clips end at bar 8
  await bars.fill('3');
  await bars.press('Enter');
  await expect(bars).toHaveValue('8');
  await expect(page.getByRole('alert')).toContainText('A Clip ends at bar 8');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(bars).toHaveValue('33');
  await expect(page.getByRole('alert')).toBeHidden();
});
