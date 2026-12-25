import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('an LFO module is wired to a knob, shaped on its wave, and taken off again', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await stubNetwork(page);
  await page.goto('/');
  await page.getByText('Acid Bass', { exact: true }).first().click();

  const cutoffLfo = page.getByRole('button', { name: 'Modulate Cutoff with an LFO' });
  await cutoffLfo.click();
  await expect(cutoffLfo).toHaveAttribute('aria-pressed', 'true');
  const wave = page.getByRole('slider', { name: /^LFO wave/ });
  await expect(wave).toHaveAttribute('aria-valuetext', 'depth 50%, phase 0%');
  await expect(page.getByLabel(/^What it moves on/)).toHaveValue('cutoff');

  // Wait for the view to settle around the new module before dragging
  await page.waitForTimeout(500);
  const box = (await wave.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 4, { steps: 4 });
  await page.mouse.up();
  await expect(wave).not.toHaveAttribute('aria-valuetext', /depth 50%/);

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(wave.locator('circle')).toHaveAttribute('visibility', 'visible');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  // The LFO can also move the mixer end of the patch
  await page.getByLabel('Move another module').selectOption({ label: 'Track Out' });
  await expect(page.getByLabel('What it moves on Track Out')).toHaveValue('pan');
  await page.getByRole('button', { name: 'Unplug from Track Out' }).click();

  await cutoffLfo.click();
  await expect(wave).toHaveCount(0);
  expect(errors).toEqual([]);
});
