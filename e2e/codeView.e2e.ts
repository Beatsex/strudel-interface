import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test.use({ viewport: { width: 1440, height: 800 } });

test('selecting a Clip marks its code, scrolls to it, and changes nothing else', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const panel = page.getByRole('complementary', { name: 'Compiled Strudel Code Inspector' });
  const code = panel.locator('pre');
  const mark = code.locator('mark');
  const before = await code.textContent();
  const link = await panel.getByTitle('Open standalone code directly in strudel.cc').getAttribute('href');
  await expect(mark).toHaveCount(0);

  await page.getByText('Raw Code Shimmer').first().click();
  await expect(mark).toBeInViewport();
  await expect(mark).toHaveText(/^\(/);
  expect(await code.textContent()).toBe(before);
  expect(await panel.getByTitle('Open standalone code directly in strudel.cc').getAttribute('href')).toBe(link);

  await page.getByText('C Minor Riff').first().click();
  await expect(mark).toBeInViewport();
  await expect(mark).toHaveText(/^note\(/);

  await page.getByRole('button', { name: 'Close clip bar' }).click();
  await expect(mark).toHaveCount(0);
});
