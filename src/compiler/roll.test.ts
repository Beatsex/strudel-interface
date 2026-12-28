import { describe, expect, it } from 'vitest';
import { createDefaultGrid } from '../types/project';
import { noteMidi } from './clipPreview';
import { rollGrid } from './roll';

let n = 0;
const makeId = (prefix: string) => `${prefix}${n++}`;
/** A repeatable random number source. */
const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('rolling a new idea', () => {
  it('keeps melodies and basslines in the chosen scale and inside their bars', () => {
    const scale = [9, 11, 0, 2, 4, 5, 7]; // A minor
    const grid = { ...createDefaultGrid('melodic'), bars: 4 as const };
    for (let seed = 1; seed < 50; seed++) {
      for (const kind of ['melody', 'bassline'] as const) {
        const notes = rollGrid(grid, kind, scale, makeId, seeded(seed)).notes;
        expect(notes.length).toBeGreaterThan(0);
        for (const note of notes) {
          expect(scale).toContain(noteMidi(note.pitch)! % 12);
          expect((note.step % 16) + note.length).toBeLessThanOrEqual(16);
        }
      }
    }
  });

  it('rolls kick, snare and hats onto the Grid’s own Lanes and leaves the other Lanes', () => {
    const grid = createDefaultGrid('drums');
    grid.drumLanes = [{ id: 'k', sound: 'sbd', steps: [] }, { id: 'o', sound: 'oh', steps: [7] }];
    const lanes = rollGrid(grid, 'beat', undefined, makeId, seeded(3)).drumLanes;
    expect(lanes.map((l) => l.sound)).toEqual(['sbd', 'oh', 'sd', 'hh']);
    expect(lanes[0].steps).toContain(0);
    expect(lanes[1].steps).toEqual([7]);
    expect(lanes[2].steps).toEqual(expect.arrayContaining([4, 12]));
  });
});
