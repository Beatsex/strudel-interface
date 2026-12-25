import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('store A and B, compare them while playing, and find them again after a reload', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  // Autosave runs 500 ms after an edit; a later, longer timer in the same page always fires after it
  const autosaved = () => page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));
  const versions = page.getByRole('group', { name: 'Versions A and B' });
  const slot = (name: 'A' | 'B') => versions.locator(`button:text-is("${name}")`);
  const bpm = page.locator('#bpm-input');
  const clock = page.getByText(/^\d\d:\d:\d$/);

  await slot('A').click();
  await expect(slot('A')).toHaveAttribute('aria-pressed', 'true');
  await bpm.fill('90');
  await expect(versions).toContainText('Changed');
  await slot('B').click();
  await expect(slot('B')).toHaveAttribute('aria-pressed', 'true');
  await expect(versions).not.toContainText('Changed');

  // Both are stored: switching asks nothing, and the music plays on from where it is
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(clock).toHaveText(/^02:/);
  await slot('A').click();
  await expect(bpm).toHaveValue('124');
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 400)));
  await expect(clock).toHaveText(/^0[2-4]:/);
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();

  // A change that is stored nowhere is not replaced without asking, and Undo brings it back
  await bpm.fill('111');
  await slot('B').click();
  const ask = page.getByRole('alertdialog');
  await expect(ask).toContainText('neither as A nor as B');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(bpm).toHaveValue('111');
  await slot('B').click();
  await ask.getByRole('button', { name: 'Switch to B' }).click();
  await expect(bpm).toHaveValue('90');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(bpm).toHaveValue('111');
  await expect(versions).toContainText('Changed');

  // Storing over a version says so
  await versions.getByRole('button', { name: 'Store version' }).click();
  await versions.getByRole('button', { name: 'Replace A with the current version' }).click();
  await expect(slot('A')).toHaveAttribute('aria-pressed', 'true');

  await autosaved();
  await page.reload();
  await expect(slot('A')).toHaveAttribute('aria-pressed', 'true');
  await slot('B').click();
  await expect(bpm).toHaveValue('90');

  await page.locator('#preset-select').selectOption('synthwave');
  await expect(slot('A')).toHaveAttribute('aria-pressed', 'false');
  await slot('A').click();
  await expect(slot('A')).toHaveAttribute('aria-pressed', 'true');
  await expect(versions).not.toContainText('Changed');
});

test('storing a variation that is only tried out keeps it, and Undo reaches what was there before', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const versions = page.getByRole('group', { name: 'Versions A and B' });
  const pads = page.locator('[data-pad][aria-pressed="true"]');
  await versions.getByRole('button', { name: 'Store the current version as B' }).click();
  await page.getByRole('button', { name: 'Clip Editor' }).click();
  await page.getByRole('button', { name: 'Make editable' }).click();
  const own = await pads.count();
  await page.getByLabel('Variation').selectOption('Sparser');
  await versions.getByRole('button', { name: 'Store the current version as A' }).click();
  await expect(page.getByLabel('Variation')).toHaveValue('');
  const sparser = await pads.count();
  expect(sparser).toBeLessThan(own);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(pads).toHaveCount(own);

  // Leaving one that is stored nowhere asks, and Undo brings it back
  await page.getByLabel('Variation').selectOption('Sparser');
  await expect(versions).not.toContainText('Changed');
  await page.getByLabel('Variation').selectOption('Reversed');
  await expect(versions).toContainText('Changed');
  const reversed = await pads.evaluateAll((els) => els.map((el) => el.getAttribute('data-pad')));
  await versions.getByRole('button', { name: 'Switch to version B' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Switch to B' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => pads.evaluateAll((els) => els.map((el) => el.getAttribute('data-pad')))).toEqual(reversed);
});

test('says so when the browser has room for the Project but not for its versions', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  await page.evaluate(() => {
    const { setItem } = Storage.prototype;
    Storage.prototype.setItem = function (key, value) {
      if (value.includes('"A":')) throw new DOMException('full', 'QuotaExceededError');
      setItem.call(this, key, value);
    };
  });
  await page.locator('#bpm-input').fill('97');
  await page.getByRole('button', { name: 'Store the current version as A' }).click();
  await expect(page.getByRole('alert')).toContainText('versions A and B are gone when you close this tab');
  await page.reload();
  await expect(page.locator('#bpm-input')).toHaveValue('97');
});
