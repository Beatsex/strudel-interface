import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('export a WAV from the top bar, one at a time', async ({ page }) => {
  await stubNetwork(page);
  // Holds the render until the test lets go, so the state in between can be checked. Reverbs render their short
  // impulse responses the same way and are left alone.
  await page.addInitScript(() => {
    const start = OfflineAudioContext.prototype.startRendering;
    OfflineAudioContext.prototype.startRendering = async function () {
      if (this.length > 10 * this.sampleRate) await new Promise<void>((resolve) => Object.assign(window, { finishRender: resolve }));
      return start.call(this);
    };
  });
  await page.goto('/');

  const button = page.locator('#export-wav-btn');
  await expect(button).toHaveAccessibleName('Export WAV (8 bars)');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  const download = page.waitForEvent('download');
  await button.click();
  await expect(button).toBeDisabled();
  await expect(button).toHaveAccessibleName('Rendering…');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeDisabled();
  await page.waitForFunction(() => 'finishRender' in window);
  await page.evaluate(() => (window as unknown as { finishRender: () => void }).finishRender());

  const file = await download;
  expect(file.suggestedFilename()).toBe('midnight-electro.wav');
  expect(readFileSync(await file.path()).toString('latin1', 0, 4)).toBe('RIFF');
  await expect(button).toBeEnabled();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
});

test('a failed export says so next to the button and can be tried again', async ({ page }) => {
  await stubNetwork(page);
  await page.addInitScript(() => {
    const start = OfflineAudioContext.prototype.startRendering;
    OfflineAudioContext.prototype.startRendering = function () {
      return this.length > 10 * this.sampleRate ? Promise.reject(new Error('Not enough memory')) : start.call(this);
    };
    // Only newest browsers can close an offline context
    Object.defineProperty(OfflineAudioContext.prototype, 'close', { value: undefined, writable: true });
  });
  await page.goto('/');

  const button = page.locator('#export-wav-btn');
  await button.click();
  const alert = page.locator('header').getByRole('alert');
  await expect(alert).toContainText('Not enough memory');
  await expect(button).toBeEnabled();
  await alert.getByRole('button').click();
  await expect(alert).toBeHidden();
  // The sound works again too
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(/^\d\d:\d:\d$/)).toHaveText(/^(?!01:1:)/);
});

for (const language of ['en', 'de', 'es', 'fr']) {
  test(`the top bar fits in ${language}`, async ({ page }) => {
    await stubNetwork(page);
    await page.addInitScript((id) => localStorage.setItem('patchcycle.language', id), language);
    await page.goto('/');
    const header = page.locator('header');
    const fits = async () => {
      for (const width of [1024, 1152, 1279, 1280, 1366, 1499, 1500, 1535, 1536, 1679, 1680, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        const problems = await header.evaluate((bar) => {
          const controls = [...bar.querySelectorAll<HTMLElement>('button, select, input, canvas')]
            .map((el) => ({ el, box: el.getBoundingClientRect() }))
            .filter(({ box }) => box.width > 0)
            .sort((a, b) => a.box.left - b.box.left);
          const name = (el: HTMLElement) => el.id || el.getAttribute('aria-label') || el.title || el.tagName;
          return controls.flatMap(({ el, box }, i) => {
            const before = controls[i - 1];
            return [
              ...(box.left < 0 || box.right > innerWidth ? [`${name(el)} is cut off`] : []),
              ...(before && before.box.right > box.left + 0.5 ? [`${name(before.el)} overlaps ${name(el)}`] : []),
              ...(el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1 ? [`${name(el)} cuts its text`] : []),
            ];
          });
        });
        expect(problems, `${width} px`).toEqual([]);
      }
    };
    await page.locator('#play-btn').click();
    // Playing with samples loaded shows the longest status text
    await expect(header.locator('span.text-emerald-300')).toBeAttached();
    await fits();
    // An error adds a badge at every width, so check the fullest state: break the raw-code clip, add a sample pack and play
    await page.locator('#bpm-input').fill('97');
    await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":97'));
    await page.evaluate(() => {
      const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
      for (const track of doc.tracks) for (const clip of track.clips) if (clip.mode === 'code') clip.rawCode = 'nope()';
      doc.customSamples = [{ id: 'smp', kind: 'url', url: 'https://samples.test/strudel.json' }];
      localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
    });
    await page.reload();
    await page.locator('#play-btn').click();
    await expect(header.getByTitle(/nope/)).toBeVisible();
    await fits();
  });
}
