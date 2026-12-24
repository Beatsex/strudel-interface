import { expect, it } from 'vitest';
import { clonePreset } from './presets';
import { useProjectStore } from './useProjectStore';

it('importProject keeps references to local samples and drops anything malformed', () => {
  const samples = [
    { id: 'a', kind: 'url', url: 'github:x/y' },
    { id: 'b', kind: 'file', name: 'kick', fileName: 'Kick.wav', blobUrl: 'blob:dead' }, // exported by older versions
    { id: 'c', kind: 'file', name: '_base', fileName: 'x.wav' },
    { id: 'd', kind: 'file', name: 'no_file_name' },
    null,
  ];
  useProjectStore.getState().importProject({ ...clonePreset('midnight-electro'), customSamples: samples as never });
  expect(useProjectStore.getState().project.customSamples).toEqual([
    samples[0],
    { id: 'b', kind: 'file', name: 'kick', fileName: 'Kick.wav' },
  ]);
});
