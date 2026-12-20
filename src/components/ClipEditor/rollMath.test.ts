import { describe, expect, it } from 'vitest';
import type { TimelineClip, Track } from '../../types/project';
import { CHORD_TYPES, chordTones, ghostNotesFor, rampVelocities } from './rollMath';

const clip = (id: string, startBar: number, lengthBars: number, notes: Array<[string, number, number]>, bars: 1 | 2 | 4 = 1): TimelineClip => ({
  id,
  name: id,
  startBar,
  lengthBars,
  mode: 'grid',
  patternOverride: '',
  rawCode: '',
  grid: { kind: 'melodic', bars, stepsPerBar: 16, drumLanes: [], notes: notes.map(([pitch, step, length], i) => ({ id: `n${i}`, pitch, step, length })) },
});
const track = (id: string, color: string, clips: TimelineClip[]) => ({ id, color, clips }) as unknown as Track;

describe('ghostNotesFor', () => {
  const active = clip('a', 2, 4, [], 4);
  it('skips the active track and shows overlapping clips in local steps', () => {
    const tracks = [
      track('t1', 'red', [active]),
      track('t2', 'blue', [clip('b', 0, 8, [['c3', 0, 4], ['g3', 20, 2]], 2)]),
    ];
    // active bar 0 = timeline bar 2 -> clip b (2 bars loop) bar 0 -> steps 0..15
    expect(ghostNotesFor(tracks, 't1', active, 0).map((g) => [g.pitch, g.step, g.color])).toEqual([['c3', 0, 'blue']]);
    // active bar 1 = timeline bar 3 -> clip b bar 1 -> steps 16..31 -> local 4
    expect(ghostNotesFor(tracks, 't1', active, 1).map((g) => [g.pitch, g.step])).toEqual([['g3', 4]]);
  });
  it('collects over every timeline bar a looping 1-bar clip plays on, without repeats', () => {
    const loopy = clip('loopy', 1, 4, []); // 1-bar grid over bars 1..4
    const tracks = [track('t2', 'blue', [clip('late', 3, 2, [['c3', 0, 1]])])];
    expect(ghostNotesFor(tracks, 't1', loopy, 0).map((g) => g.pitch)).toEqual(['c3']);
    expect(ghostNotesFor(tracks, 't1', clip('early', 0, 2, []), 0)).toEqual([]);
  });
  it('ignores clips that do not cover the bar and clamps length to the bar end', () => {
    const tracks = [track('t2', 'blue', [clip('late', 6, 2, [['c3', 0, 1]]), clip('long', 0, 8, [['e3', 14, 6]])])];
    expect(ghostNotesFor(tracks, 't1', active, 0)).toEqual([expect.objectContaining({ pitch: 'e3', step: 14, length: 2 })]);
  });
});

describe('rampVelocities', () => {
  it('interpolates both directions, ends included', () => {
    expect([...rampVelocities(2, 0.2, 6, 1)]).toEqual([[2, 0.2], [3, 0.4], [4, 0.6], [5, 0.8], [6, 1]]);
    expect([...rampVelocities(6, 1, 4, 0.5)]).toEqual([[6, 1], [5, 0.75], [4, 0.5]]);
    expect([...rampVelocities(3, 0.3, 3, 0.9)]).toEqual([[3, 0.9]]);
  });
});

describe('chordTones', () => {
  it('stamps the intervals on the root, root first', () => {
    expect(chordTones(48, 'maj')).toEqual([48, 52, 55]);
    expect(chordTones(48, 'min7')).toEqual([48, 51, 55, 58]);
    expect(chordTones(48, '5')).toEqual([48, 55]);
    expect(CHORD_TYPES.every((c) => c.intervals[0] === 0)).toBe(true);
  });
  it('drops tones above the top row down an octave and never duplicates a pitch', () => {
    // root B (59) with the roll ending at 59: the third and fifth wrap below
    expect(chordTones(59, 'maj', 59)).toEqual([59, 51, 54]);
    expect(new Set(chordTones(59, 'maj7', 59)).size).toBe(4);
  });
});
