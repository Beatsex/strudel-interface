import { describe, expect, it } from 'vitest';
import { isValidProjectDocument, type ProjectDocument } from '../../types/project';
import { noteAdd, noteList, noteRemove } from './notes';
import { clipSet, projectNew, trackAdd } from './operations';
import type { Applied } from './result';

const must = (a: Applied): ProjectDocument => {
  if (!a.result.ok) throw new Error(a.result.summary);
  return a.project;
};
const clip = 'Bass@1';
/** A four-bar clip whose melodic grid has `bars` bars. */
const bass = (bars = 1) => must(clipSet(must(trackAdd(projectNew().project, { name: 'Bass' })), { clip, grid: 'melodic', gridBars: bars }));
const refused = (p: ProjectDocument, a: Applied, text: string) => {
  expect(a.result.ok).toBe(false);
  expect(a.result.summary).toContain(text);
  expect(a.project).toBe(p);
};

describe('agent operations: notes', () => {
  it('writes notes and chords with length and velocity, and reads back the same notation', () => {
    const p = bass();
    const text = '1:c2@4 5:eb2 9:c3,eb3,g3@8^0.6';
    const { project, result } = noteAdd(p, { clip, notes: text });
    expect(result.summary).toBe(`Notes in Bass@1 (16 steps/bar, repeated over 4 bars): bar 1: ${text}`);
    expect(result.code).toContain('note("c2@4 eb2 ~@11")');
    expect(result.code).toContain('[c3,eb3,g3]@8');
    expect(result.code).toContain('.velocity(0.6)');
    expect(result.warnings).toEqual([]);
    expect(noteList(project, { clip }).summary).toBe(result.summary);
    expect(isValidProjectDocument(JSON.parse(JSON.stringify(project)))).toBe(true);
    expect(p.tracks[0].clips[0].grid!.notes).toEqual([]);
  });

  it('spells pitches as the piano roll does', () => {
    expect(noteAdd(bass(), { clip, notes: '1:Db2 2:d#3 3:gb3 4:G#3 5:a#3' }).result.summary).toContain('1:c#2 2:eb3 3:f#3 4:ab3 5:bb3');
  });

  it('counts steps across the grid or within a bar', () => {
    const p = bass(2);
    const across = noteAdd(p, { clip, notes: '17:g2@2' });
    expect(across.result.summary).toContain('bar 1: empty; bar 2: 1:g2@2');
    expect(noteAdd(p, { clip, bar: 2, notes: '1:g2@2' }).result.summary).toBe(across.result.summary);
    refused(p, noteAdd(p, { clip, bar: 2, notes: '17:g2' }), 'step must be 1-16');
    refused(p, noteAdd(p, { clip, bar: 3, notes: '1:g2' }), 'bar must be 1-2');
  });

  it('writing a pitch again replaces it, and cuts an earlier one it runs into', () => {
    const p = must(noteAdd(bass(), { clip, notes: '1:c2@8 1:g2@8' }));
    expect(noteAdd(p, { clip, notes: '1:c2@2^0.5' }).result.summary).toContain('bar 1: 1:g2@8 1:c2@2^0.5');
    expect(noteAdd(p, { clip, notes: '5:c2@4' }).result.summary).toContain('1:c2@4 1:g2@8 5:c2@4');
  });

  it('replace empties the bar, or the whole grid without one', () => {
    const p = must(noteAdd(bass(2), { clip, notes: '1:c2 17:d2' }));
    expect(noteAdd(p, { clip, notes: '1:e2', bar: 2, replace: true }).result.summary).toContain('bar 1: 1:c2; bar 2: 1:e2');
    expect(noteAdd(p, { clip, notes: '1:e2', replace: true }).result.summary).toContain('bar 1: 1:e2; bar 2: empty');
  });

  it('removes by step, bar and pitch, or everything when asked', () => {
    const p = must(noteAdd(bass(2), { clip, notes: '1:c2,g2 5:c2 17:c2' }));
    const left = (o: object) => noteRemove(p, { clip, ...o }).result.summary.split('): ')[1];
    expect(left({ step: 1 })).toBe('bar 1: 5:c2; bar 2: 1:c2');
    expect(left({ step: 1, pitch: 'g2' })).toBe('bar 1: 1:c2 5:c2; bar 2: 1:c2');
    expect(left({ bar: 2 })).toBe('bar 1: 1:c2,g2 5:c2; bar 2: empty');
    expect(left({ bar: 1, pitch: 'c2' })).toBe('bar 1: 1:g2; bar 2: 1:c2');
    expect(left({ all: true })).toBe('bar 1: empty; bar 2: empty');
    refused(p, noteRemove(p, { clip }), 'Say which notes');
    refused(p, noteRemove(p, { clip, step: 2 }), 'No such note');
    refused(p, noteRemove(p, { clip, pitch: 'x' }), 'not a note');
  });

  it('refuses what the grid cannot hold, naming the token', () => {
    const p = bass();
    for (const [notes, why] of [
      ['1:c2@17', 'length must be 1-16'],
      ['15:c2@4', 'length must be 1-2'],
      ['0:c2', 'step must be'],
      ['1:h2', '"h2" is not a note'],
      ['1:c', 'not a note'],
      ['1:c0', 'c1 to b6'],
      ['1:c2^2', 'velocity'],
      ['1:c2,c2', 'twice'],
      ['c2 eb2', 'Cannot read "c2"'],
      [' ', 'No notes'],
    ]) {
      refused(p, noteAdd(p, { clip, notes }), why);
    }
    const code = must(clipSet(p, { clip, code: 's("bd")' }));
    refused(code, noteAdd(code, { clip, notes: '1:c2' }), 'not a melodic grid (mode code)');
    refused(p, clipSet(p, { clip, gridBars: 3 }), '1, 2 or 4');
    refused(code, clipSet(code, { clip, gridBars: 2 }), 'needs a grid clip');
  });
});
