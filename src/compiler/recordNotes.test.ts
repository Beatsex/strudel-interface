import { describe, expect, it } from 'vitest';
import { parseNote } from '../engine/midiLearn';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectDocument, Track } from '../types/project';
import { compileProject } from './compileProject';
import { recordNote, trackDrum, voiceProject, type PlayedKey } from './recordNotes';

const base = useProjectStore.getState().project;
const track = (id: string, clips: Track['clips'] = []): Track => ({ ...base.tracks[1], id, clips });
const project = (t: Track): ProjectDocument => ({ ...base, tracks: [t], totalBars: 8, loopEnabled: true, loopStart: 0, loopEnd: 8 });
let n = 0;
const record = (p: ProjectDocument, key: PlayedKey) => {
  const result = recordNote(p, p.tracks[0].id, key, (prefix) => `${prefix}${n++}`);
  return 'project' in result ? result.project : result.refused;
};
const clipsOf = (p: ProjectDocument | string) => (p as ProjectDocument).tracks[0].clips;

describe('recording played notes', () => {
  it('makes a Grid Clip where there is none and snaps the note to its steps', () => {
    const clips = clipsOf(record(project(track('t')), { start: 5.26, end: 5.5, note: 48 }));
    expect(clips.map((c) => [c.startBar, c.lengthBars, c.mode, c.grid!.bars])).toEqual([[4, 4, 'grid', 4]]);
    // Bar 6 of the song is the Clip's second bar
    expect(clips[0].grid!.notes.map((x) => [x.pitch, x.step, x.length])).toEqual([['c3', 20, 4]]);
  });

  it('adds to the Clip that is there, moves a note rounded up into the next bar and replaces a repeated pitch', () => {
    let p = record(project(track('t')), { start: 0, end: 0.5, note: 48 }) as ProjectDocument;
    p = record(p, { start: 0.99, end: 1.1, note: 50 }) as ProjectDocument;
    p = record(p, { start: 0.01, end: 0.2, note: 48, velocity: 0.5 }) as ProjectDocument;
    expect(clipsOf(p)).toHaveLength(1);
    expect(clipsOf(p)[0].grid!.notes.map((x) => [x.pitch, x.step, x.length, x.velocity])).toEqual([['d3', 16, 2, undefined], ['c3', 0, 3, 0.5]]);
  });

  it('puts a drum on its Lane and never changes a Clip that is not a Grid', () => {
    const drums = clipsOf(record(project(track('t')), { start: 0.5, end: 0.6, note: 'bd' }))[0].grid!;
    expect(drums.drumLanes.find((l) => l.sound === 'sbd')!.steps).toEqual([8]);
    const patch = track('t', [{ id: 'c', name: 'c', startBar: 0, lengthBars: 8, mode: 'track', patternOverride: '', rawCode: '' }]);
    expect(record(project(patch), { start: 1, end: 2, note: 48 })).toBe('clip');
  });

  it('plays one key through the Patch of the Track', () => {
    const code = compileProject(voiceProject(base, base.tracks[1], 55)!).cleanCode;
    expect(code).toContain('note("g3');
    expect(code).toContain('lpf(620)');
  });

  it('reads Note On and Note Off', () => {
    expect(parseNote([0x91, 60, 100])).toEqual({ channel: 2, note: 60, velocity: 100 });
    expect([parseNote([0x80, 60, 40])!.velocity, parseNote([0x90, 60, 0])!.velocity, parseNote([0xb0, 1, 1])]).toEqual([0, 0, null]);
  });
});

it('hears a drum key as the Lane it will be written to', () => {
  const grid = { kind: 'drums' as const, bars: 1 as const, stepsPerBar: 16, notes: [], drumLanes: [{ id: 'l', sound: 'sbd', steps: [0] }] };
  const kit = track('t', [{ id: 'c', name: 'c', startBar: 0, lengthBars: 1, mode: 'grid', patternOverride: '', rawCode: '', grid }]);
  expect(trackDrum(kit, 'bd')).toBe('sbd');
  expect(trackDrum(kit, 'sd')).toBe('sd');
});
