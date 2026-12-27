import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test.use({ viewport: { width: 1440, height: 900 } });

test('copy, paste and drag clips to other tracks', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  await expect(page.locator('#add-drums-track-btn')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('combobox', { name: 'Type a command…' }).fill('New empty project');
  await page.keyboard.press('Enter');
  await expect(page.getByTitle('Double-click an empty bar to add a clip')).toHaveCount(0);
  await page.locator('#add-drums-track-btn').click();
  await page.locator('#add-synth-track-btn').click();
  await page.locator('#add-synth-track-btn').click();

  const lanes = page.getByTitle('Double-click an empty bar to add a clip');
  const clips = (lane: number) => lanes.nth(lane).locator('[data-clip]');
  const first = (await clips(1).first().boundingBox())!;
  const bar = (first.width + 4) / 4;
  const at = async (lane: number, barIndex: number) => {
    const box = (await lanes.nth(lane).boundingBox())!;
    return { x: box.x + (barIndex + 0.5) * bar, y: box.y + box.height / 2 };
  };
  const drag = async (lane: number, toLane: number, toBar: number) => {
    const from = (await clips(lane).first().boundingBox())!;
    await page.mouse.move(from.x + bar / 2, from.y + from.height / 2);
    await page.mouse.down();
    const to = await at(toLane, toBar);
    await page.mouse.move(to.x, to.y, { steps: 5 });
  };

  // A drop on a drum track is refused with a reason
  await drag(1, 0, 8);
  await expect(page.getByTestId('drop-preview')).toHaveText('These notes need a synth track');
  await page.mouse.up();
  await expect(page.getByRole('region', { name: 'Arrangement Timeline' }).getByRole('status')).toContainText('These notes need a synth track');
  await expect(clips(1)).toHaveCount(1);
  await expect(clips(0)).toHaveCount(1);

  // Let go below the lanes, a clip stays on its track
  const from = (await clips(1).first().boundingBox())!;
  const below = (await lanes.last().boundingBox())!;
  await page.mouse.move(from.x + bar / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + bar / 2, below.y + below.height + 60, { steps: 5 });
  await page.mouse.up();
  await expect(clips(1)).toHaveCount(1);
  await expect(clips(2)).toHaveCount(1);

  // On the other synth track it lands, as a Grid clip; one Undo takes the move back
  await drag(1, 2, 8);
  await page.mouse.up();
  await expect(clips(1)).toHaveCount(0);
  await expect(clips(2)).toHaveCount(2);
  await expect(clips(2).last()).toContainText('Grid');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(clips(1)).toHaveCount(1);
  await expect(clips(2)).toHaveCount(1);

  // Escape lets go of a dragged clip
  await drag(1, 2, 8);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(clips(1)).toHaveCount(1);

  // Keyboard: copy, click an empty bar, paste
  await clips(1).first().click();
  await page.keyboard.press('ControlOrMeta+c');
  const empty = await at(1, 9);
  await page.mouse.click(empty.x, empty.y);
  await expect(page.getByTestId('paste-mark')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+v');
  await expect(clips(1)).toHaveCount(2);
  expect((await clips(1).last().boundingBox())!.x).toBeCloseTo(first.x + 9 * bar, 0);

  // Menus: copy from the clip, paste at a bar of a lane
  await clips(0).first().click({ button: 'right', modifiers: ['Shift'] });
  await page.getByRole('menuitem', { name: 'Copy' }).click();
  const target = await at(0, 8);
  await page.mouse.click(target.x, target.y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Paste clip at bar 9' }).click();
  await expect(clips(0)).toHaveCount(2);
});
