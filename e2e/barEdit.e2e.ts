import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('bars selected on the ruler are duplicated, inserted and deleted on all tracks', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const bars = page.getByRole('spinbutton', { name: 'Bars' });
  const total = Number(await bars.inputValue());
  const ruler = page.getByTitle('Click or drag to move the playhead. Shift+drag selects bars, right-click edits them.');
  const box = (await ruler.boundingBox())!;
  const barWidth = box.width / total;
  const at = (bar: number) => ({ x: box.x + barWidth * (bar + 0.5), y: box.y + box.height - 6 });

  await page.keyboard.down('Shift');
  await page.mouse.move(at(0).x, at(0).y);
  await page.mouse.down();
  await page.mouse.move(at(3).x, at(3).y);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  const toolbar = page.getByRole('toolbar', { name: 'Selected bars' });
  await expect(toolbar).toContainText('Bars 1–4');

  await toolbar.getByRole('button', { name: 'Duplicate bars' }).click();
  await expect(bars).toHaveValue(String(total + 4));
  await expect(toolbar).toContainText('Bars 5–8');

  await page.mouse.click(at(5).x, at(5).y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete bars' }).click();
  await expect(bars).toHaveValue(String(total));
  await expect(toolbar).toBeHidden();

  await page.mouse.click(at(1).x, at(1).y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Insert empty bars' }).click();
  await expect(bars).toHaveValue(String(total + 1));
  await page.keyboard.press('Escape');
  await expect(toolbar).toBeHidden();

  await page.keyboard.press('ControlOrMeta+z');
  await expect(bars).toHaveValue(String(total));
});
