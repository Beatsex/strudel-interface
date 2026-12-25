import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { decodeWav } from '../src/agent/render/analyze';
import { stubNetwork } from './stubNetwork';

const exportPeak = async (page: Page) => {
  const download = page.waitForEvent('download');
  await page.locator('#export-wav-btn').click();
  const { channels } = decodeWav(readFileSync(await (await download).path()));
  return channels.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0));
};
const set = (page: Page, id: string, value: string) => page.locator(`input[data-midi-id="master:${id}"]`).fill(value, { force: true });

test('the master section shapes what is heard and exported, and comes back after a reload', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const master = page.getByRole('region', { name: 'Master' });
  const limiter = master.getByRole('button', { name: 'Limiter' });
  await expect(limiter).toHaveAttribute('aria-pressed', 'true');

  // Folded, the strip leaves room for the Tracks; its knobs open on demand and stay open after a reload
  const drive = master.getByRole('button', { name: 'Soft clip' });
  await expect(drive).toBeHidden();
  await master.getByRole('button', { name: 'More' }).click();
  await expect(drive).toBeVisible();

  // A fast tempo keeps the exports short
  await page.locator('#bpm-input').fill('240');
  // Fader up all the way against a low ceiling
  await set(page, 'gain', '1');
  await set(page, 'ceiling', '-12');
  const limited = Math.max(...(await exportPeak(page)));
  expect(limited).toBeLessThanOrEqual(10 ** (-12 / 20) + 1e-3);
  expect(limited).toBeGreaterThan(0.2);
  await limiter.click();
  expect(Math.max(...(await exportPeak(page)))).toBeGreaterThan(limited * 1.5);

  // The same chain runs live again after an export: closing the fader silences a mix that was loud
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const peak = master.getByRole('button', { name: /highest peak/ });
  await expect(peak).not.toHaveText('−∞');
  await set(page, 'gain', '0');
  // Give the fader and the meter's own fall-back time, then start a fresh peak
  await page.waitForTimeout(300);
  await peak.click();
  await page.waitForTimeout(500);
  await expect(peak).toHaveText('−∞');
  await set(page, 'gain', '0.5');
  await expect(peak).not.toHaveText('−∞');

  await page.waitForTimeout(600);
  await page.reload();
  await expect(limiter).toHaveAttribute('aria-pressed', 'false');
  await expect(drive).toBeVisible();
  await expect(page.locator('input[data-midi-id="master:gain"]')).toHaveValue('0.5');
});

test('the mixer shows whole channel strips beside the master', async ({ page }) => {
  await stubNetwork(page);
  const mixer = page.getByRole('complementary', { name: 'Track Mixer' });
  for (const [width, height, tracks] of [[1440, 900, ['Drums', 'Acid Bass']], [1920, 1080, ['Drums', 'Acid Bass', 'Pluck Arp', 'Atmos Pad']]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    for (const track of tracks) await expect(mixer.getByRole('button', { name: `Solo track: ${track}` })).toBeInViewport({ ratio: 1 });
  }
});
