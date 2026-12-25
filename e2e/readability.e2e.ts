import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

for (const [width, height] of [[1440, 900], [1920, 1080]] as const) {
  test(`the fader scale's 0 sits where the knob is at 0 dB (${width}×${height})`, async ({ page }) => {
    await stubNetwork(page);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const master = page.getByRole('region', { name: 'Master' });
    const fader = (await master.locator('input[data-midi-id="master:gain"]').boundingBox())!;
    // The knob is 12 px tall and travels from one end of the input to the other
    const knob = fader.y + 6 + (1 - Math.sqrt(0.5)) * (fader.height - 12);
    const zero = (await master.locator('[data-db="0"]').boundingBox())!;
    expect(Math.abs(zero.y + zero.height / 2 - knob)).toBeLessThan(1.5);
  });

  test(`the arrangement's hints and empty-project text are not cut off (${width}×${height})`, async ({ page }) => {
    await stubNetwork(page);
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('region', { name: 'Master' })).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.keyboard.type('New empty project');
    await page.keyboard.press('Enter');
    for (const text of [/^No tracks yet/, /^Drop samples on drum lanes$/]) {
      await expect(page.getByText(text)).toBeInViewport({ ratio: 0.99 });
      // Inside its scroller, not merely inside the window
      expect(
        await page.getByText(text).evaluate((el) => {
          const box = el.getBoundingClientRect();
          const view = el.closest('.screen')!.getBoundingClientRect();
          return box.right <= view.right && box.bottom <= view.bottom;
        }),
      ).toBe(true);
    }
  });
}
