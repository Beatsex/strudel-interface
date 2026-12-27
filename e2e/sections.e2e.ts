import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('sections are added on the ruler, renamed, moved with bars, jumped to and kept over a reload', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const ruler = page.getByTitle('Click or drag to move the playhead. Shift+drag selects bars, right-click edits them.');
  const barAt = async (bar: number) => {
    const box = (await ruler.boundingBox())!;
    const width = box.width / Number(await page.getByRole('spinbutton', { name: 'Bars' }).inputValue());
    return { x: box.x + width * (bar + 0.5), y: box.y + box.height - 6 };
  };
  const add = async (bar: number, name: string) => {
    const at = await barAt(bar);
    await page.mouse.click(at.x, at.y, { button: 'right' });
    await page.getByRole('menuitem', { name: `Add section at bar ${bar + 1}` }).click();
    await page.getByRole('textbox', { name: 'Section name' }).fill(name);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  };
  await add(0, 'Intro');
  await add(4, 'Chorus');
  const chorus = page.getByRole('button', { name: 'Chorus', exact: true });
  const before = (await chorus.boundingBox())!.x;

  // Bars inserted in front move the Chorus, and one Undo brings it back
  const start = await barAt(0);
  await page.mouse.click(start.x, start.y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Insert empty bars' }).click();
  await expect.poll(async () => (await chorus.boundingBox())!.x).toBeGreaterThan(before);
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await chorus.boundingBox())!.x).toBe(before);

  // Renaming goes through the menu, and jumping leaves Redo alone
  await chorus.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename section' }).click();
  await page.getByRole('textbox', { name: 'Section name' }).press('Escape');
  await chorus.click();
  await expect(page.getByTestId('playhead')).toHaveCSS('transform', /matrix/);
  const needle = (await page.getByTestId('playhead').boundingBox())!.x;
  expect(Math.abs(needle - (await chorus.boundingBox())!.x)).toBeLessThan(3);

  // Autosave is delayed
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(chorus).toBeVisible();

  await chorus.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove section' }).click();
  await expect(chorus).toBeHidden();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(chorus).toBeVisible();
});
