import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('change the time signature, undo it, and find it after a reload', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');

  const select = page.getByLabel('Time signature');
  const bpm = page.getByLabel('BPM');
  const tempo = await bpm.inputValue();
  await expect(select).toHaveValue('4/4');

  await select.selectOption('7/8');
  await expect(bpm).toHaveValue(tempo);
  // The clock counts seven eighths. Checked every frame, since a beat is shorter than the retry interval of expect
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.waitForFunction(() => /\b\d\d:7:\d\b/.test(document.querySelector('header')!.innerText));
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  await page.getByRole('button', { name: /^Undo/ }).click();
  await expect(select).toHaveValue('4/4');

  await select.selectOption('6/8');
  // Autosave runs 500 ms after the edit; a later, longer timer in the same page always fires after it
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));
  await page.reload();
  await expect(select).toHaveValue('6/8');
});
