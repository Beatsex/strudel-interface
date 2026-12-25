import { describe, expect, it } from 'vitest';
import { clonePreset, PRESET_PROJECTS } from './presets';
import type { ProjectDocument } from '../types/project';
import { carriesCode } from './carriesCode';

const plain = (): ProjectDocument => {
  const doc = clonePreset(PRESET_PROJECTS[0].id);
  return { ...doc, hydraCode: '', tracks: doc.tracks.slice(0, 1).map((t) => ({ ...t, clips: [] })) };
};

describe('carriesCode', () => {
  it('is false for a project without code', () => {
    expect(carriesCode(plain())).toBe(false);
  });

  it('leaves out the code the presets ship with', () => {
    for (const preset of PRESET_PROJECTS) expect(carriesCode(clonePreset(preset.id)), preset.name).toBe(false);
  });

  it.each<[string, (d: ProjectDocument) => void]>([
    ['a code module', (d) => (d.tracks[0].nodes[0].params.code = 'x()')],
    ['a code chain', (d) => (d.tracks[0].nodes[0].params.chain = '.rev()')],
    ['a code clip', (d) => d.tracks[0].clips.push({ id: 'c', name: 'c', startBar: 0, lengthBars: 1, mode: 'code', patternOverride: '', rawCode: 'x()' })],
    ['a Hydra sketch', (d) => (d.hydraCode = 'osc().out()')],
  ])('finds %s, also in a stored version', (_, add) => {
    const doc = plain();
    add(doc);
    expect(carriesCode(doc)).toBe(true);
    expect(carriesCode({ ...plain(), snapshots: { B: doc } } as never)).toBe(true);
  });
});
