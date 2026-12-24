import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('play, edit a Clip, reload and find the edit still there', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await stubNetwork(page);
  await page.goto('/');

  const clock = page.getByText(/^\d\d:\d:\d$/);
  await expect(clock).toHaveText('01:1:1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  // Past the first beat: the transport really runs, not just the button label
  await expect(clock).toHaveText(/^(?!01:1:)/);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(clock).toHaveText('01:1:1');

  await page.getByRole('button', { name: 'Clip Editor' }).click();
  await page.getByRole('button', { name: 'Start Empty Grid' }).click();
  const step = page.getByRole('button', { name: 'sbd step 2', exact: true });
  await expect(step).toHaveAttribute('aria-pressed', 'false');
  await step.click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');

  // Autosave runs 500 ms after the edit; a later, longer timer in the same page always fires after it
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));
  await page.reload();
  await page.getByRole('button', { name: 'Clip Editor' }).click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');

  expect(errors).toEqual([]);
});
