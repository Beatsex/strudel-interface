import { gzipSync } from 'node:zlib';
import { expect, test } from '@playwright/test';
import { stubNetwork } from './stubNetwork';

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
