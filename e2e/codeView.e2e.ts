import { expect, test, type Page } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test.use({ viewport: { width: 1440, height: 800 } });

test('selecting a Clip marks its code, scrolls to it, and changes nothing else', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const panel = page.getByRole('complementary', { name: 'Compiled Strudel Code Inspector' });
  const code = panel.locator('pre');
  const mark = code.locator('mark');
  const before = await code.textContent();
  const link = await panel.getByTitle('Open standalone code directly in strudel.cc').getAttribute('href');
  await expect(mark).toHaveCount(0);

  await page.getByText('Raw Code Shimmer').first().click();
  await expect(mark).toBeInViewport();
  await expect(mark).toHaveText(/^\(/);
  expect(await code.textContent()).toBe(before);
  expect(await panel.getByTitle('Open standalone code directly in strudel.cc').getAttribute('href')).toBe(link);

  await page.getByText('C Minor Riff').first().click();
  await expect(mark).toBeInViewport();
  await expect(mark).toHaveText(/^note\(/);

  await page.getByRole('button', { name: 'Close clip bar' }).click();
  await expect(mark).toHaveCount(0);
});

/** The code that is lit up right now. */
const lit = (page: Page) =>
  page.evaluate(() => [...(CSS.highlights.get('playing-notes') ?? [])].map((range) => (range as Range).toString()));

test('sounding notes light up beside the Clip mark, but not on muted Tracks or after Stop', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  await page.getByText('C Minor Riff').first().click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();

  const bassInMark = () =>
    page.waitForFunction(() =>
      [...(CSS.highlights.get('playing-notes') ?? [])].some((r) => /^[a-g]b?[12]$/.test(r.toString()) && document.querySelector('pre mark')!.contains(r.startContainer)),
    );
  await bassInMark();
  // Marking another Clip and back splits the text anew; the lights must follow
  await page.getByText('Four-on-Floor').first().click();
  await page.getByText('C Minor Riff').first().click();
  await bassInMark();

  for (const name of ['Drums', 'Pluck Arp', 'Atmos Pad', 'Acid Bass']) await page.getByRole('button', { name: `Mute track: ${name}` }).first().click();
  await expect.poll(() => lit(page)).toEqual([]);
  await page.waitForTimeout(700);
  expect(await lit(page)).toEqual([]);
  await page.getByRole('button', { name: 'Mute track: Acid Bass' }).first().click();
  await bassInMark();

  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect.poll(() => page.evaluate(() => CSS.highlights.has('playing-notes'))).toBe(false);
});

test('a long note stays lit while the Project is edited', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#preset-select').selectOption('ambient-drone');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(async () => (await lit(page)).length).toBeGreaterThan(0);
  const before = await lit(page);
  await page.locator('#bpm-input').fill('61');
  // The next frames, long before another note begins
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
  expect(await lit(page)).toEqual(expect.arrayContaining(before));
});

test('nothing lights up for people who prefer reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await stubNetwork(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(/^\d\d:3:\d$/)).toBeVisible();
  expect(await page.evaluate(() => CSS.highlights.has('playing-notes'))).toBe(false);
});
