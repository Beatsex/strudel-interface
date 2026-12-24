import { describe, expect, it } from 'vitest';
import { emptyProject, PRESET_PROJECTS } from '../store/presets';
import { createTrack } from '../store/newTrack';
import { createDefaultGrid, type ProjectDocument, type TimelineClip } from '../types/project';
import { compileProject } from './compileProject';

let id = 0;
const makeId = (p: string) => `${p}${++id}`;
const clip = (cid: string, startBar: number, over: Partial<TimelineClip> = {}): TimelineClip => ({
  id: cid, name: cid, startBar, lengthBars: 2, mode: 'track', patternOverride: '', rawCode: '', ...over,
});
const grid = createDefaultGrid('drums');
grid.drumLanes[0].steps = [0, 8];

function project(...clips: TimelineClip[]): ProjectDocument {
  const base = emptyProject();
  const track = createTrack(base, 'drums', makeId);
  return { ...base, tracks: [{ ...track, id: 'drums', clips }] };
}
const pieces = (doc: ProjectDocument) => {
  const { cleanCode, clipRanges } = compileProject(doc);
  return Object.fromEntries(clipRanges.map((r) => [r.clipId, cleanCode.slice(r.start, r.end)]));
};

describe('which code belongs to which Clip', () => {
  it('finds Clips playing the Patch, a pattern override, a Grid and raw code', () => {
    const found = pieces(
      project(
        clip('patch', 0),
        clip('pattern', 2, { mode: 'pattern', patternOverride: 'cp*3' }),
        clip('grid', 4, { mode: 'grid', grid }),
        clip('raw', 6, { mode: 'code', rawCode: 's("rim*5")\n  .fast(2)' }),
      ),
    );
    expect(found.patch).toMatch(/^s\("bd /);
    expect(found.pattern).toMatch(/^s\("cp\*3"\)/);
    expect(found.grid).toMatch(/^s\("sbd ~ ~ ~ ~ ~ ~ ~ sbd/);
    expect(found.raw).toBe('(s("rim*5")\n  .fast(2))');
  });

  it('covers a Clip that fills the whole loop, without the mixer code of its Track', () => {
    const doc = project(clip('only', 0, { lengthBars: 8, mode: 'pattern', patternOverride: 'cp*3' }));
    doc.tracks[0].mixer.gain = 0.5;
    expect(pieces(doc).only).toMatch(/^s\("cp\*3"\)(?!.*gain)/);
  });

  it('leaves out Clips that are not in the code: outside the loop or hidden by another', () => {
    const doc = project(clip('long', 0, { lengthBars: 4 }), clip('hidden', 1, { lengthBars: 1 }), clip('late', 12));
    expect(Object.keys(pieces(doc))).toEqual(['long']);
  });

  it('finds the right place in every preset, also after samples and Hydra code', () => {
    for (const preset of PRESET_PROJECTS) {
      const doc = { ...preset, hydraCode: 'osc("é")', customSamples: [{ id: 'x', kind: 'url' as const, url: 'github:a/b' }] };
      const { cleanCode, clipRanges } = compileProject(doc);
      expect(clipRanges.length).toBeGreaterThan(0);
      for (const r of clipRanges) {
        const before = cleanCode.slice(0, r.start);
        // A Clip's code follows its length in arrange(), or its Track's label
        expect(before.slice(before.lastIndexOf('\n') + 1), `${preset.name} ${r.clipId}`).toMatch(/^( {2}\[\d+, |\w+: )$/);
        const alone = compileProject({ ...doc, loopEnabled: true, loopStart: 0, loopEnd: 1, tracks: doc.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id === r.clipId).map((c) => ({ ...c, startBar: 0 })) })) });
        const a = alone.clipRanges.find((x) => x.clipId === r.clipId && x.trackId === r.trackId)!;
        expect(cleanCode.slice(r.start, r.end)).toBe(alone.cleanCode.slice(a.start, a.end));
      }
    }
  });
});
