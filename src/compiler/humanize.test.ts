import { describe, expect, it } from 'vitest';
import { createDefaultGrid } from '../types/project';
import { humanizeGrid } from './humanize';

const note = (id: string, velocity?: number) => ({ id, pitch: 'c3', step: 0, length: 1, velocity });
const melodic = { ...createDefaultGrid('melodic'), notes: [note('a', 0.5), note('b', 0.5), note('c')] };

describe('humanize', () => {
  it('moves only the selected notes, the same way every time', () => {
    const settings = { vary: 0.2, level: 0, seed: 7, noteIds: new Set(['a']) };
    const [a, b, c] = humanizeGrid(melodic, settings).notes;
    expect(a.velocity).not.toBe(0.5);
    expect(Math.abs(a.velocity! - 0.5)).toBeLessThanOrEqual(0.2);
    expect([b, c]).toEqual(melodic.notes.slice(1));
    expect(humanizeGrid(melodic, settings).notes[0]).toEqual(a);
  });

  it('raises and lowers all of them together, and stores full loudness as nothing', () => {
    const notes = humanizeGrid(melodic, { vary: 0, level: 0.5, seed: 1 }).notes;
    expect(notes.map((n) => n.velocity)).toEqual([undefined, undefined, undefined]);
    expect(humanizeGrid(melodic, { vary: 0, level: -0.25, seed: 1 }).notes.map((n) => n.velocity)).toEqual([0.25, 0.25, 0.75]);
  });

  it('changes the hits of one drum Lane', () => {
    const grid = { ...createDefaultGrid('drums'), drumLanes: [{ id: 'k', sound: 'bd', steps: [0, 4] }, { id: 's', sound: 'sd', steps: [4] }] };
    const [kick, snare] = humanizeGrid(grid, { vary: 0, level: -0.3, seed: 1, laneId: 'k' }).drumLanes;
    expect(kick.velocity).toEqual({ 0: 0.7, 4: 0.7 });
    expect(snare).toBe(grid.drumLanes[1]);
  });
});
