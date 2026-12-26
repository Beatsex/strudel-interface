import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { stubNetwork, wavFile } from './stubNetwork';

const set = gzipSync(
  '<Ableton><LiveSet><Tracks><MidiTrack Id="1"><Name><EffectiveName Value="1-Night Bass" /></Name><DeviceChain><MainSequencer><ClipTimeable><ArrangerAutomation><Events>' +
    '<MidiClip Id="0" Time="0"><CurrentStart Value="0" /><CurrentEnd Value="16" /><Loop><LoopStart Value="0" /><LoopEnd Value="4" /><StartRelative Value="0" /><LoopOn Value="true" /></Loop>' +
    '<Notes><KeyTracks><KeyTrack Id="0"><Notes><MidiNoteEvent Time="0" Duration="1" Velocity="100" IsEnabled="true" /></Notes><MidiKey Value="36" /></KeyTrack></KeyTracks></Notes></MidiClip>' +
    '</Events></ArrangerAutomation></ClipTimeable></MainSequencer></DeviceChain></MidiTrack></Tracks></LiveSet></Ableton>',
);

test('open an Ableton Live Set: its tracks appear, with a note on what stayed behind', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Open project, MIDI file or Live Set' }).click();
  await (await chooser).setFiles({ name: 'night.als', mimeType: 'application/octet-stream', buffer: set });

  await expect(page.getByText('Night Bass', { exact: true }).first()).toBeVisible();
  const left = page.getByRole('status', { name: 'Imported from the Live Set' });
  await expect(left).toContainText('Effects, sends and automation were not taken along');
  await expect(left).toContainText('The open project keeps its tempo; the Live Set has 120 BPM');
  await left.getByRole('button', { name: 'OK' }).click();
  await expect(left).toBeHidden();
});

const withSample = (refs: string) =>
  gzipSync(
    '<Ableton><LiveSet><Tracks><MidiTrack Id="1"><Name><EffectiveName Value="1-Night Bass" /></Name><DeviceChain><MainSequencer><ClipTimeable><ArrangerAutomation><Events>' +
      '<MidiClip Id="0" Time="0"><CurrentStart Value="0" /><CurrentEnd Value="16" /><Loop><LoopStart Value="0" /><LoopEnd Value="4" /><StartRelative Value="0" /><LoopOn Value="true" /></Loop>' +
      '<Notes><KeyTracks><KeyTrack Id="0"><Notes><MidiNoteEvent Time="0" Duration="1" Velocity="100" IsEnabled="true" /></Notes><MidiKey Value="36" /></KeyTrack></KeyTracks></Notes></MidiClip>' +
      '</Events></ArrangerAutomation></ClipTimeable></MainSequencer><DeviceChain><Devices><OriginalSimpler Id="0">' +
      refs +
      '</OriginalSimpler></Devices></DeviceChain></DeviceChain></MidiTrack></Tracks></LiveSet></Ableton>',
  );

const fileRef = (name: string, size: number) =>
  `<SampleRef><FileRef><RelativePath Value="Samples/Imported/${name}" /><Path Value="/Users/x/${name}" /><OriginalFileSize Value="${size}" /></FileRef></SampleRef>`;

function tmpFolder(files: Record<string, Buffer>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'live-folder-'));
  const root = path.join(dir, 'Song Project');
  for (const [name, bytes] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), bytes);
  }
  return root;
}

test('open a Live project folder: its Set is found and missing sound files are named', async ({ page }) => {
  const als = withSample(fileRef('tone.wav', 4) + fileRef('gone.wav', 9));
  const dir = tmpFolder({ 'night.als': als, 'Backup/old.als': als, 'Samples/Imported/tone.wav': Buffer.from('abcd') });
  await stubNetwork(page);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Open Live project folder…' }).click();
  await (await chooser).setFiles(dir);
  await expect(page.getByText('Night Bass', { exact: true }).first()).toBeVisible();
  const left = page.getByRole('status', { name: 'Imported from the Live Set' });
  await expect(left).toContainText('Sound files not found in the project folder. Collect All and Save in Live, then import again: gone.wav');
  await expect(left).not.toContainText('tone.wav');
});

test('a folder with two Live Sets asks which one, and Cancel imports nothing', async ({ page }) => {
  const dir = tmpFolder({ 'A.als': set, 'B.als': set });
  await stubNetwork(page);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Open Live project folder…' }).click();
  await (await chooser).setFiles(dir);
  const dialog = page.getByRole('dialog', { name: 'Which Live Set should be imported?' });
  await expect(dialog.getByRole('button')).toHaveCount(3); // two Sets and Cancel
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status', { name: 'Imported from the Live Set' })).toBeHidden();
});

test('Escape closes the Set chooser even when focus is on the page', async ({ page }) => {
  const dir = tmpFolder({ 'A.als': set, 'B.als': set });
  await stubNetwork(page);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Open Live project folder…' }).click();
  await (await chooser).setFiles(dir);
  const dialog = page.getByRole('dialog', { name: 'Which Live Set should be imported?' });
  await expect(dialog).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('cancelling the folder dialog shows no error and imports nothing', async ({ page }) => {
  await stubNetwork(page);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Open Live project folder…' }).click();
  // Playwright has no cancel for a directory chooser; an empty folder gives the same empty pick
  await (await chooser).setFiles(fs.mkdtempSync(path.join(os.tmpdir(), 'live-empty-')));
  await expect(page.getByText('This folder holds no Live Set (.als)')).toBeHidden();
  await expect(page.getByRole('status', { name: 'Imported from the Live Set' })).toBeHidden();
});

test('a Simpler plays the folder’s own sample, also after a reload, and one Undo removes it', async ({ page }) => {
  const tone = wavFile(true);
  const als = withSample(
    `<MultiSamplePart><RootKey Value="36" /><SampleRef><FileRef><RelativePath Value="Samples/Imported/My Tone.wav" /><OriginalFileSize Value="${tone.length}" /></FileRef></SampleRef></MultiSamplePart>`,
  );
  const dir = tmpFolder({ 'night.als': als, 'Samples/Imported/My Tone.wav': tone });
  await stubNetwork(page);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Open Live project folder…' }).click();
  await (await chooser).setFiles(dir);
  await expect(page.getByText('Night Bass', { exact: true }).first()).toBeVisible();

  const sounds = async () => {
    await page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(page.getByRole('button', { name: /^Night Bass.*highest peak −?\d/ })).toBeVisible();
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
  };
  await page.keyboard.press('c');
  await expect(page.locator('body')).toContainText(".s('my_tone')");
  await sounds();
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator('body')).toContainText(".s('my_tone')");
  await sounds();

  await page.reload();
  const again = page.waitForEvent('filechooser');
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Open Live project folder…' }).click();
  await (await again).setFiles(dir);
  await expect(page.locator('body')).toContainText(".s('my_tone_2')");
  await page.keyboard.press('Control+z');
  await expect(page.locator('body')).not.toContainText(".s('my_tone_2')");
});

test('an audio clip from the folder sounds, also when Play starts in its middle, and is in the Clip Editor', async ({ page }) => {
  // Ten seconds of square wave, so that the clip is a long recording
  const short = wavFile(true);
  const tone = Buffer.concat([short.subarray(0, 44), ...Array.from({ length: 100 }, () => short.subarray(44))]);
  tone.writeUInt32LE(tone.length - 8, 4);
  tone.writeUInt32LE(tone.length - 44, 40);
  const als = gzipSync(
    '<Ableton><LiveSet><Tracks><AudioTrack Id="2"><Name><EffectiveName Value="1-Vocals" /></Name><DeviceChain><MainSequencer><Sample><ArrangerAutomation><Events>' +
      '<AudioClip Id="0"><CurrentStart Value="0" /><CurrentEnd Value="16" /><Loop><LoopStart Value="0" /><LoopEnd Value="10" /></Loop><IsWarped Value="false" />' +
      `<SampleRef><FileRef><RelativePath Value="Samples/vox.wav" /><OriginalFileSize Value="${tone.length}" /></FileRef></SampleRef></AudioClip>` +
      '</Events></ArrangerAutomation></Sample></MainSequencer></DeviceChain></AudioTrack></Tracks></LiveSet></Ableton>',
  );
  const dir = tmpFolder({ 'night.als': als, 'Samples/vox.wav': tone });
  await stubNetwork(page);
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#projects-toggle-btn').click();
  await page.getByRole('button', { name: 'Open Live project folder…' }).click();
  await (await chooser).setFiles(dir);
  await expect(page.getByText('Vocals', { exact: true }).first()).toBeVisible();

  // Bar 3 of 4 at 124 BPM: well inside the recording
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Vocals.*highest peak −?\d/ })).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();

  await page.getByText('Audio', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Clip Editor' }).click();
  await expect(page.getByRole('cell', { name: 'vox', exact: true })).toBeVisible();
});
