import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

/** The names and data of a stored (uncompressed) ZIP. */
function entries(zip: Buffer) {
  const out: { name: string; data: Buffer }[] = [];
  for (let at = 0; zip.readUInt32LE(at) === 0x04034b50; ) {
    const size = zip.readUInt32LE(at + 18);
    const start = at + 30 + zip.readUInt16LE(at + 26);
    out.push({ name: zip.toString('utf8', at + 30, start), data: zip.subarray(start, start + size) });
    at = start + size;
  }
  return out;
}

const peak = (wav: Buffer) => {
  let max = 0;
  for (let at = 44; at + 1 < wav.length; at += 2) max = Math.max(max, Math.abs(wav.readInt16LE(at)));
  return max / 32768;
};

test('export each Track as WAV and the notes as MIDI, without changing the Project', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const saved = () => page.evaluate(() => localStorage.getItem('patchcycle.autosave'));
  const before = await saved();
  const more = page.getByRole('button', { name: 'More exports' });

  await more.click();
  let download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Export each Track as WAV/ }).click();
  const zip = await download;
  expect(zip.suggestedFilename()).toBe('midnight-electro-stems.zip');
  const stems = entries(readFileSync(await zip.path()));
  expect(stems.map((s) => s.name)).toEqual(['01 Drums.wav', '02 Acid Bass.wav', '03 Pluck Arp.wav', '04 Atmos Pad.wav']);
  // The synths play without any download, so each of their files has sound of its own
  for (const stem of stems.slice(1)) expect(peak(stem.data), stem.name).toBeGreaterThan(0.01);

  await more.click();
  download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Export notes as MIDI/ }).click();
  const midi = await download;
  expect(midi.suggestedFilename()).toBe('midnight-electro.mid');
  const bytes = readFileSync(await midi.path());
  expect(bytes.toString('latin1', 0, 4)).toBe('MThd');
  // Tempo and time signature, then one MIDI track for each Track
  expect(bytes.readUInt16BE(10)).toBe(5);
  expect(bytes.toString('latin1')).toContain('Acid Bass');
  expect(bytes.length).toBeGreaterThan(1000);

  expect(await saved()).toBe(before);
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByText(/^\d\d:\d:\d$/)).toHaveText(/^(?!01:1:)/);
});

test('the Track files follow the automation lanes', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  // Autosave writes the Project after the first edit
  await page.locator('#bpm-input').fill('120');
  await page.waitForFunction(() => localStorage.getItem('patchcycle.autosave')?.includes('"bpm":120'));
  await page.evaluate(() => {
    const doc = JSON.parse(localStorage.getItem('patchcycle.autosave')!);
    // Acid Bass is silent for four bars and then jumps in; the Pluck Arp stays at zero throughout
    doc.tracks[1].automation = { volume: [[0, 0], [4, 0], [4, 1]] };
    doc.tracks[2].automation = { volume: [[0, 0]] };
    localStorage.setItem('patchcycle.autosave', JSON.stringify(doc));
  });
  await page.reload();

  await page.getByRole('button', { name: 'More exports' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: /^Export each Track as WAV/ }).click();
  const stems = entries(readFileSync(await (await download).path()));
  // At 120 BPM a bar takes 2 s; 48 kHz, stereo, 16 bit
  const seconds = (wav: Buffer, from: number, to: number) => Buffer.concat([wav.subarray(0, 44), wav.subarray(44 + from * 192_000, 44 + to * 192_000)]);
  expect(peak(seconds(stems[1].data, 0, 7))).toBeLessThan(0.001);
  expect(peak(seconds(stems[1].data, 9, 15))).toBeGreaterThan(0.01);
  expect(peak(stems[2].data)).toBeLessThan(0.001);
  expect(peak(stems[3].data)).toBeGreaterThan(0.01);
});
