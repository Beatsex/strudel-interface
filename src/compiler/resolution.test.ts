import { describe, expect, it } from 'vitest';
import { m } from '@strudel/mini';
import { createDefaultGrid, type ClipGrid } from '../types/project';
import { compileGridLayers, compileGridToMini } from './compileGrid';
import { remapLaneSteps } from './lane';
import { NOTE_VALUES, describeResolution, gridResolution, resolutionOf, roundStep, stepAt, stepStart, stepWeight, type Resolution } from './resolution';
import { isLosslessGrid, seedGridFromPattern } from './seedGrid';

const ALL: Resolution[] = NOTE_VALUES.flatMap((v) =>
  v === 1 ? [resolutionOf(1, 'straight')] : (['straight', 'dotted', 'triplet'] as const).map((f) => resolutionOf(v, f)),
);
const grid = (res: Resolution, steps: number[], over: Partial<ClipGrid['drumLanes'][number]> = {}): ClipGrid => ({
  ...createDefaultGrid('drums'),
  ...res,
  drumLanes: [{ id: 'l', sound: 'bd', steps, ...over }],
});
const onsets = (mini: string, bars = 1) =>
  (m(mini) as { queryArc: (a: number, b: number) => { whole: { begin: { valueOf(): number } } }[] })
    .queryArc(0, bars)
    .map((h) => h.whole.begin.valueOf())
    .sort((a, b) => a - b);

describe('step lengths', () => {
  it('names every one from 1 bar to 1/64, dotted and triplet too', () => {
    expect(ALL.map((r) => describeResolution(r).label).join(' ')).toBe(
      '1 bar 1/2 1/2. 1/2T 1/4 1/4. 1/4T 1/8 1/8. 1/8T 1/16 1/16. 1/16T 1/32 1/32. 1/32T 1/64 1/64. 1/64T',
    );
    expect(resolutionOf(8, 'triplet')).toEqual({ stepsPerBar: 12 });
    expect(resolutionOf(8, 'dotted')).toEqual({ stepsPerBar: 6, dotted: true });
  });

  it('fills the bar exactly, and finds each step again from its start', () => {
    for (const res of ALL) {
      const last = res.stepsPerBar - 1;
      const unit = stepStart(res, 1) / stepWeight({ ...res }, 0) || 1;
      if (last > 0) expect(stepStart(res, last) + unit * stepWeight(res, last)).toBeCloseTo(1, 9);
      for (let i = 0; i <= last; i++) expect(stepAt(res, stepStart(res, i))).toBe(i);
    }
  });

  it('plays every step where its pad sits, tuned lanes included', () => {
    for (const res of ALL) {
      const steps = Array.from({ length: res.stepsPerBar }, (_, i) => i);
      const want = steps.map((i) => stepStart(res, i));
      for (const mini of [compileGridToMini(grid(res, steps)), compileGridLayers(grid(res, steps, { pitch: { 0: 'g1' } }))[0].mini]) {
        const got = onsets(mini);
        expect(got.length, mini).toBe(want.length);
        got.forEach((g, i) => expect(g).toBeCloseTo(want[i], 9));
      }
      const some = steps.filter((i) => i % 3 === 1);
      if (some.length) expect(onsets(compileGridToMini(grid(res, some)))[0]).toBeCloseTo(stepStart(res, 1), 9);
    }
  });

  it('starts a dotted bar over on the downbeat', () => {
    expect(compileGridToMini({ ...grid(resolutionOf(8, 'dotted'), [0, 5, 6]), bars: 2 })).toBe('<[bd@3 ~@12 bd] [bd@3 ~@13]>');
  });

  it('keeps hits in place when the step gets finer, and falls back to 16ths for a count nobody offers', () => {
    const lane = { id: 'l', sound: 'bd', steps: [0, 4, 20] };
    expect(remapLaneSteps(lane, { stepsPerBar: 16 }, { stepsPerBar: 64 }).steps).toEqual([0, 16, 80]);
    expect(remapLaneSteps(lane, { stepsPerBar: 16 }, { stepsPerBar: 12 }).steps).toEqual([0, 3, 15]);
    expect(gridResolution({ kind: 'drums', stepsPerBar: 7 })).toEqual({ stepsPerBar: 16 });
    expect(gridResolution({ kind: 'melodic', stepsPerBar: 6, dotted: true })).toEqual({ stepsPerBar: 16 });
  });

  it('picks a grid that holds a triplet or 32nd pattern when converting', () => {
    expect(seedGridFromPattern('hh*12', 'drums').stepsPerBar).toBe(12);
    expect(seedGridFromPattern('hh*32', 'drums').stepsPerBar).toBe(32);
    expect(seedGridFromPattern('hh*8', 'drums').stepsPerBar).toBe(16);
  });
});

describe('melodic notes between the 16ths', () => {
  const melody = (notes: [string, number, number][]): ClipGrid => ({
    ...createDefaultGrid('melodic'),
    notes: notes.map(([pitch, step, length], i) => ({ id: `n${i}`, pitch, step: roundStep(step), length: roundStep(length) })),
  });

  it('play every step length of the piano roll where it is drawn', () => {
    for (const res of ALL) {
      const starts = Array.from({ length: res.stepsPerBar }, (_, i) => stepStart(res, i));
      const mini = compileGridToMini(melody(starts.map((s, i) => ['c3', s * 16, ((starts[i + 1] ?? 1) - s) * 16])));
      const got = onsets(mini);
      expect(got.length, mini).toBe(starts.length);
      got.forEach((g, i) => expect(g).toBeCloseTo(starts[i], 9));
    }
  });

  it('keep 16ths readable, and mix them with triplets', () => {
    expect(compileGridToMini(melody([['c3', 0, 4], ['e3', 8, 2]]))).toBe('c3@4 ~@4 e3@2 ~@6');
    expect(compileGridToMini(melody([['c3', 0, 4 / 3], ['d3', 4 / 3, 4 / 3], ['e3', 8 / 3, 4 / 3]]))).toBe('c3 d3 e3 ~@9');
  });

  it('survive converting a triplet or 64th melody', () => {
    for (const src of ['c3*12', 'c3*64', '[c3 e3 g3] a3 b3 [c4*8]']) expect(isLosslessGrid(src, 'melodic', seedGridFromPattern(src, 'melodic'), 1), src).toBe(true);
  });
});
