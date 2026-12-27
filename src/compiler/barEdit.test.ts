import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import { emptyProject } from '../store/presets';
import { createTrack } from '../store/newTrack';
import { selectBars, editSelectedBars, useBarRangeStore } from '../store/barRange';
import { undo } from '../store/history';
import { useProjectStore } from '../store/useProjectStore';
import { createDefaultGrid, MAX_BARS, type ProjectDocument, type TimelineClip } from '../types/project';
import { compileProject } from './compileProject';
import { editBars, type BarEdit, type BarRange } from './barEdit';

// Not in the app's hand-written @strudel/core typings
const strudel = core as unknown as {
  evalScope: (...modules: unknown[]) => Promise<unknown>;
  evaluate: (code: string, t: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => { value: object; whole: { begin: { valueOf(): number } }; hasOnset: () => boolean }[] } }>;
  Pattern: { prototype: Record<string, unknown> };
};
beforeAll(async () => {
  Object.assign(strudel.Pattern.prototype, { analyze(this: unknown) { return this; } });
  const value = (_: string, v: number) => v;
  await strudel.evalScope(core, mini, { setcpm: () => {}, uiParam: value, uiGain: value, uiPan: value });
});

let ids = 0;
const makeId = (p: string) => `${p}${++ids}`;
const clip = (id: string, startBar: number, lengthBars: number, more: Partial<TimelineClip> = {}): TimelineClip => ({
  id, name: id, startBar, lengthBars, mode: 'pattern', patternOverride: 'bd', rawCode: '', ...more,
});
function song(tracks: TimelineClip[][], more: Partial<ProjectDocument> = {}): ProjectDocument {
  const base = { ...emptyProject(), loopStart: 0, loopEnd: 8, totalBars: 8, ...more };
  return { ...base, tracks: tracks.map((clips, i) => ({ ...createTrack(base, 'drums', makeId), id: `t${i}`, clips })) };
}

/** Every note that starts, as [pass of the song, bar in it, value], over three passes. */
async function heard(project: ProjectDocument) {
  const { pattern } = await strudel.evaluate(compileProject(project).runtimeCode, transpiler);
  const total = project.totalBars;
  return pattern.queryArc(0, total * 3).filter((h) => h.hasOnset()).map((h) => {
    const at = h.whole.begin.valueOf();
    return { pass: Math.floor(at / total + 1e-9), bar: at - Math.floor(at / total + 1e-9) * total, value: JSON.stringify(h.value) };
  });
}
type Note = Awaited<ReturnType<typeof heard>>[number];
const lines = (notes: Note[]) => notes.map((n) => `${n.pass} ${n.bar.toFixed(4)} ${n.value}`).sort();

/** What the song should play after the edit, worked out from what it played before. */
function expected(before: Note[], edit: BarEdit, { from, to }: BarRange): Note[] {
  const length = to - from;
  return before.flatMap((n) => {
    if (edit === 'insert') return [n.bar < from ? n : { ...n, bar: n.bar + length }];
    if (edit === 'delete') return n.bar < from ? [n] : n.bar < to ? [] : [{ ...n, bar: n.bar - length }];
    if (n.bar < from) return [n];
    return n.bar < to ? [n, { ...n, bar: n.bar + length }] : [{ ...n, bar: n.bar + length }];
  });
}

const grid = createDefaultGrid('drums');
const KINDS: Record<string, Partial<TimelineClip>> = {
  'a pattern with alternations and chance': { patternOverride: '<bd hh sd rim cp> hh? <oh lt mt>' },
  'raw code': { mode: 'code', rawCode: 's("bd*4").degradeBy(.5).every(3, x => x.rev()).speed(rand)' },
  'a grid': { mode: 'grid', grid: { ...grid, bars: 4, drumLanes: [{ id: 'l', sound: 'bd', steps: [0, 20, 40, 57] }] } as unknown as TimelineClip['grid'] },
  'the Patch': { mode: 'track' },
  audio: { mode: 'audio', regions: [{ sample: 'take', at: 0, start: 0, duration: 30, seconds: 30 }] },
  'a faded Clip': { patternOverride: '<bd hh sd rim cp> hh*4', fadeInBars: 1, fadeOutBars: 1 },
  'a recording': { patternOverride: '<bd hh sd rim cp lt>', offsetBars: 2 },
};
const EDITS: BarEdit[] = ['insert', 'delete', 'duplicate'];

describe('editing bars on all Tracks', () => {
  for (const [kind, content] of Object.entries(KINDS)) {
    it(`keeps everything sounding as it did: ${kind}`, async () => {
      const before = song([[clip('a', 0, 6, content), clip('b', 6, 2, { patternOverride: '<cp cp*2 cp*3>' })], [clip('c', 1, 4, content)]]);
      const notes = await heard(before);
      expect(notes.length).toBeGreaterThan(10);
      for (const edit of EDITS) {
        for (const range of [{ from: 2, to: 4 }, { from: 0, to: 3 }, { from: 5, to: 8 }]) {
          const after = editBars(before, edit, range, makeId)!;
          expect(lines(await heard(after)), `${edit} ${range.from}-${range.to}`).toEqual(lines(expected(notes, edit, range)));
        }
      }
    });
  }

  it('leaves what is heard alone where Clips overlap', async () => {
    const before = song([[clip('a', 0, 4, { patternOverride: '<bd hh sd rim>' }), clip('hidden', 1, 2), clip('b', 2, 6, { patternOverride: '<cp lt mt ht oh cb>' })]]);
    const notes = await heard(before);
    for (const edit of EDITS) {
      const range = { from: 3, to: 5 };
      expect(lines(await heard(editBars(before, edit, range, makeId)!)), edit).toEqual(lines(expected(notes, edit, range)));
    }
  });

  it('keeps a hidden Clip that is over before the edited bars', () => {
    const before = song([[clip('a', 0, 4), clip('hidden', 1, 2), clip('b', 6, 2)]]);
    for (const edit of EDITS) {
      const after = editBars(before, edit, { from: 5, to: 6 }, makeId)!;
      expect(after.tracks[0].clips.map((c) => c.id), edit).toContain('hidden');
    }
  });

  it('leaves each fade (#64) at its own end of a Clip it cuts or copies', () => {
    const faded = clip('a', 0, 8, { fadeInBars: 1, fadeOutBars: 2 });
    const fades = (edit: BarEdit, from: number, to: number) => editBars(song([[faded]]), edit, { from, to }, makeId)!.tracks[0].clips
      .sort((a, b) => a.startBar - b.startBar)
      .map((c) => { return [c.fadeInBars ?? 0, c.fadeOutBars ?? 0]; });
    expect(fades('insert', 4, 5)).toEqual([[1, 0], [0, 2]]);
    expect(fades('delete', 3, 5)).toEqual([[1, 0], [0, 2]]);
    // The copied stretch is from the middle: no fade in it
    expect(fades('duplicate', 3, 5)).toEqual([[1, 0], [0, 0], [0, 0], [0, 2]]);
    expect(fades('duplicate', 0, 8)).toEqual([[1, 2], [1, 2]]);
  });

  it('moves later Clips and the song length, and splits at the edges', () => {
    const before = song([[clip('a', 0, 4), clip('b', 6, 2)]]);
    const spans = (p: ProjectDocument) => p.tracks[0].clips.map((c) => [c.startBar, c.lengthBars]).sort((a, b) => a[0] - b[0]);
    const range = { from: 2, to: 4 };
    const inserted = editBars(before, 'insert', range, makeId)!;
    expect([inserted.totalBars, spans(inserted)]).toEqual([10, [[0, 2], [4, 2], [8, 2]]]);
    const deleted = editBars(before, 'delete', range, makeId)!;
    expect([deleted.totalBars, spans(deleted)]).toEqual([6, [[0, 2], [4, 2]]]);
    const doubled = editBars(before, 'duplicate', range, makeId)!;
    expect([doubled.totalBars, spans(doubled)]).toEqual([10, [[0, 2], [2, 2], [4, 2], [8, 2]]]);
    expect(new Set(doubled.tracks[0].clips.map((c) => c.id)).size).toBe(4);
    // Delete the inserted bars again, and the code is what it was
    expect(compileProject(editBars(inserted, 'delete', range, makeId)!).runtimeCode).toBe(compileProject(before).runtimeCode);
    expect(compileProject(editBars(doubled, 'delete', { from: 4, to: 6 }, makeId)!).runtimeCode).toBe(compileProject(before).runtimeCode);
  });

  it('moves the loop range with the music', () => {
    const loop = (loopStart: number, loopEnd: number, edit: BarEdit, from: number, to: number) => {
      const p = editBars(song([[]], { totalBars: 16, loopStart, loopEnd }), edit, { from, to }, makeId)!;
      return [p.loopStart, p.loopEnd];
    };
    // Around the whole song
    for (const edit of EDITS) expect(loop(0, 16, edit, 4, 8)).toEqual([0, edit === 'delete' ? 12 : 20]);
    expect(loop(8, 12, 'insert', 0, 4)).toEqual([12, 16]);
    expect(loop(8, 12, 'insert', 8, 10)).toEqual([10, 14]);
    expect(loop(8, 12, 'insert', 10, 12)).toEqual([8, 14]);
    expect(loop(8, 12, 'insert', 12, 16)).toEqual([8, 12]);
    expect(loop(8, 12, 'delete', 0, 4)).toEqual([4, 8]);
    expect(loop(8, 12, 'delete', 10, 14)).toEqual([8, 10]);
    expect(loop(8, 12, 'delete', 6, 14)).toEqual([6, 8]);
    expect(loop(8, 12, 'duplicate', 8, 12)).toEqual([8, 12]);
    expect(loop(8, 12, 'duplicate', 6, 10)).toEqual([8, 16]);
    expect(loop(8, 12, 'duplicate', 0, 4)).toEqual([12, 16]);
    expect(loop(4, 8, 'delete', 0, 16)).toEqual([0, 1]);
  });

  it('refuses a range outside the song and a song that would get too long', () => {
    const p = song([[clip('a', 0, 4)]]);
    for (const range of [{ from: -1, to: 2 }, { from: 2, to: 2 }, { from: 0, to: 9 }, { from: 0.5, to: 2 }]) {
      expect(editBars(p, 'insert', range, makeId)).toBeNull();
    }
    const long = { ...p, totalBars: MAX_BARS };
    expect(editBars(long, 'insert', { from: 0, to: 1 }, makeId)).toBeNull();
    expect(editBars(long, 'duplicate', { from: 0, to: 1 }, makeId)).toBeNull();
    expect(editBars(long, 'delete', { from: 0, to: 1 }, makeId)!.totalBars).toBe(MAX_BARS - 1);
  });
});

describe('the selected bars', () => {
  beforeEach(() => {
    useProjectStore.getState().newEmptyProject();
    useProjectStore.getState().addTrack('drums');
    selectBars(null);
  });
  const s = () => useProjectStore.getState();

  it('takes one Undo per edit, also in quick succession', () => {
    const start = s().project;
    selectBars({ from: 0, to: 4 });
    editSelectedBars('duplicate');
    const once = s().project;
    expect(useBarRangeStore.getState().range).toEqual({ from: 4, to: 8 });
    editSelectedBars('duplicate');
    expect(s().project.totalBars).toBe(start.totalBars + 8);
    undo();
    expect(s().project.tracks).toEqual(once.tracks);
    undo();
    expect(s().project.tracks).toEqual(start.tracks);
    expect(s().project.totalBars).toBe(start.totalBars);
  });

  it('lets go of a selected Clip and the range when they are deleted', () => {
    const track = s().project.tracks[0];
    s().selectClip(track.id, track.clips[0].id);
    selectBars({ from: 0, to: s().project.totalBars });
    editSelectedBars('delete');
    expect(s().selectedClipId).toBeNull();
    expect(useBarRangeStore.getState().range).toBeNull();
    expect(s().project.totalBars).toBe(1);
  });
});
