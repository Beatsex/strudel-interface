import { describe, expect, it } from 'vitest';
import { contentEnd, sectionsOf, type ProjectDocument } from '../types/project';
import { projectSet } from '../agent/core/operations';
import { PRESET_PROJECTS } from '../store/presets';
import { editBars, type BarEdit } from './barEdit';
import { compileProject } from './compileProject';

let n = 0;
const makeId = (prefix: string) => `${prefix}_${++n}`;
const base = PRESET_PROJECTS[0];
const project = (starts: Record<string, number>): ProjectDocument => ({
  ...base,
  totalBars: 12,
  loopStart: 0,
  loopEnd: 12,
  sections: Object.entries(starts).map(([name, startBar]) => ({ id: name, name, startBar })),
});
const song = () => project({ Intro: 0, Verse: 4, Chorus: 8 });
const after = (p: ProjectDocument, edit: BarEdit, from: number, to: number) =>
  sectionsOf(editBars(p, edit, { from, to }, makeId)!).map((s) => `${s.name}@${s.startBar}`);

describe('Sections and bar edits', () => {
  it('moves what follows inserted bars and lengthens the Section they go into', () => {
    expect(after(song(), 'insert', 2, 4)).toEqual(['Intro@0', 'Verse@6', 'Chorus@10']);
    expect(after(song(), 'insert', 4, 6)).toEqual(['Intro@0', 'Verse@6', 'Chorus@10']);
  });

  it('removes a Section whose bars are all deleted', () => {
    expect(after(song(), 'delete', 4, 8)).toEqual(['Intro@0', 'Chorus@4']);
    expect(after(song(), 'delete', 8, 12)).toEqual(['Intro@0', 'Verse@4']);
  });

  it('keeps a Section whose end survives a delete', () => {
    expect(after(song(), 'delete', 2, 6)).toEqual(['Intro@0', 'Verse@2', 'Chorus@4']);
    expect(after(song(), 'delete', 2, 10)).toEqual(['Intro@0', 'Chorus@2']);
  });

  it('repeats a Section with its bars', () => {
    expect(after(song(), 'duplicate', 4, 8)).toEqual(['Intro@0', 'Verse@4', 'Verse@8', 'Chorus@12']);
  });

  it('names the start of a copy that begins in the middle of a Section', () => {
    expect(after(song(), 'duplicate', 2, 6)).toEqual(['Intro@0', 'Verse@4', 'Intro@6', 'Verse@8', 'Chorus@12']);
  });

  it('adds no Section when the copy stays within one', () => {
    expect(after(song(), 'duplicate', 5, 7)).toEqual(['Intro@0', 'Verse@4', 'Chorus@10']);
  });

  it('leaves a Project without Sections without the field', () => {
    const { sections: _, ...plain } = song();
    expect(editBars(plain, 'insert', { from: 0, to: 1 }, makeId)).not.toHaveProperty('sections');
  });
});

describe('Sections in a Project', () => {
  it('do not change the compiled code', () => {
    const { sections: _, ...plain } = song();
    expect(compileProject(song()).cleanCode).toBe(compileProject(plain).cleanCode);
  });

  it('are read defensively from an imported file', () => {
    const junk = [null, 3, { id: 'a', name: 5, startBar: 1 }, { id: 'b', name: 'B', startBar: 1.5 }, { id: 'c', name: 'C', startBar: 99 }, { id: 'd', name: 'D', startBar: 2 }];
    expect(sectionsOf({ totalBars: 8, sections: junk as never })).toEqual([{ id: 'd', name: 'D', startBar: 2 }]);
    expect(sectionsOf({ totalBars: 8, sections: 'Intro' as never })).toEqual([]);
  });

  it('never share an id', () => {
    const twice = [{ id: 'a', name: 'A', startBar: 0 }, { id: 'a', name: 'B', startBar: 4 }];
    expect(sectionsOf({ totalBars: 8, sections: twice })).toHaveLength(1);
  });

  it('are not dropped by shortening the song through an agent', () => {
    const p = { ...project({ Outro: 10 }), tracks: [] };
    expect(projectSet(p, { bars: 8, loop: '1-8' }).result.ok).toBe(false);
    expect(projectSet(p, { bars: 11, loop: '1-8' }).result.ok).toBe(true);
  });

  it('keep the song from being shortened past their start', () => {
    const p = project({ Outro: 10 });
    expect(contentEnd({ ...p, tracks: [] })).toBe(11);
  });
});
