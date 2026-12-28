import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

test('a module knob gets a lane, and a duplicated clip takes its sweep along', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await stubNetwork(page);
  await page.goto('/');
  await page.locator('#bpm-input').fill('240');
  await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":240'));
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    const track = doc.tracks[1];
    track.clips = [{ ...track.clips[0], name: 'Riff', startBar: 0, lengthBars: 4 }];
    doc.tracks = [track];
    localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
  });
  await page.reload();
  const lanes = async () => {
    await page.waitForTimeout(800);
    return page.evaluate(() => JSON.parse(localStorage.getItem('patchcycle.autosave')!).tracks[0].automation as Record<string, number[][]> | undefined);
  };
  await page.getByRole('button', { name: /automation/i }).first().click();
  const select = page.getByRole('combobox', { name: /^Automation:/ });
  const cutoff = await select.locator('option', { hasText: 'Cutoff' }).first().getAttribute('value');
  await select.selectOption(cutoff!);
  const lane = page.getByTestId(`automation-${cutoff}`);
  const box = (await lane.boundingBox())!;
  const bar = (await page.getByText('Riff', { exact: true }).locator('xpath=ancestor::*[@data-clip]').boundingBox())!.width / 4;
  await lane.click({ position: { x: 2, y: box.height - 8 } });
  await lane.click({ position: { x: bar * 4, y: 8 } });
  expect((await lanes())![cutoff!].map((p) => p[0])).toEqual([0, 4]);
  await page.getByText('Riff', { exact: true }).click();
  await page.keyboard.press('ControlOrMeta+b');
  expect((await lanes())![cutoff!].map((p) => p[0])).toEqual([0, 4, 4, 8]);
  await page.keyboard.press('ControlOrMeta+z');
  expect((await lanes())![cutoff!].map((p) => p[0])).toEqual([0, 4]);
  expect(errors).toEqual([]);
});
