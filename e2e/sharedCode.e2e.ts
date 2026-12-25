import { expect, test, type Page } from '@playwright/test';
import { deflateRawSync } from 'node:zlib';
import { stubNetwork } from './stubNetwork';

const song = {
  id: 'shared', name: 'Shared song', bpm: 120, beatsPerCycle: 4, totalBars: 1, loopStart: 0, loopEnd: 1, loopEnabled: true,
  hydraCode: '',
  tracks: [
    {
      id: 't', name: 'Lead', color: '#fff', orbit: 1, mixer: { gain: 0.8, pan: 0.5, muted: false, solo: false },
      nodes: [
        { id: 'code', type: 'rawCode', label: 'Code', position: { x: 0, y: 0 }, params: { code: '(globalThis.sharedCodeRan = true, silence)' } },
        { id: 'out', type: 'trackOut', label: 'Out', position: { x: 300, y: 0 }, params: {} },
      ],
      edges: [{ id: 'e', source: 'code', target: 'out' }],
      clips: [{ id: 'c', name: 'Clip', startBar: 0, lengthBars: 1, mode: 'track', patternOverride: '', rawCode: '' }],
    },
  ],
};

async function openLink(page: Page, accept: boolean) {
  await stubNetwork(page);
  const asked: string[] = [];
  page.on('dialog', (dialog) => {
    asked.push(dialog.message());
    void (accept ? dialog.accept() : dialog.dismiss());
  });
  await page.goto(`/#song=${deflateRawSync(JSON.stringify(song)).toString('base64url')}`);
  // The address is cleared once the question has been answered
  await expect(page).not.toHaveURL(/#song=/);
  return asked;
}

const projects = (page: Page) => page.getByRole('combobox', { name: 'Load Preset Project' });

test('a shared song with code stays closed, and its code does not run, when the listener says no', async ({ page }) => {
  const asked = await openLink(page, false);
  expect(asked).toEqual([expect.stringContaining('contains code')]);
  await expect(projects(page)).not.toContainText('Shared song');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(/^\d\d:\d:\d$/)).toHaveText(/^(?!01:1:)/);
  expect(await page.evaluate(() => 'sharedCodeRan' in globalThis)).toBe(false);
});

test('a shared song with code opens and plays after a yes', async ({ page }) => {
  await openLink(page, true);
  await expect(projects(page)).toContainText('Shared song');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => page.evaluate(() => 'sharedCodeRan' in globalThis)).toBe(true);
});
