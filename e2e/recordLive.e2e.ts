import { expect, test, type Page } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

interface Bars { name: string; startBar: number; lengthBars: number }
/** The Clips of a Track in the autosaved Project, once the edit before it is stored. */
async function clips(page: Page, track: string): Promise<Bars[]> {
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));
  return page.evaluate((name) => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave') ?? '{}') as { tracks: { name: string; clips: Bars[] }[] };
    return doc.tracks.find((t) => t.name === name)!.clips.map(({ name: n, startBar, lengthBars }) => ({ name: n, startBar, lengthBars }));
  }, track);
}

/** Waits, frame by frame, until the clock shows this bar and beat. */
const reached = (page: Page, beat: string) =>
  page.waitForFunction((b) => [...document.querySelectorAll('span')].some((el) => el.textContent?.startsWith(`${b}:`)), beat);

test('record launches while playing, stop, undo in one step, and put the recording where it was heard', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  // One bar per second
  await page.locator('#bpm-input').fill('240');
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  const live = page.getByRole('region', { name: 'Live performance' });
  const own = [{ name: 'Four-on-Floor', startBar: 0, lengthBars: 4 }, { name: 'Breakbeat Fill', startBar: 4, lengthBars: 4 }];

  await live.getByRole('button', { name: 'Four-on-Floor' }).click();
  await live.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(live.getByRole('button', { name: 'Waiting for Play' })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(live.getByRole('button', { name: 'Stop recording' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Recording' })).toBeVisible();

  await reached(page, '02:1');
  await live.getByRole('button', { name: 'Breakbeat Fill' }).click();
  await live.getByRole('button', { name: 'C Minor Riff' }).click();
  await reached(page, '04:1');
  await live.getByRole('button', { name: 'Stop Drums' }).click();
  await reached(page, '05:3');
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  await expect(live.getByRole('status')).toContainText('Recorded to bars 9–13, behind your existing Clips');
  await expect(live.getByRole('button', { name: 'Record', exact: true })).toBeVisible();
  const drums = (from: number) => [{ name: 'Four-on-Floor', startBar: from, lengthBars: 2 }, { name: 'Breakbeat Fill', startBar: from + 2, lengthBars: 2 }];
  expect(await clips(page, 'Drums')).toEqual([...own, ...drums(8)]);
  expect((await clips(page, 'Acid Bass')).at(-1)).toEqual({ name: 'C Minor Riff', startBar: 10, lengthBars: 3 });

  await live.getByRole('button', { name: 'Replace bars 1–5 with it' }).click();
  await expect(live.getByRole('status')).toContainText('Recorded to bars 1–5.');
  expect(await clips(page, 'Drums')).toEqual([{ name: 'Breakbeat Fill', startBar: 5, lengthBars: 3 }, ...drums(0)]);

  // One step, whichever place it ended up in
  await page.getByRole('button', { name: 'Undo' }).click();
  expect(await clips(page, 'Drums')).toEqual(own);
});

test('recording started while playing ends with its button, and the music plays on', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#bpm-input').fill('240');
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  const live = page.getByRole('region', { name: 'Live performance' });
  await live.getByRole('button', { name: 'Four-on-Floor' }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await reached(page, '03:2');
  await live.getByRole('button', { name: 'Record', exact: true }).click();
  await reached(page, '04:2');
  await live.getByRole('button', { name: 'Stop recording' }).click();
  await expect(live.getByRole('status')).toContainText('Recorded to bars 9–10');
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  // Replacing would cut off the launched Clip
  const replace = live.getByRole('button', { name: 'Replace bars 3–4 with it' });
  await expect(replace).toBeDisabled();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(replace).toBeEnabled();

  // Any other edit withdraws the offer, which would undo that edit
  await page.locator('#bpm-input').fill('200');
  await expect(replace).toBeHidden();
});

test('opening another Project while recording keeps the recording in the one before', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#bpm-input').fill('240');
  await page.getByRole('button', { name: 'Live', exact: true }).click();
  const live = page.getByRole('region', { name: 'Live performance' });
  // With Live mode off there are no launches to record
  await expect(live.getByRole('button', { name: 'Record', exact: true })).toBeDisabled();
  await live.getByRole('button', { name: 'Four-on-Floor' }).click();
  await live.getByRole('button', { name: 'Record', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await reached(page, '02:3');
  await page.locator('#preset-select').selectOption('synthwave');
  await expect(live.getByRole('status')).toContainText('The recording is kept there');
  await page.getByRole('button', { name: 'Undo' }).click();
  expect((await clips(page, 'Drums')).at(-1)).toEqual({ name: 'Four-on-Floor', startBar: 8, lengthBars: 2 });
  await page.getByRole('button', { name: 'Undo' }).click();
  expect(await clips(page, 'Drums')).toHaveLength(2);
});
