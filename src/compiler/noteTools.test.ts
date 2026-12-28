import { describe, expect, it } from 'vitest';
import type { MelodicNote } from '../types/project';
import { applyNoteTool, type NoteTool, type NoteToolGrid } from './noteTools';

const grid: NoteToolGrid = { barSteps: 16, bars: 2 };
const note = (id: string, pitch: string, step: number, length: number): MelodicNote => ({ id, pitch, step, length });
const line = [note('a', 'c3', 0, 2), note('b', 'e3', 4, 4), note('c', 'g3', 12, 4)];
const run = (tool: NoteTool, notes = line, ids: string[] = [], g = grid) => {
  const result = applyNoteTool(notes, new Set(ids), tool, g);
  return 'error' in result ? result.error : result.notes.map((n) => [n.pitch, n.step, n.length]);
};

describe('note tools', () => {
  it('reverses within the bars the notes lie in and flips within their range', () => {
    expect(run('reverse')).toEqual([['c3', 14, 2], ['e3', 8, 4], ['g3', 0, 4]]);
    expect(run('flip')).toEqual([['g3', 0, 2], ['eb3', 4, 4], ['c3', 12, 4]]);
  });

  it('changes only the selection', () => {
    expect(run('double', line, ['b', 'c'])).toEqual([['c3', 0, 2], ['e3', 2, 2], ['g3', 6, 2]]);
  });

  it('cuts at bar lines and refuses to push notes out of the Clip', () => {
    expect(run('half')).toEqual([['c3', 0, 4], ['e3', 8, 8], ['g3', 24, 8]]);
    expect(run('half', [note('a', 'c3', 6, 4)])).toEqual([['c3', 12, 4]]);
    expect(run('half', line, [], { barSteps: 16, bars: 1 })).toBe('too-long');
  });

  it('stretches each note to the next one', () => {
    expect(run('legato')).toEqual([['c3', 0, 4], ['e3', 4, 8], ['g3', 12, 4]]);
  });

  it('moves wrong notes into the scale and merges those that meet', () => {
    const scale = new Set([0, 2, 4, 5, 7, 9, 11]);
    expect(run('scale', [note('a', 'c#3', 0, 1), note('b', 'c3', 0, 1), note('c', 'f#3', 2, 1)], [], { ...grid, scale })).toEqual([
      ['c3', 0, 1],
      ['f3', 2, 1],
    ]);
    expect(run('scale')).toBe('no-scale');
  });

  it('refuses what a drum lane or an unchanged note has no room for', () => {
    expect(run('double', [note('a', 'c3', 1, 1)], [], { ...grid, wholeSteps: true })).toBe('too-fine');
    expect(run('half', [note('a', 'c3', 0, 2), note('b', 'c3', 2, 2)], ['a'])).toBe('overlap');
  });
});
