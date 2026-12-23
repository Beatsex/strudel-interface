/** Strudel behaviour the compiler has to work around; see docs/research/strudel-docs-and-code.md. */
import * as core from '@strudel/core';
import { transpiler } from '@strudel/transpiler';
import { beforeAll, describe, expect, it } from 'vitest';
import { LIBRARY_PRESETS } from '../store/presetLibrary';
import { createDefaultGrid, type ClipGrid, type PatchNode, type ProjectDocument, type Track } from '../types/project';
import { compileGridLayers } from './compileGrid';
import { compileTrackGraph } from './compileGraph';
import { compileProject } from './compileProject';

type Hap = { whole: { begin: { valueOf(): number } }; hasOnset(): boolean; value: Record<string, unknown> };
const { evalScope, evaluate } = core as unknown as {
  evalScope: (...m: unknown[]) => Promise<void>;
  evaluate: (code: string, transpiler?: unknown) => Promise<{ pattern: { queryArc(a: number, b: number): Hap[] } }>;
};
const haps = async (code: string, from: number, to: number) => {
  const { pattern } = await evaluate(code, transpiler);
  return pattern.queryArc(from, to).filter((h) => h.hasOnset()).sort((a, b) => Number(a.whole.begin) - Number(b.whole.begin));
};
beforeAll(() => evalScope(import('@strudel/core'), import('@strudel/mini'), import('@strudel/tonal'), import('@strudel/webaudio')));

const node = (id: string, type: PatchNode['type'], params: PatchNode['params'] = {}): PatchNode => ({ id, type, label: id, position: { x: 0, y: 0 }, params });
/** Modules wired in a row into Track Out. */
function track(id: string, orbit: number, modules: PatchNode[], clip: Partial<Track['clips'][number]> = {}): Track {
  const nodes = [...modules, node('out', 'trackOut')];
  return {
    id, name: id, color: '#fff', orbit, nodes,
    mixer: { gain: 1, pan: 0.5, muted: false, solo: false },
    edges: nodes.slice(1).map((n, i) => ({ id: `e${i}`, source: nodes[i].id, target: n.id })),
    clips: [{ id: `${id}c`, name: 'c', startBar: 0, lengthBars: 4, mode: 'track', patternOverride: '', rawCode: '', ...clip }],
  };
}
const project = (tracks: Track[], loop: [number, number] = [0, 4]): ProjectDocument => ({
  id: 'p', name: 'p', bpm: 120, beatsPerCycle: 4, totalBars: 16, loopStart: loop[0], loopEnd: loop[1], loopEnabled: true, tracks,
});
const exprOf = (modules: PatchNode[]) => compileTrackGraph(track('t', 1, modules), 'clean').expression;
const notes = (pattern: string) => node('src', 'notePattern', { pattern, synth: 'sawtooth' });
const lanes = (...drumLanes: Array<Partial<ClipGrid['drumLanes'][number]> & { sound: string; steps: number[] }>): ClipGrid => ({
  ...createDefaultGrid('drums'),
  drumLanes: drumLanes.map((l, i) => ({ id: `l${i}`, ...l })),
});

describe('sounds', () => {
  it('keeps the drum bank away from synth lanes', async () => {
    const grid = lanes({ sound: 'sbd', steps: [0] }, { sound: 'sd', steps: [4] });
    const code = (bank: string) => compileProject(project([track('Beat', 1, [node('d', 'drumPattern', { pattern: 'bd', bank })], { mode: 'grid', grid })])).cleanCode;
    const played = await haps(code('RolandTR909').split('beat: ')[1], 0, 1);
    expect(played.map((h) => [h.value.s, h.value.bank])).toEqual([['sbd', undefined], ['sd', 'RolandTR909']]);
    expect(code('')).toContain('s("sbd ~ ~ ~');
    expect(code('')).not.toContain('stack(');
  });

  it('warns when a text pattern puts sbd in a bank', () => {
    const warn = (pattern: string, bank: string) => compileProject(project([track('Beat', 1, [node('d', 'drumPattern', { pattern, bank })])])).warnings.join();
    expect(warn('sbd*4', 'RolandTR909')).toContain('so it is silent');
    expect(warn('sbd*4', '')).toBe('');
    expect(warn('bd*4', 'RolandTR909')).toBe('');
  });

  it('writes the fader even at 1, because Strudel defaults to a gain of 0.8', () => {
    expect(compileProject(project([track('Pad', 1, [notes('c3')])])).cleanCode).toContain('.gain(1)');
  });

  it('never sends a delay feedback of 0, which would switch the delay off', () => {
    expect(exprOf([notes('c3'), node('fx', 'delay', { amount: 0.5, time: 0.25, feedback: 0 })])).toContain('.delayfeedback(0.01)');
  });

  it('chops the part between Begin and End, and warns that Slice ignores them', async () => {
    const chopped = await haps(exprOf([node('d', 'drumPattern', { pattern: 'brk' }), node('s', 'sampler', { begin: 0.5, chop: 2 })]), 0, 1);
    expect(chopped.map((h) => [h.value.begin, h.value.end])).toEqual([[0.5, 0.75], [0.75, 1]]);
    const sliced = compileTrackGraph(track('t', 1, [node('d', 'drumPattern', { pattern: 'brk' }), node('s', 'sampler', { begin: 0.5, sliceCount: 8 })]), 'clean');
    expect(sliced.expression).not.toContain('.begin(');
    expect(sliced.warnings.join()).toContain('Begin and End have no effect');
  });
});

describe('randomness', () => {
  it('picks a sound for each hit of an a|b lane', async () => {
    const [layer] = compileGridLayers(lanes({ sound: 'hh|oh', steps: [0, 1, 2, 3, 4, 5, 6, 7] }));
    const picks = (await haps(`s("${layer.mini}").seed(${layer.seed})`, 0, 1)).map((h) => h.value.s);
    expect(new Set(picks).size).toBe(2);
  });

  it('gives chance hits in different tracks and layers their own seed', async () => {
    const beat = (id: string, orbit: number, sound: string) =>
      track(id, orbit, [node('d', 'drumPattern', { pattern: 'bd' })], { mode: 'grid', grid: lanes({ sound, steps: [0, 4, 8, 12], chance: { 0: 0.5, 4: 0.5, 8: 0.5, 12: 0.5 } }) });
    const { cleanTracks } = compileProject(project([beat('a', 1, 'bd'), beat('b', 2, 'hh')]));
    const at = await Promise.all(cleanTracks.map(async (t) => new Set((await haps(t.expression, 0, 64)).map((h) => Number(h.whole.begin)))));
    const same = Array.from({ length: 256 }, (_, i) => i / 4).filter((t) => at[0].has(t) === at[1].has(t)).length;
    expect(same).toBeGreaterThan(80);
    expect(same).toBeLessThan(176);
    const layers = compileGridLayers(lanes({ sound: 'bd', steps: [0], chance: { 0: 0.5 } }, { sound: 'hh', steps: [0], gain: 0.5, chance: { 0: 0.5 } }));
    expect(layers.map((l) => l.seed)).toEqual([1, 2]);
  });

  it('can play a chance hit on the very first beat', async () => {
    const [layer] = compileGridLayers(lanes({ sound: 'hh', steps: [0], chance: { 0: 0.99 } }), { seedBase: 100 });
    expect(await haps(`s("${layer.mini}").seed(${layer.seed})`, 0, 1)).toHaveLength(1);
  });
});

describe('clips play from their own first bar', () => {
  const bars = (count: 1 | 2 | 4): ClipGrid => ({
    ...createDefaultGrid('melodic'),
    bars: count,
    notes: ['c3', 'd3', 'e3', 'f3'].slice(0, count).map((pitch, b) => ({ id: pitch, pitch, step: b * 16, length: 1 })),
  });
  const heard = async (loop: [number, number], clips: Partial<Track['clips'][number]>, cycles: number) => {
    const t = track('t', 1, [notes('c3')], clips);
    return (await haps(compileProject(project([t], loop)).cleanTracks[0].expression, 0, cycles)).map((h) => String(h.value.note)[0]).join('');
  };

  it('when the loop starts inside the clip', async () => {
    expect(await heard([2, 4], { mode: 'grid', grid: bars(4) }, 2)).toBe('ef');
    expect(await heard([1, 4], { mode: 'pattern', patternOverride: '<c3 d3 e3 f3>' }, 3)).toBe('def');
  });

  it('on every pass, when the grid does not fit the clip evenly', async () => {
    expect(await heard([0, 3], { mode: 'grid', grid: bars(2), lengthBars: 3 }, 6)).toBe('cdccdc');
    expect(await heard([0, 4], { mode: 'grid', grid: bars(2), lengthBars: 3 }, 8)).toBe('cdccdc');
  });

  it('without extra code for clips that already line up', () => {
    const code = compileProject(project([track('t', 1, [notes('c3')], { mode: 'grid', grid: bars(2) })])).cleanCode;
    expect(code).not.toMatch(/early|ribbon/);
  });
});

describe('mixer and routing', () => {
  it('keeps jux in stereo and lets the pan move both sides', async () => {
    const pans = async (pan: number) => {
      const t = track('t', 1, [notes('c3'), node('g', 'groove', { juxRev: true })]);
      const { tracks, cleanTracks } = compileProject(project([{ ...t, mixer: { ...t.mixer, pan } }]));
      const runtime = tracks[0].expression.replace(/uiPan\('t', ([\d.]+)\)/, '$1').replace(/uiGain\('t', ([\d.]+)\)/, '$1').replace(/\.analyze\([^)]*\)/, '');
      const read = async (code: string) => (await haps(code, 0, 1)).map((h) => (h.value.pan as number | undefined) ?? 0.5).sort();
      return [await read(cleanTracks[0].expression), await read(runtime)];
    };
    expect(await pans(0.5)).toEqual([[0, 1], [0, 1]]);
    expect(await pans(0.25)).toEqual([[-0.25, 0.75], [-0.25, 0.75]]);
  });

  it('ducks every orbit of a track whose branches have their own', async () => {
    const pad = track('Pad', 2, []);
    pad.nodes = [notes('c3'), node('d', 'delay', { amount: 0.4 }), node('r', 'reverb', { amount: 0.4 }), node('out', 'trackOut')];
    pad.edges = [['src', 'd'], ['src', 'r'], ['d', 'out'], ['r', 'out']].map(([source, target], i) => ({ id: `e${i}`, source, target }));
    const kick = track('Kick', 1, [node('k', 'drumPattern', { pattern: 'bd' }), node('duck', 'duck', { duckTarget: 2 })]);
    const { cleanTracks } = compileProject(project([kick, pad]));
    const orbits = [...new Set((await haps(cleanTracks[1].expression, 0, 1)).map((h) => h.value.orbit))].sort();
    expect(orbits).toHaveLength(2);
    expect((await haps(cleanTracks[0].expression, 0, 1))[0].value.duckorbit).toEqual(orbits);
  });

  it('has the drums duck the others in the presets, never the reverse', () => {
    for (const p of LIBRARY_PRESETS) {
      for (const t of p.tracks) {
        for (const n of t.nodes.filter((x) => x.type === 'duck')) {
          const target = p.tracks.find((x) => x.orbit === n.params.duckTarget);
          expect([p.name, t.nodes.some((x) => x.type === 'drumPattern'), target?.nodes.some((x) => x.type === 'drumPattern')]).toEqual([p.name, true, false]);
        }
      }
    }
  });
});
