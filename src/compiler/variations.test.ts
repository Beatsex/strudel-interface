import { describe, expect, it } from 'vitest';
import { createDefaultGrid, type ClipGrid, type DrumLane, type MelodicNote } from '../types/project';
import { compileGridToMini } from './compileGrid';
import { VARIATIONS, varyGrid } from './variations';

let id = 0;
const makeId = (p: string) => `${p}${++id}`;
const lane = (sound: string, steps: number[], over: Partial<DrumLane> = {}): DrumLane => ({ id: sound, sound, steps, ...over });
const drums = (lanes: DrumLane[], over: Partial<ClipGrid> = {}): ClipGrid => ({ kind: 'drums', bars: 1, stepsPerBar: 16, drumLanes: lanes, notes: [], ...over });
const notes = (list: Array<[string, number, number]>, bars: ClipGrid['bars'] = 1): ClipGrid => ({
  kind: 'melodic', bars, stepsPerBar: 16, drumLanes: [],
  notes: list.map(([pitch, step, length], i): MelodicNote => ({ id: `n${i}`, pitch, step, length, velocity: 0.5 })),
});
const steps = (grid: ClipGrid) => grid.drumLanes.map((l) => l.steps);
const played = (grid: ClipGrid) => grid.notes.map((n) => [n.pitch, n.step, n.length]).sort((a, b) => Number(a[1]) - Number(b[1]) || (a[0] < b[0] ? -1 : 1));

describe('drum variations', () => {
  const beat = drums([lane('bd', [0, 4, 8, 12]), lane('sd', [4, 12]), lane('hh', [0, 2, 4, 6, 8, 10, 12, 14]), lane('cr', [0])]);

  it('busier adds hits in every second gap', () => {
    expect(steps(varyGrid(beat, 'busier', makeId))).toEqual([[0, 4, 6, 8, 12, 14], [4, 12, 14], [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15], [0, 8]]);
  });
  it('sparser drops every second hit of a bar, never the only one', () => {
    expect(steps(varyGrid(beat, 'sparser', makeId))).toEqual([[0, 8], [4], [0, 4, 8, 12], [0]]);
  });
  it('half-time spreads the first half over the whole Grid', () => {
    expect(steps(varyGrid(beat, 'half-time', makeId))).toEqual([[0, 8], [8], [0, 4, 8, 12], [0]]);
    expect(steps(varyGrid(drums([lane('bd', [0, 12, 16, 28])], { bars: 2 }), 'half-time', makeId))).toEqual([[0, 24]]);
  });
  it('shifted moves everything an eighth later and wraps around the end', () => {
    expect(steps(varyGrid(beat, 'shifted', makeId))).toEqual([[2, 6, 10, 14], [6, 14], [0, 2, 4, 6, 8, 10, 12, 14], [2]]);
    expect(steps(varyGrid(drums([lane('bd', [0, 31])], { bars: 2 }), 'shifted', makeId))).toEqual([[1, 2]]);
    expect(steps(varyGrid(drums([lane('bd', [0, 3])], { stepsPerBar: 4 }), 'shifted', makeId))).toEqual([[0, 1]]);
  });
  it('reversed plays the Grid backwards', () => {
    expect(steps(varyGrid(drums([lane('bd', [0, 3, 15])]), 'reversed', makeId))).toEqual([[0, 12, 15]]);
    expect(steps(varyGrid(drums([lane('bd', [0, 17])], { bars: 2 }), 'reversed', makeId))).toEqual([[14, 31]]);
  });

  it('takes chance, pitch and length along and leaves the Lane settings alone', () => {
    const tuned = lane('sine', [0, 14], { gain: 0.4, muted: true, source: 's1', chance: { 0: 0.5 }, pitch: { 0: 'e2' }, length: { 0: 3 } });
    const [back] = varyGrid(drums([tuned]), 'reversed', makeId).drumLanes;
    expect(back).toEqual({ ...tuned, steps: [1, 13], chance: { 13: 0.5 }, pitch: { 13: 'e2' }, length: { 13: 3 } });
    const [busy] = varyGrid(drums([{ ...tuned, steps: [0], length: { 0: 16 } }]), 'busier', makeId).drumLanes;
    expect(busy).toMatchObject({ steps: [0, 8], chance: { 0: 0.5, 8: 0.5 }, pitch: { 0: 'e2', 8: 'e2' }, length: { 0: 8, 8: 8 } });
  });
});

describe('note variations', () => {
  it('busier repeats a chord halfway and shortens it to make room', () => {
    const grid = varyGrid(notes([['c3', 0, 16], ['e3', 0, 16]]), 'busier', makeId);
    expect(played(grid)).toEqual([['c3', 0, 8], ['e3', 0, 8], ['c3', 8, 8], ['e3', 8, 8]]);
    expect(new Set(grid.notes.map((n) => n.id)).size).toBe(4);
    expect(grid.notes.every((n) => n.velocity === 0.5)).toBe(true);
  });
  it('busier leaves a note held under others alone', () => {
    expect(played(varyGrid(notes([['c2', 0, 16], ['e3', 0, 4], ['g3', 4, 12]]), 'busier', makeId))).toEqual([['c2', 0, 16], ['e3', 0, 4], ['g3', 4, 6], ['g3', 10, 6]]);
  });
  it('sparser drops whole chords', () => {
    expect(played(varyGrid(notes([['c3', 0, 4], ['e3', 0, 4], ['d3', 4, 4], ['f3', 8, 4]]), 'sparser', makeId))).toEqual([['c3', 0, 4], ['e3', 0, 4], ['f3', 8, 4]]);
  });
  it('half-time doubles lengths and cuts them at the bar line', () => {
    expect(played(varyGrid(notes([['c3', 0, 2], ['d3', 6, 6], ['e3', 8, 4]]), 'half-time', makeId))).toEqual([['c3', 0, 4], ['d3', 12, 4]]);
  });
  it('shifted cuts a note at the bar line and brings the last ones round', () => {
    expect(played(varyGrid(notes([['c3', 12, 4], ['d3', 15, 1]]), 'shifted', makeId))).toEqual([['d3', 1, 1], ['c3', 14, 2]]);
  });
  it('reversed keeps every note the same length, up to the edges', () => {
    expect(played(varyGrid(notes([['c3', 0, 4], ['d3', 15, 1], ['e3', 4.5, 0.5]]), 'reversed', makeId))).toEqual([['d3', 0, 1], ['e3', 11, 0.5], ['c3', 12, 4]]);
    // Sounds until the bar line only, so that is what is turned round
    expect(played(varyGrid(notes([['c3', 12, 9]], 2), 'reversed', makeId))).toEqual([['c3', 16, 4]]);
  });
});

describe('every variation', () => {
  it.each(VARIATIONS)('%s copes with empty Grids, keeps the length and hits outside it, and still compiles', (kind) => {
    for (const gridKind of ['drums', 'melodic'] as const) {
      const empty = createDefaultGrid(gridKind);
      expect(varyGrid(empty, kind, makeId)).toEqual(empty);
    }
    // A Grid shortened to one bar still holds the later ones
    const short = drums([lane('bd', [0, 5, 20])]);
    const varied = varyGrid(short, kind, makeId);
    expect(varied).toMatchObject({ bars: 1, stepsPerBar: 16 });
    expect(varied.drumLanes[0].steps.filter((s) => s >= 16)).toEqual([20]);
    const tune = varyGrid(notes([['c3', 3, 2], ['c4', 30, 2]]), kind, makeId);
    expect(tune.notes.filter((n) => n.step >= 16)).toEqual([expect.objectContaining({ pitch: 'c4', step: 30, length: 2 })]);
    for (const res of [{ stepsPerBar: 12 }, { stepsPerBar: 11, dotted: true }, { stepsPerBar: 1 }]) {
      const grid = varyGrid(drums([lane('bd', [0])], res), kind, makeId);
      expect(compileGridToMini(grid)).toContain('bd');
      expect(grid.drumLanes[0].steps.every((s) => Number.isInteger(s) && s >= 0 && s < res.stepsPerBar)).toBe(true);
    }
  });
});
