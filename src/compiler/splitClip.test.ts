import { beforeAll, describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import { emptyProject } from '../store/presets';
import { createTrack } from '../store/newTrack';
import { createDefaultGrid, type ProjectDocument, type TimelineClip } from '../types/project';
import { compileLiveRuntime, compileProject, type LiveSlot } from './compileProject';
import { placeTake } from './recordLive';
import { rejoinClips, splitBarAt, splitBarForPlayhead, splitClip } from './splitClip';
import { gridFromClip } from './seedGrid';

// Not in the app's hand-written @strudel/core typings
const strudel = core as unknown as {
  evalScope: (...modules: unknown[]) => Promise<unknown>;
  evaluate: (code: string, t: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => { value: object; whole: { begin: { valueOf(): number }; end: { valueOf(): number } }; hasOnset: () => boolean }[] } }>;
  Pattern: { prototype: Record<string, unknown> };
};
beforeAll(async () => {
  Object.assign(strudel.Pattern.prototype, { analyze(this: unknown) { return this; } });
  const value = (_: string, v: number) => v;
  await strudel.evalScope(core, mini, { setcpm: () => {}, uiParam: value, uiGain: value, uiPan: value });
});

const clip = (id: string, startBar: number, lengthBars: number, more: Partial<TimelineClip>): TimelineClip => ({
  id, name: id, startBar, lengthBars, mode: 'pattern', patternOverride: '', rawCode: '', ...more,
});
function song(clips: TimelineClip[], loop: Partial<ProjectDocument> = {}): ProjectDocument {
  const base = { ...emptyProject(), loopStart: 0, loopEnd: 8, totalBars: 8, ...loop };
  let n = 0;
  return { ...base, tracks: [{ ...createTrack(base, 'drums', (p) => `${p}${++n}`), id: 't', clips }] };
}

/** Every note that starts, with its value and length, over `bars` bars: several passes of the loop. */
async function heard(project: ProjectDocument, bars = 48) {
  const { pattern } = await strudel.evaluate(compileProject(project).runtimeCode, transpiler);
  return pattern.queryArc(0, bars).filter((h) => h.hasOnset())
    .map((h) => `${h.whole.begin.valueOf().toFixed(4)} ${h.whole.end.valueOf().toFixed(4)} ${JSON.stringify(h.value)}`).sort();
}

const split = (project: ProjectDocument, id: string, at: number): ProjectDocument => ({
  ...project,
  tracks: project.tracks.map((t) => ({ ...t, clips: t.clips.flatMap((c) => (c.id === id ? splitClip(c, at, `${id}-${at}`)! : [c])) })),
});

const grid = createDefaultGrid('drums');
const sample = { sample: 'take', at: 0, start: 0, duration: 30, seconds: 30 };
const KINDS: Record<string, Partial<TimelineClip>> = {
  'a pattern with alternations and chance': { patternOverride: '<bd hh sd rim cp> hh? <oh lt mt>' },
  'a note held across the cut': { mode: 'code', rawCode: 's("<bd sd cp>/3 hh*4?")' },
  'raw code': { mode: 'code', rawCode: 's("bd*4").degradeBy(.5).every(3, x => x.rev()).speed(rand)' },
  'a grid': { mode: 'grid', grid: { ...grid, bars: 4, drumLanes: [{ id: 'l', sound: 'bd', steps: [0, 20, 40, 57], probability: { 20: 0.5 } }] } as unknown as TimelineClip['grid'] },
  'the Patch': { mode: 'track' },
  audio: { mode: 'audio', regions: [sample] },
};
/** Another Clip with alternations and chance after the one that gets split. */
const other = clip('other', 5, 3, { patternOverride: '<cp cp*2 cp*3 cp*4 cp*5> oh?' });

describe('splitting a Clip', () => {
  for (const [kind, content] of Object.entries(KINDS)) {
    it(`sounds the same and leaves the code as it was: ${kind}`, async () => {
      for (const loop of [{}, { loopStart: 2, loopEnd: 7 }, { loopEnabled: false }]) {
        const before = song([clip('a', 0, 5, content), other], loop);
        const after = split(split(before, 'a', 2), 'a-2', 3);
        expect(after.tracks[0].clips).toHaveLength(4);
        expect(compileProject(after).cleanCode).toBe(compileProject(before).cleanCode);
        expect(compileProject(after).runtimeCode).toBe(compileProject(before).runtimeCode);
      }
    });

    it(`keeps each half sounding as it did when the other changes: ${kind}`, async () => {
      const before = song([clip('a', 0, 5, content), other]);
      const whole = await heard(before);
      expect(whole.length).toBeGreaterThan(10);
      const after = split(before, 'a', 3);
      // Bars 3 and 4 of every pass go silent; everything else stays
      const without = { ...after, tracks: after.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== 'a-3') })) };
      const rest = (from: number, to: number) => whole.filter((n) => { const bar = Number(n.split(' ')[0]) % 8; return bar < from || bar >= to; });
      expect(await heard(without)).toEqual(rest(3, 5));
      const tail = { ...after, tracks: after.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== 'a') })) };
      expect(await heard(tail)).toEqual(rest(0, 3));
    });
  }

  it('keeps a recording as it was played', async () => {
    const before = song([clip('a', 0, 5, { patternOverride: '<bd hh sd rim cp lt>', offsetBars: 2 }), other]);
    const after = split(before, 'a', 3);
    expect(compileProject(after).runtimeCode).toBe(compileProject(before).runtimeCode);
    const tail = { ...after, tracks: after.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== 'a') })) };
    const whole = await heard(before);
    expect(await heard(tail)).toEqual(whole.filter((n) => Number(n.split(' ')[0]) % 8 >= 3));
  });

  const audio = { mode: 'audio' as const, regions: [sample] };

  it('loops just its own half of an audio Clip in Live, and records it as heard', async () => {
    const project = split(song([clip('a', 0, 4, audio)]), 'a', 2);
    for (const [id, begins] of [['a', [0, 4]], ['a-2', [4, 8]]] as const) {
      const slots: Record<string, LiveSlot> = { t: { clipId: id, from: 0 } };
      const play = async (code: string, bars: number) => {
        const { pattern } = await strudel.evaluate(code, transpiler);
        return pattern.queryArc(0, bars).map((h) => Math.round((h.value as { begin: number }).begin * 30));
      };
      const [first, next] = [begins[0], begins[0] + 2];
      expect(await play(compileLiveRuntime(project, slots).code, 4)).toEqual([first, next, first, next]);
      const take = { start: 0, tracks: { t: [{ at: 0, clip: project.tracks[0].clips.find((c) => c.id === id)!, from: 0 }] } };
      let n = 0;
      const placed = placeTake(project, take, { end: 5, at: 0, replace: true, makeId: (p) => `${p}${++n}` })!;
      expect(await play(compileProject(placed.project).runtimeCode, 5)).toEqual(await play(compileLiveRuntime(project, slots).code, 5));
    }
  });

  it('records over the start of a split Clip and leaves the rest sounding as before', async () => {
    for (const content of [KINDS['a grid'], { patternOverride: '<bd hh sd rim cp lt mt>' }, audio]) {
      const project = split(song([clip('a', 0, 6, content), clip('b', 6, 2, { patternOverride: 'cp' })]), 'a', 2);
      const take = { start: 0, tracks: { t: [{ at: 0, clip: project.tracks[0].clips.at(-1)!, from: 0 }] } };
      let n = 0;
      const placed = placeTake(project, take, { end: 4, at: 0, replace: true, makeId: (p) => `${p}${++n}` })!;
      const tail = (notes: string[]) => notes.filter((note) => { const bar = Number(note.split(' ')[0]); return bar >= 4 && bar < 6; });
      expect(tail(await heard({ ...placed.project, loopStart: 0, loopEnd: 8 }, 8))).toEqual(tail(await heard(project, 8)));
    }
  });

  it('keeps a recording of a short audio loop repeating it after a split', async () => {
    const before = song([clip('a', 0, 8, { ...audio, offsetBars: 1, cut: { from: 0, of: 2 } })]);
    const after = split(before, 'a', 3);
    expect(compileProject(after).runtimeCode).toBe(compileProject(before).runtimeCode);
    const tail = { ...after, tracks: after.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => c.id !== 'a') })) };
    expect(await heard(tail, 8)).toEqual((await heard(before, 8)).filter((n) => Number(n.split(' ')[0]) >= 3));
  });

  it('only cuts at a bar line inside the Clip', () => {
    const c = clip('a', 2, 4, {});
    for (const at of [1, 2, 6, 3.5, NaN]) expect(splitClip(c, at, 'b')).toBeNull();
    expect([0, 2, 2.6, 5.9, 9].map((bar) => splitBarAt(c, bar))).toEqual([3, 3, 3, 5, 5]);
    expect([0, 2, 2.6, 5.2, 5.9, 9].map((bar) => splitBarForPlayhead(c, bar))).toEqual([4, 4, 3, 5, 4, 4]);
    expect(splitBarAt({ startBar: 0, lengthBars: 1 }, 0)).toBeNull();
  });

  it('writes only numbers of a `cut` from a Project file into the code', () => {
    const cut = { from: 'process.exit()', of: '1)//' } as unknown as TimelineClip['cut'];
    const code = compileProject(song([clip('a', 0, 4, { patternOverride: 'bd', cut })])).runtimeCode;
    expect(code).not.toContain('exit');
    expect(code).toContain('arrange(');
  });
});

describe('a Grid made from a split half', () => {
  it('reaches as far as the half reads', async () => {
    const content = { patternOverride: '<bd hh sd rim>' };
    const project = split(song([clip('a', 0, 4, content)]), 'a', 2);
    const half = project.tracks[0].clips[1];
    const { grid, lossless } = gridFromClip(project.tracks[0], half);
    expect(lossless).toBe(true);
    const made = { ...project, tracks: [{ ...project.tracks[0], clips: [project.tracks[0].clips[0], { ...half, mode: 'grid' as const, grid }] }] };
    const onsets = async (p: ProjectDocument) => (await heard(p, 8)).map((n) => n.replace(/ \S+ /, ' ').replace(/,"(gain|pan|orbit|bank)":[^,}]+/g, ''));
    expect(await onsets(made)).toEqual(await onsets(project));
  });
});

describe('splitting a Clip with fades', () => {
  const fades = (c: TimelineClip) => c as TimelineClip & { fadeInBars?: number; fadeOutBars?: number };

  it('leaves each fade on its end of the Clip, and only joins halves without a fade at the cut', () => {
    const whole = { ...clip('a', 0, 4, {}), fadeInBars: 1, fadeOutBars: 2 };
    const [left, right] = splitClip(whole, 2, 'b')!.map(fades);
    expect([left.fadeInBars, left.fadeOutBars]).toEqual([1, undefined]);
    expect([right.fadeInBars, right.fadeOutBars]).toEqual([undefined, 2]);
    expect(rejoinClips([left, right]).map((j) => j.clip)).toEqual([{ ...whole, cut: undefined }]);
    expect(rejoinClips([{ ...left, fadeOutBars: 1 } as TimelineClip, right])).toHaveLength(2);
    expect(rejoinClips([left, { ...right, fadeInBars: 1 } as TimelineClip])).toHaveLength(2);
  });
});
