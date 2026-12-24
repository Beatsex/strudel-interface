import { beforeAll, describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import { decodeShareCode, encodeShareCode } from '../store/persistence';
import { emptyProject } from '../store/presets';
import { withConnection } from '../store/patchGraph';
import { useProjectStore } from '../store/useProjectStore';
import { NODE_TEMPLATES, type NodeParamValues, type PatchEdge, type PatchNode, type PatchNodeType, type Track } from '../types/project';
import { compileTrackGraph } from './compileGraph';
import { compileProject } from './compileProject';
import { modRange, modTargets } from './modulators';

const { evalScope, evaluate } = core as unknown as {
  evalScope: (...m: unknown[]) => Promise<void>;
  evaluate: (code: string, transpiler?: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => Array<{ value: Record<string, unknown> }> } }>;
};
beforeAll(() => evalScope(core, mini));

const node = (id: string, type: PatchNodeType, params: NodeParamValues = {}): PatchNode => ({
  id, type, label: id, position: { x: 0, y: 0 }, params: { ...NODE_TEMPLATES[type].defaultParams, ...params },
});
/** Notes → module → Track Out, plus modulators with their cables. */
function patch(module: PatchNode, mods: PatchNode[], cables: Array<[string, string, string?]>): Track {
  const nodes = [node('src', 'notePattern', { pattern: 'c3 eb3', synth: 'sawtooth' }), module, node('out', 'trackOut'), ...mods];
  const edges: PatchEdge[] = [
    { id: 'a', source: 'src', target: module.id },
    { id: 'b', source: module.id, target: 'out' },
    ...cables.map(([source, target, param], i) => ({ id: `m${i}`, source, target, ...(param ? { param } : {}) })),
  ];
  return { id: 't', name: 'T', color: '#fff', orbit: 1, mixer: { gain: 0.8, pan: 0.3, muted: false, solo: false }, clips: [], nodes, edges };
}
const code = (track: Track) => compileTrackGraph(track, 'clean').expression;
const cutoff = node('f', 'filter', { cutoff: 800, envDepth: 0 });

describe('LFO module', () => {
  it('moves a filter while the note sounds and leaves the knob its value', () => {
    const out = code(patch(cutoff, [node('l', 'lfo', { lfoDepth: 0.5, lfoSync: '1/4' })], [['l', 'f', 'cutoff']]));
    expect(out).toContain('.lpf(800)');
    // 1.5 octaves to each side of 800 Hz
    expect(out).toContain(".lfo({ control: 'cutoff', sync: 4, shape: 'sine', depthabs: 1979.899, dcoffset: -0.2612 })");
  });

  it('is read once per note for random shapes, on request, and where superdough cannot move the knob', () => {
    const rand = code(patch(cutoff, [node('l', 'lfo', { lfoShape: 'random', lfoSync: '1/4' })], [['l', 'f', 'cutoff']]));
    expect(rand).toContain('.lpf(rand.segment(1).fast(4).range(');
    expect(rand).not.toContain('.lfo(');
    expect(code(patch(cutoff, [node('l', 'lfo', { lfoMode: 'note' })], [['l', 'f', 'cutoff']]))).toContain('.lpf(sine.range(');
    expect(code(patch(node('g', 'groove'), [node('l', 'lfo')], [['l', 'g']]))).toMatch(/sine\.range\(/);
  });

  it('moves several modules, and two LFOs can share a knob', () => {
    const two = patch(cutoff, [node('l', 'lfo'), node('k', 'lfo', { lfoSync: '1/8' })], [['l', 'f', 'cutoff'], ['l', 'out', 'pan'], ['k', 'f', 'cutoff']]);
    expect(code(two).match(/control: 'cutoff'/g)).toHaveLength(2);
    expect(code(two)).toContain(".keep(pan(0.5)).lfo({ control: 'pan'");
  });

  it('does nothing when bypassed, unplugged or at depth 0', () => {
    const plain = code(patch(cutoff, [], []));
    expect(code(patch(cutoff, [{ ...node('l', 'lfo'), bypassed: true }], [['l', 'f']]))).toBe(plain);
    expect(code(patch(cutoff, [node('l', 'lfo')], []))).toBe(plain);
    expect(code(patch(cutoff, [node('l', 'lfo', { lfoDepth: 0 })], [['l', 'f']]))).toBe(plain);
  });

  it('never leaves a send at 0, which superdough would skip', () => {
    expect(code(patch(node('d', 'delay', { amount: 0 }), [node('l', 'lfo')], [['l', 'd', 'amount']]))).toContain('.delay(0.001)');
  });

  it('keeps the mixer’s pan as the middle of an auto-pan', () => {
    const project = { ...emptyProject(), tracks: [{ ...patch(cutoff, [node('l', 'lfo', { lfoShape: 'random' })], [['l', 'out', 'pan']]), clips: [{ id: 'c', name: 'c', startBar: 0, lengthBars: 1, mode: 'track' as const, patternOverride: '', rawCode: '' }] }] };
    expect(compileProject(project).cleanCode).toContain('.add(pan(-0.2))');
  });

  it('stays inside the knob’s travel', () => {
    expect(modRange(node('f', 'filter', { cutoff: 100 }), 'cutoff', 1, 1).low).toBe(60);
    expect(modRange(node('out', 'trackOut'), 'volume', 1, 1)).toEqual({ value: 1, low: 0, high: 1 });
  });

  it('writes code Strudel can run', async () => {
    for (const [type, params] of [['chorus', {}], ['flanger', {}], ['compressor', {}], ['stereo', {}], ['level', { noteLength: 0.5 }], ['pitchMotion', { pmVibDepth: 1 }], ['fmStack', {}], ['wavetable', { warpMode: 'fold', warpAmount: 0.2 }], ['zzfx', { zNoise: 1 }], ['rhythm', { linger: '1/4', shuffleParts: 4, scrambleParts: 4, chunkParts: 4, hurry: 2, press: 0.5, late: 0.1, brak: true }]] as Array<[PatchNodeType, NodeParamValues]>) {
      const m = node('m', type, params);
      const mods = modTargets(m, 'lfo').length ? [node('l', 'lfo')] : [];
      const { pattern } = await evaluate(code(patch(m, mods, mods.map(() => ['l', 'm']))), transpiler);
      expect(pattern.queryArc(0, 1).length, type).toBeGreaterThan(0);
    }
  });
});

describe('Mod Envelope', () => {
  it('pulls the knob up once per note, and only offers knobs that move while a note sounds', () => {
    const out = code(patch(cutoff, [node('e', 'modEnv', { envAmount: 0.5 })], [['e', 'f', 'cutoff']]));
    expect(out).toContain(".env({ control: 'cutoff', attack: 0.05, decay: 0.3, sustain: 0, release: 0.1, depthabs: 1462.7417 })");
    expect(modTargets(cutoff, 'modEnv')).toEqual(['cutoff', 'resonance']);
  });
});

describe('modulator cables', () => {
  const id = (p: string) => `${p}-new`;
  it('join the sound cable instead of replacing it, and the other way round', () => {
    const track = patch(cutoff, [node('l', 'lfo')], []);
    const wired = withConnection(track.nodes, track.edges, 'l', 'f', id)!;
    expect(wired).toHaveLength(3);
    const other = [...track.nodes, node('src2', 'notePattern')];
    expect(withConnection(other, wired, 'src2', 'f', id)!.map((e) => e.source)).toEqual(['f', 'l', 'src2']);
    expect(withConnection(track.nodes, track.edges, 'src', 'l', id)).toBeNull();
  });

  it('the ~ button wires an LFO, survives saving, and takes it off again; adding an effect still splices in', async () => {
    const s = () => useProjectStore.getState();
    const track = patch(cutoff, [], []);
    s().importProject({ ...emptyProject(), tracks: [track] });
    const now = () => s().project.tracks[0];
    s().toggleLfo('t', 'f', 'cutoff');
    s().toggleLfo('t', 'out', 'pan');
    expect(now().edges.filter((e) => e.param).map((e) => e.param)).toEqual(['cutoff', 'pan']);
    expect((await decodeShareCode(await encodeShareCode(s().project)))!.tracks[0].edges).toEqual(now().edges);
    s().addNode('t', 'reverb');
    expect(code(now())).toMatch(/lpf\(800\).*room\(/);
    const version = s().structureVersion;
    s().updateNodeParam('t', 'f', { cutoff: 900 }, false);
    expect(s().structureVersion).toBe(version + 1);
    s().toggleLfo('t', 'f', 'cutoff');
    s().toggleLfo('t', 'out', 'pan');
    expect(now().nodes.some((n) => n.type === 'lfo')).toBe(false);
  });
});

describe('synths inside a bank', () => {
  it('get an alias in exported code, so they also sound on strudel.cc', () => {
    const track = patch(cutoff, [], []);
    track.nodes[0] = node('src', 'drumPattern', { pattern: 'sbd ~ hh', bank: 'RolandTR909' });
    track.clips = [{ id: 'c', name: 'c', startBar: 0, lengthBars: 1, mode: 'track', patternOverride: '', rawCode: '' }];
    const out = compileProject({ ...emptyProject(), tracks: [track] });
    expect(out.cleanCode).toContain("soundAlias('sbd', 'rolandtr909_sbd')");
    expect(out.cleanCode.match(/soundAlias/g)).toHaveLength(1);
    expect(out.runtimeCode).not.toContain('soundAlias');
  });
});
