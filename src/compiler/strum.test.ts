import { describe, expect, it } from 'vitest';
import { createDefaultGrid } from '../types/project';
import { compileGridToMini } from './compileGrid';
import { strumNotes } from './strum';

const notes = ['c3', 'g3', 'e3'].map((pitch) => ({ id: pitch, pitch, step: 0, length: 4 }));
const mini = (n: typeof notes) => compileGridToMini({ ...createDefaultGrid('melodic'), notes: n });

describe('strum', () => {
  it('starts the strings one after the other, up or down, and ends them together', () => {
    expect(strumNotes(notes, { direction: 'up', gap: 1 }).map((n) => [n.pitch, 'offset' in n ? n.offset : 0])).toEqual([['c3', 0], ['g3', 2], ['e3', 1]]);
    expect(mini(strumNotes(notes, { direction: 'up', gap: 1 }))).toContain('~ e3@3');
    expect(mini(strumNotes(notes, { direction: 'down', gap: 1 }))).toContain('~@2 c3@2');
  });

  it('set back to none is the chord as it was', () => {
    const none = strumNotes(strumNotes(notes, { direction: 'up', gap: 0.5 }), { direction: 'none', gap: 0.5 });
    expect(none).toEqual(notes);
    expect(mini(none)).toBe(mini(notes));
  });

  it('never strums a note away, and ignores a value that is not a number', () => {
    expect(strumNotes(notes, { direction: 'up', gap: 9 }).every((n) => !('offset' in n) || (n.offset as number) <= 3.75)).toBe(true);
    expect(mini([{ ...notes[0], offset: 'x' as unknown as number } as (typeof notes)[number]])).toBe(mini([notes[0]]));
  });
});
