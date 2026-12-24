import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('a failing autosave warns once, offers the Project and goes away when saving works again', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const bpm = page.locator('#bpm-input');
  const warning = page.getByRole('alert');
  // Autosave runs 500 ms after an edit; a later, longer timer in the same page always fires after it
  const autosaved = () => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));

  await bpm.fill('97');
  await autosaved();
  await expect(warning).toHaveCount(0);

  await page.evaluate(() => {
    const w = window as unknown as { setItem: Storage['setItem'] };
    w.setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await bpm.fill('98');
  await expect(warning).toContainText('Autosave failed');
  // Marks the element: screen readers would read a replaced warning again after every edit
  await warning.evaluate((el) => el.setAttribute('data-first', ''));

  await bpm.fill('99');
  await autosaved();
  await expect(warning).toHaveCount(1);
  await expect(warning).toHaveAttribute('data-first', '');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    warning.getByRole('button', { name: 'Download project (JSON)' }).click(),
  ]);
  expect(JSON.parse(readFileSync(await download.path(), 'utf8'))).toMatchObject({ bpm: 99 });

  await page.evaluate(() => {
    Storage.prototype.setItem = (window as unknown as { setItem: Storage['setItem'] }).setItem;
  });
  await bpm.fill('100');
  await expect(warning).toHaveCount(0);
  await page.reload();
  await expect(bpm).toHaveValue('100');
});
