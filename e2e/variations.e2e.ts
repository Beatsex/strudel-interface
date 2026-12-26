import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('try a variation while playing, cancel it, then keep one as a single undo step', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await stubNetwork(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Clip Editor' }).click();
  await expect(page.getByText('need a Grid first')).toBeVisible();
  await page.getByRole('button', { name: 'Make editable' }).click();

  const code = page.getByRole('complementary', { name: 'Compiled Strudel Code Inspector' }).locator('pre');
  const own = await code.innerText();
  const pads = page.locator('[data-pad][aria-pressed="true"]');
  const ownPads = await pads.count();
  const pick = page.getByLabel('Variation');
  const clock = page.getByText(/^\d\d:\d:\d$/);
  const saved = () => page.evaluate(() => localStorage.getItem('patchcycle.autosave'));
  await page.waitForTimeout(600);
  const stored = await saved();
  const undo = page.getByRole('button', { name: 'Undo' });

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(clock).not.toHaveText('01:1:1');
  await pick.selectOption('Sparser');
  await expect(code).not.toHaveText(own, { useInnerText: true });
  expect(await pads.count()).toBeLessThan(ownPads);
  const at = await clock.innerText();
  await expect.poll(() => clock.innerText()).not.toBe(at);
  await expect(clock).not.toHaveText('01:1:1');
  // Only tried out: neither stored nor editable
  await page.waitForTimeout(600);
  expect(await saved()).toBe(stored);
  await expect(pads.first().click({ timeout: 300 })).rejects.toThrow();

  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(code).toHaveText(own, { useInnerText: true });
  await expect(pads).toHaveCount(ownPads);
  await expect(pick).toBeFocused();

  await pick.selectOption('Reversed');
  await page.getByRole('button', { name: 'Keep' }).click();
  await expect(code).not.toHaveText(own, { useInnerText: true });
  await expect(pick).toHaveValue('');
  // Edits less than 400 ms apart count as one undo step
  await page.waitForTimeout(500);
  await pads.first().click();
  await undo.click();
  await undo.click();
  await expect(code).toHaveText(own, { useInnerText: true });
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();

  // Leaving the editor drops what was not kept
  await pick.selectOption('Busier');
  await page.getByRole('button', { name: 'Patch', exact: true }).click();
  await expect(code).toHaveText(own, { useInnerText: true });
});
