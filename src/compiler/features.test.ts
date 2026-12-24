import { compileGridLayers } from './compileGrid';
import { gridFromClip } from './seedGrid';
import { beforeAll, describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { transpiler } from '@strudel/transpiler';
import { compileTrackGraph, ottSettings } from './compileGraph';
import { compileGridToMini } from './compileGrid';
import { compileProject } from './compileProject';
import { clonePreset, PRESET_PROJECTS } from '../store/presets';
import { DEFAULT_MASTER, type ClipGrid, type PatchNode, type Track } from '../types/project';

type Hap = { value: Record<string, unknown>; whole?: { begin: unknown }; hasOnset: () => boolean };
type Pat = { queryArc: (b: number, e: number) => Hap[] };

const { evalScope, evaluate } = core as unknown as {
  evalScope: (...m: unknown[]) => Promise<void>;
  evaluate: (code: string, transpiler?: unknown) => Promise<{ pattern: Pat }>;
};

beforeAll(async () => {
  // Live values are patterns in the engine too
  const live = (_: string, v: number) => (core as unknown as { ref: (get: () => number) => unknown }).ref(() => v);
  await evalScope(core, mini, tonal, { uiParam: live, uiGain: live, uiPan: live });
});

async function run(expr: string): Promise<Pat> {
  const { pattern } = await evaluate(expr, transpiler);
  return pattern;
}

/** Source → module → Track Out. */
function chain(source: PatchNode, ...modules: PatchNode[]): Pick<Track, 'id' | 'name' | 'nodes' | 'edges'> {
  const nodes = [source, ...modules, { id: 'out', type: 'trackOut', label: 'Out', position: { x: 900, y: 0 }, params: {} } as PatchNode];
  const edges = nodes.slice(1).map((n, i) => ({ id: `e${i}`, source: nodes[i].id, target: n.id }));
  return { id: 't', name: 'T', nodes, edges };
}

const notes = (pattern: string): PatchNode => ({
  id: 'src',
  type: 'notePattern',
  label: 'Notes',
  position: { x: 0, y: 0 },
  params: { pattern, synth: 'sawtooth' },
});

describe('LFO modulation', () => {
  it('replaces a knob value with a continuous signal sampled per event', async () => {
    const track = chain(notes('c3*4'), {
      id: 'f',
      type: 'filter',
      label: 'Filter',
      position: { x: 100, y: 0 },
      params: { filterType: 'lpf', cutoff: 900, mods: { cutoff: { shape: 'saw', rate: 1, min: 200, max: 1000 } } },
    });
    const clean = compileTrackGraph(track, 'clean').expression;
    expect(clean).toContain('.lpf(saw.range(200, 1000))');
    const runtime = compileTrackGraph(track, 'runtime').expression;
    expect(runtime).toContain('.lpf(saw.range(200, 1000))');
    expect(runtime).not.toContain("uiParam('n:f:cutoff'");

    const haps = (await run(clean)).queryArc(0, 1);
    expect(haps.map((h) => h.value.cutoff)).toEqual([200, 400, 600, 800]);
  });

  it('emits .slow(rate) for multi-cycle periods and turns on a param that is otherwise off', () => {
    const track = chain(notes('c3'), {
      id: 'd',
      type: 'drive',
      label: 'Drive',
      position: { x: 100, y: 0 },
      params: { distort: 0, mods: { distort: { shape: 'perlin', rate: 8, min: 0, max: 2 } } },
    });
    expect(compileTrackGraph(track, 'clean').expression).toContain('.distort(perlin.slow(8).range(0, 2))');
  });
});

describe('chords and voicings', () => {
  it('voices chord symbols above the anchor', async () => {
    const track = chain({
      id: 'src',
      type: 'chordPattern',
      label: 'Chords',
      position: { x: 0, y: 0 },
      params: { progression: '<C Am>', chordOutput: 'voicing', anchor: 'c4', voicingMode: 'above', synth: 'none' },
    });
    const expr = compileTrackGraph(track, 'clean').expression;
    expect(expr).toBe(`chord("<C Am>").anchor('c4').mode('above').voicing()`);
    const first = (await run(expr)).queryArc(0, 1).map((h) => h.value.note);
    expect(first.length).toBeGreaterThanOrEqual(3);
  });

  it('derives root notes for a bassline', async () => {
    const track = chain({
      id: 'src',
      type: 'chordPattern',
      label: 'Bass',
      position: { x: 0, y: 0 },
      params: { progression: '<Cm9 Fm9>', chordOutput: 'root', rootOctave: 2, synth: 'sawtooth' },
    });
    const expr = compileTrackGraph(track, 'clean').expression;
    const pat = await run(expr);
    expect(pat.queryArc(0, 1).map((h) => h.value.note)).toEqual(['C2']);
    expect(pat.queryArc(1, 2).map((h) => h.value.note)).toEqual(['F2']);
  });

  it('adds scaleTranspose to the Scale module', () => {
    const track = chain(notes('0 2 4'), {
      id: 's',
      type: 'scale',
      label: 'Scale',
      position: { x: 100, y: 0 },
      params: { root: 'C', scaleMode: 'major', scaleSteps: 2 },
    });
    expect(compileTrackGraph(track, 'clean').expression).toContain(".scale('C:major').scaleTranspose(2)");
  });
});

describe('sound sources', () => {
  it('adds unison/spread for supersaw and partials for basic oscillators', () => {
    const voice = (params: PatchNode['params']): PatchNode => ({ id: 'v', type: 'synthVoice', label: 'V', position: { x: 100, y: 0 }, params });
    const saw = compileTrackGraph(chain(notes('c3'), voice({ waveform: 'supersaw', unison: 7, spread: 0.8 })), 'clean');
    expect(saw.expression).toContain(".s('supersaw').unison(7).spread(0.8)");
    const add = compileTrackGraph(chain(notes('c3'), voice({ waveform: 'sine', partials: '1 0.5 0.25' })), 'clean');
    expect(add.expression).toContain('.partials([1, 0.5, 0.25])');
    const gm = compileTrackGraph(chain(notes('c3'), voice({ waveform: 'gm_piano', partials: '1 0.5' })), 'clean');
    expect(gm.expression).not.toContain('partials');
    const empty = compileTrackGraph(chain(notes('c3'), voice({ waveform: 'sine', partials: '' })), 'clean');
    expect(empty.expression).not.toContain('partials');
  });
});

describe('pattern transforms', () => {
  it('compiles off, ply, iter, swing and a conditional action that evaluate in Strudel', async () => {
    const track = chain(notes('c3 e3'), {
      id: 'v',
      type: 'variation',
      label: 'Var',
      position: { x: 100, y: 0 },
      params: { offShift: 0.125, offInterval: 12, ply: 2, iter: 4, swing: 0.1, condition: 'every', conditionN: 4, action: 'fast2' },
    });
    const expr = compileTrackGraph(track, 'clean').expression;
    expect(expr).toContain('.off(0.125, x => x.add(note(12)))');
    expect(expr).toContain('.ply(2).iter(4).swingBy(0.1, 4).lastOf(4, x => x.fast(2))');
    // 2 notes, doubled by off() and again by ply(2): 8 onsets per cycle
    const onsets = (await run(expr)).queryArc(0, 1).filter((h) => h.hasOnset());
    expect(onsets).toHaveLength(8);
  });

  it('imposes structure and a mask', async () => {
    const track = chain(notes('c3'), {
      id: 'sm',
      type: 'structMask',
      label: 'SM',
      position: { x: 100, y: 0 },
      params: { structPattern: 'x ~ x x', maskPattern: '1 1 0 1' },
    });
    const expr = compileTrackGraph(track, 'clean').expression;
    expect(expr).toBe(`note("c3").s('sawtooth').struct("x ~ x x").mask("1 1 0 1")`);
    expect((await run(expr)).queryArc(0, 1)).toHaveLength(2);
  });

  it('writes step chance as `?`, random lanes as `|` and repeated hits as `!`', async () => {
    const grid: ClipGrid = {
      kind: 'drums',
      bars: 1,
      stepsPerBar: 8,
      drumLanes: [
        { id: 'a', sound: 'hh|oh', steps: [0, 1, 2, 3], chance: { 3: 0.25 } },
        { id: 'b', sound: 'bd', steps: [4, 5, 6] },
      ],
      notes: [],
    };
    const miniStr = compileGridToMini(grid);
    expect(miniStr).toBe('[hh|oh]!3 [hh|oh]?0.75 ~ ~ ~ ~, ~ ~ ~ ~ bd!3 ~');
    const haps = (await run(`s("${miniStr}")`)).queryArc(0, 1);
    const bd = haps.filter((h) => h.value.s === 'bd');
    expect(bd).toHaveLength(3);
  });
});

describe('sampler, color and ducking', () => {
  it('compiles sample controls', () => {
    const track = chain(
      { id: 'src', type: 'drumPattern', label: 'Brk', position: { x: 0, y: 0 }, params: { pattern: 'breaks' } },
      {
        id: 's',
        type: 'sampler',
        label: 'Sampler',
        position: { x: 100, y: 0 },
        params: { begin: 0.25, end: 0.75, speed: 2, cutGroup: 1, loop: true, chop: 4, sliceCount: 8, slicePattern: '0 3 2 1' },
      },
    );
    expect(compileTrackGraph(track, 'clean').expression).toBe(
      `s("breaks").slice(8, "0 3 2 1").chop(4).begin(0.25).end(0.75).speed(2).cut(1).loop(1)`,
    );
  });

  it('compiles vowel, shape, coarse, tremolo, compressor and duck', () => {
    const track = chain(
      notes('c3'),
      {
        id: 'c',
        type: 'color',
        label: 'Color',
        position: { x: 100, y: 0 },
        params: { vowel: 'a', shape: 0.3, coarse: 4, tremolo: 4, tremoloDepth: 0.5, compressor: true },
      },
      { id: 'd', type: 'duck', label: 'Duck', position: { x: 200, y: 0 }, params: { duckTarget: 3, duckDepth: 0.7, duckAttack: 0.2 } },
    );
    expect(compileTrackGraph(track, 'clean').expression).toBe(
      `note("c3").s('sawtooth').vowel("a").coarse(4).shape(0.3).tremolo(4).tremolodepth(0.5).compressor("-20:20:10:.002:.02").duckorbit(3).duckdepth(0.7).duckattack(0.2)`,
    );
  });
});

describe('outputs and project options', () => {
  it('routes tracks to MIDI/OSC, adds export visuals and Hydra, and still transpiles', () => {
    const project = clonePreset('midnight-electro');
    project.tracks[0].output = { target: 'midi', midiPort: 'IAC Driver Bus 1', midiChannel: 2 };
    project.tracks[1].output = { target: 'osc' };
    project.exportVisuals = true;
    project.hydraCode = 'osc(10).out()';
    const res = compileProject(project);
    expect(res.cleanCode).toContain(".midichan(2).midi('IAC Driver Bus 1')");
    expect(res.cleanCode).toContain('.osc()');
    expect(res.cleanCode).toContain('._punchcard()');
    expect(res.cleanCode).toContain('await initHydra({ detectAudio: true })\nosc(10).out()');
    expect(res.runtimeCode).not.toContain('_punchcard');
    expect(res.runtimeCode).not.toContain('osc(10)');
    const transpile = transpiler as (code: string) => { output: string };
    expect(() => transpile(res.cleanCode)).not.toThrow();
    expect(() => transpile(res.runtimeCode)).not.toThrow();
  });
});

describe('time window and ladder filter', () => {
  const win = (params: PatchNode['params']): PatchNode => ({ id: 'w', type: 'timeWindow', label: 'W', position: { x: 100, y: 0 }, params });

  it('emits nothing at defaults', () => {
    const expr = compileTrackGraph(chain(notes('c3 e3'), win({ zoomStart: 0, zoomEnd: 1, fastGap: 1, ribbonCycles: 0, segments: 0 })), 'clean').expression;
    expect(expr).toBe(`note("c3 e3").s('sawtooth')`);
  });

  it('zooms, squeezes, loops and segments with real Strudel results', async () => {
    const zoom = compileTrackGraph(chain(notes('c3 d3 e3 f3'), win({ zoomStart: 0.5, zoomEnd: 1 })), 'clean').expression;
    expect(zoom).toContain('.zoom(0.5, 1)');
    expect((await run(zoom)).queryArc(0, 1).filter((h) => h.hasOnset()).map((h) => h.value.note)).toEqual(['e3', 'f3']);

    const gap = compileTrackGraph(chain(notes('c3 e3'), win({ fastGap: 2 })), 'clean').expression;
    expect(gap).toContain('.fastGap(2)');
    expect((await run(gap)).queryArc(0, 1).filter((h) => h.hasOnset())).toHaveLength(2);

    const rib = compileTrackGraph(chain(notes('<c3 e3 g3>'), win({ ribbonOffset: 1, ribbonCycles: 1 })), 'clean').expression;
    expect(rib).toContain('.ribbon(1, 1)');
    const pat = await run(rib);
    expect([0, 1, 2].map((c) => pat.queryArc(c, c + 1)[0].value.note)).toEqual(['e3', 'e3', 'e3']);

    const seg = compileTrackGraph(chain(notes('c3'), win({ segments: 4 })), 'clean').expression;
    expect((await run(seg)).queryArc(0, 1)).toHaveLength(4);
  });

  it('adds the ladder model only to the low-pass filter', () => {
    const filter = (filterType: 'lpf' | 'hpf'): PatchNode => ({ id: 'f', type: 'filter', label: 'F', position: { x: 100, y: 0 }, params: { filterType, cutoff: 800, ladder: true } });
    expect(compileTrackGraph(chain(notes('c3'), filter('lpf')), 'clean').expression).toContain(".ftype('ladder')");
    expect(compileTrackGraph(chain(notes('c3'), filter('hpf')), 'clean').expression).not.toContain('ftype');
  });
});

describe('synth voice modulation', () => {
  const voice = (params: PatchNode['params']): PatchNode => ({ id: 'v', type: 'synthVoice', label: 'V', position: { x: 100, y: 0 }, params });

  it('adds vibrato, pitch envelope, noise, FM envelope and pulse width, all read by Strudel', async () => {
    const expr = compileTrackGraph(
      chain(notes('c3'), voice({ waveform: 'pulse', fm: 2, fmdecay: 0.3, fmsustain: 0.1, vib: 6, vibmod: 0.5, penv: 12, pdecay: 0.05, noise: 0.2, pw: 0.3, pwrate: 0.5, pwsweep: 0.2 })),
      'clean',
    ).expression;
    const v = (await run(expr)).queryArc(0, 1)[0].value;
    expect(v).toMatchObject({ s: 'pulse', fmdecay: 0.3, fmsustain: 0.1, vib: 6, vibmod: 0.5, penv: 12, pdecay: 0.05, noise: 0.2, pw: 0.3, pwrate: 0.5, pwsweep: 0.2 });
  });

  it('leaves them out at zero, and pulse width off other waveforms', () => {
    const expr = compileTrackGraph(chain(notes('c3'), voice({ waveform: 'sawtooth', vibmod: 0, penv: 0, noise: 0, fmdecay: 0.3, fm: 0, pw: 0.3 })), 'clean').expression;
    expect(expr).not.toMatch(/vib|penv|noise|fmdecay|\.pw\(/);
  });
});

describe('OTT squash', () => {
  const ott = (ottDepth: number): PatchNode => ({ id: 'o', type: 'ott', label: 'OTT', position: { x: 100, y: 0 }, params: { ottDepth, ottTime: 0.5 } });

  it('compresses harder with depth and leaves the make-up gain to the compressor', async () => {
    for (const depth of [0.25, 0.5, 1]) {
      const { compressor, postgain } = ottSettings(depth, 0.5);
      const [threshold, ratio] = compressor.split(':').map(Number);
      // Web Audio adds 0.6 of a full-scale peak's reduction back by itself
      const reduction = -threshold * (1 - 1 / ratio);
      const peakOut = -0.4 * reduction + 20 * Math.log10(postgain);
      expect(peakOut).toBeLessThan(0);
      expect(postgain).toBeLessThanOrEqual(1);
    }
    expect(ottSettings(1, 0.5).compressor.split(':').map(Number)[1]).toBeGreaterThan(ottSettings(0.25, 0.5).compressor.split(':').map(Number)[1]);

    const expr = compileTrackGraph(chain(notes('c3'), ott(0.5)), 'clean').expression;
    const v = (await run(expr)).queryArc(0, 1)[0].value;
    expect(v.compressor).toBe(-28);
    expect(v.postgain).toBeLessThanOrEqual(1);
  });

  it('is off at depth 0', () => {
    expect(compileTrackGraph(chain(notes('c3'), ott(0)), 'clean').expression).not.toContain('compressor');
  });
});

describe('grid lane volume, mute and note velocity', () => {
  it('plays quieter lanes as velocity layers and drops muted lanes', async () => {
    const { compileGridLayers } = await import('./compileGrid');
    const { createDefaultGrid } = await import('../types/project');
    const grid = createDefaultGrid('drums');
    grid.drumLanes = [
      { id: 'a', sound: 'bd', steps: [0, 8] },
      { id: 'b', sound: 'hh', steps: [2, 6], gain: 0.5 },
      { id: 'c', sound: 'sd', steps: [4], muted: true },
    ];
    const layers = compileGridLayers(grid);
    expect(layers).toEqual([
      { mini: 'bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~', velocity: 1 },
      { mini: '~ ~ hh ~ ~ ~ hh ~ ~ ~ ~ ~ ~ ~ ~ ~', velocity: 0.5 },
    ]);
    const track = {
      id: 't',
      name: 'Drums',
      nodes: [
        { id: 'd', type: 'drumPattern' as const, label: 'Drums', position: { x: 0, y: 0 }, params: { pattern: 'bd' } },
        { id: 'out', type: 'trackOut' as const, label: 'Out', position: { x: 0, y: 0 }, params: {} },
      ],
      edges: [{ id: 'e', source: 'd', target: 'out' }],
    };
    const res = compileTrackGraph(track, 'clean', undefined, { kind: 'drums', mini: 'x', layers });
    expect(res.expression).toContain('stack(s("bd');
    expect(res.expression).toContain('.velocity(0.5)');
  });

  it('groups notes by velocity', async () => {
    const { compileGridLayers } = await import('./compileGrid');
    const { createDefaultGrid } = await import('../types/project');
    const grid = createDefaultGrid('melodic');
    grid.notes = [
      { id: '1', pitch: 'c3', step: 0, length: 4 },
      { id: '2', pitch: 'e3', step: 4, length: 4, velocity: 0.3 },
    ];
    expect(compileGridLayers(grid).map((l) => l.velocity)).toEqual([1, 0.3]);
  });
});

describe('tuned drum lanes', () => {
  it('leaves untuned lanes byte-identical', async () => {
    const { compileGridLayers, compileGridToMini } = await import('./compileGrid');
    const { createDefaultGrid } = await import('../types/project');
    const grid = createDefaultGrid('drums');
    grid.drumLanes = [{ id: 'a', sound: 'bd', steps: [0, 8] }];
    expect(compileGridToMini(grid)).toBe('bd ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~ ~ ~');
    const layers = compileGridLayers(grid);
    expect(layers).toHaveLength(1);
    expect('note' in layers[0]).toBe(false);
  });

  it('compiles a synth lane (oscillator sound) like any tuned lane', async () => {
    const grid: ClipGrid = {
      kind: 'drums',
      bars: 1,
      stepsPerBar: 16,
      notes: [],
      drumLanes: [{ id: 'l', sound: 'sawtooth', steps: [0, 4, 8], pitch: { 4: 'g1', 8: 'c2' }, length: { 0: 4 } }],
    };
    const { compileGridLayers } = await import('./compileGrid');
    const [layer] = compileGridLayers(grid);
    expect(layer.mini).toBe('sawtooth@4 sawtooth ~ ~ ~ sawtooth ~ ~ ~ ~ ~ ~ ~');
    expect(layer.note).toBe('c2@4 g1 ~ ~ ~ c2 ~ ~ ~ ~ ~ ~ ~');
    expect(layer.clip).toBe(true);
  });

  it('compiles a chord as one s() hit with a bracketed note chord of the same shape', async () => {
    const grid: ClipGrid = {
      kind: 'drums',
      bars: 1,
      stepsPerBar: 16,
      notes: [],
      drumLanes: [{ id: 'l', sound: 'supersaw', steps: [0, 8], pitch: { 0: 'c3,eb3,g3' }, length: { 0: 8 } }],
    };
    const { compileGridLayers } = await import('./compileGrid');
    const [layer] = compileGridLayers(grid);
    expect(layer.mini).toBe('supersaw@8 supersaw ~ ~ ~ ~ ~ ~ ~');
    expect(layer.note).toBe('[c3,eb3,g3]@8 c2 ~ ~ ~ ~ ~ ~ ~');
  });

  it('compiles a tuned lane as s(...).note(...) of the same shape', async () => {
    const { compileGridLayers } = await import('./compileGrid');
    const { createDefaultGrid } = await import('../types/project');
    const grid = createDefaultGrid('drums');
    grid.drumLanes = [
      { id: 'a', sound: 'bd', steps: [0] },
      { id: 'b', sound: '808', steps: [0, 1, 2, 8], pitch: { 8: 'eb2' }, length: { 8: 4 } },
    ];
    const layers = compileGridLayers(grid);
    expect(layers[1]).toEqual({
      mini: '808 808 808 ~ ~ ~ ~ ~ 808@4 ~ ~ ~ ~',
      note: 'c2 c2 c2 ~ ~ ~ ~ ~ eb2@4 ~ ~ ~ ~',
      velocity: 1,
      clip: true,
    });
    const track = {
      id: 't',
      name: 'Drums',
      nodes: [
        { id: 'd', type: 'drumPattern' as const, label: 'Drums', position: { x: 0, y: 0 }, params: { pattern: 'bd' } },
        { id: 'out', type: 'trackOut' as const, label: 'Out', position: { x: 0, y: 0 }, params: {} },
      ],
      edges: [{ id: 'e', source: 'd', target: 'out' }],
    };
    const res = compileTrackGraph(track, 'clean', undefined, { kind: 'drums', mini: 'x', layers });
    expect(res.expression).toContain('s("808 808 808');
    expect(res.expression).toContain('.note("c2 c2 c2');
    expect(res.expression).toContain('.clip(1)');
  });
});

describe('modulation and tone effects', () => {
  const fx = (type: PatchNode['type'], params: PatchNode['params']): PatchNode => ({ id: 'x', type, label: type, position: { x: 100, y: 0 }, params });
  const value = async (type: PatchNode['type'], params: PatchNode['params']) => {
    const { expression } = compileTrackGraph(chain(notes('c3'), fx(type, params)), 'clean');
    return (await run(expression)).queryArc(0, 1)[0].value;
  };

  it('reach superdough under the names it reads', async () => {
    expect(await value('phaser', { phaserRate: 2, phaserDepth: 0.5, phaserCenter: 800, phaserSweep: 1000 })).toMatchObject({ phaserrate: 2, phaserdepth: 0.5, phasercenter: 800, phasersweep: 1000 });
    expect(await value('gate', { gateRate: 8, gateDepth: 1, gateShape: 'square', gateSkew: 0.3 })).toMatchObject({ tremolosync: 8, tremolodepth: 1, tremoloshape: 'square', tremoloskew: 0.3 });
    expect(await value('shaper', { shaperDrive: 2, shaperType: 'fold', shaperLevel: 0.5 })).toMatchObject({ distort: 2, distorttype: 'fold', distortvol: 0.5 });
    expect(await value('wobble', { wobbleCutoff: 500, wobbleRate: 3 })).toMatchObject({ cutoff: 500, lpsync: 3, lpdepth: 2, lpshape: 'tri', ftype: 'ladder' });
    expect(await value('transient', { transAttack: 0.5, transSustain: -0.25 })).toMatchObject({ transient: 0.5, transsustain: -0.25 });
    expect(await value('djFilter', { djf: 0.3 })).toMatchObject({ djf: 0.3 });
    expect(await value('delay', { amount: 0.4, delaySync: '1/8.', feedback: 0.3 })).toMatchObject({ delaysync: 0.1875 });
    expect(await value('reverb', { amount: 0.4, size: 2, damp: 3000 })).toMatchObject({ roomlp: 3000 });
    expect(await value('reverb', { amount: 0.4, size: 2, swell: 1.5, dampEnd: 300 })).toMatchObject({ roomfade: 1.5, roomdim: 300 });
    const sampled = await value('reverb', { amount: 0.4, size: 2, damp: 3000, irSound: ' cr ', irReverse: true, irBegin: 0.2 });
    expect(sampled).toMatchObject({ ir: 'cr', irspeed: -1, irbegin: 0.2 });
    expect(sampled).not.toHaveProperty('roomlp');
    expect(await value('filter', { filterType: 'hpf', cutoff: 500, envDepth: 2, ftype: '24db' })).toMatchObject({ hpenv: 2, ftype: '24db' });
  });

  it('keeps the sides a patch sets when the mixer pans the Track', async () => {
    const project = clonePreset(PRESET_PROJECTS[0].id);
    const track = { ...project.tracks[0], ...chain(notes('c3'), fx('delay', { delayMode: 'repeats', delaySync: '1/8', repeats: 1, pingPong: 0.4 })) };
    const pans = async (pan: number) => {
      const only = { ...project, tracks: [{ ...track, mixer: { gain: 1, pan, muted: false, solo: false } }] };
      const haps = (await run(compileProject(only as typeof project).tracks[0].expression)).queryArc(0, 1);
      return [...new Set(haps.map((h) => Math.round(Number(h.value.pan) * 100) / 100))].sort();
    };
    expect(await pans(0.5)).toEqual([0.3, 0.5]);
    expect(await pans(0.7)).toEqual([0.5, 0.7]);
  });

  it('writes the master fader into the clean code and says what only the app does', () => {
    const project = clonePreset(PRESET_PROJECTS[0].id);
    expect(compileProject(project).cleanCode).not.toContain('postgain(');
    const { cleanCode, runtimeCode } = compileProject({ ...project, master: { ...DEFAULT_MASTER, gain: 0.5, clip: true } });
    expect(cleanCode).toContain('all(x => x.mul(postgain(0.5)))');
    expect(cleanCode).toContain('// The master soft clipper and limiter only run in Strudel Interface');
    expect(runtimeCode).not.toContain('postgain(0.5)');
  });

  it('plays each repeat of the delay as a note of its own: quieter, to the side, darker, higher', async () => {
    const delay = fx('delay', { amount: 0.5, feedback: 0.5, delayMode: 'repeats', delaySync: '1/8', repeats: 3, pingPong: 1, echoDark: 1, echoPitch: 12 });
    for (const mode of ['clean', 'runtime'] as const) {
      const { expression } = compileTrackGraph(chain(notes('c3'), delay), mode);
      const haps = (await run(expression)).queryArc(1, 2).filter((h) => Number(h.whole!.begin) >= 1).sort((a, b) => Number(a.whole!.begin) - Number(b.whole!.begin));
      expect(haps.map((h) => Number(h.whole!.begin) - 1)).toEqual([0, 0.125, 0.25, 0.375]);
      expect(haps.slice(1).map((h) => h.value.note)).toEqual([60, 72, 84]);
      expect(haps.slice(1).map((h) => h.value.velocity)).toEqual([0.5, 0.25, 0.125]);
      expect(haps.slice(1).map((h) => h.value.pan)).toEqual([0, 1, 0]);
      expect(haps[0].value).not.toHaveProperty('delay');
      expect(Number(haps[2].value.cutoff)).toBeLessThan(Number(haps[1].value.cutoff));
    }
  });

  it('shifts pitch by octaves with the factors superdough documents, and is off at 0', async () => {
    expect((await value('pitchShift', { shift: 12 })).stretch).toBe(1);
    expect((await value('pitchShift', { shift: -12 })).stretch).toBe(-2);
    expect(await value('pitchShift', { shift: 0 })).not.toHaveProperty('stretch');
  });

  it('flags a waveshaper after a drive, and turns a euclid past its step count', () => {
    const drive = { ...fx('drive', { distort: 1 }), id: 'd' };
    expect(compileTrackGraph(chain(notes('c3'), drive, fx('shaper', {})), 'clean').overwrites).toEqual({ x: ['distort'] });
    expect(compileTrackGraph(chain(notes('c3'), fx('euclid', { pulses: 3, steps: 8, rotation: 10 })), 'clean').expression).toContain('.euclidRot(3, 8, 2)');
  });
});

describe('clips over layered sources', () => {
  it('play their pattern once, not once per layer with modules of its own', () => {
    const node = (id: string, type: PatchNode['type'], y: number, params: PatchNode['params'] = {}): PatchNode => ({ id, type, label: id, position: { x: 0, y }, params });
    const track = {
      id: 't',
      name: 'T',
      nodes: [node('a', 'drumPattern', 0, { pattern: 'sd', bank: '' }), node('b', 'drumPattern', 100, { pattern: 'bd', bank: '' }), node('v', 'rawChain', 100, { chain: 'velocity(".5")' }), node('s', 'stack', 50), node('o', 'trackOut', 50)],
      edges: [['a', 's'], ['b', 'v'], ['v', 's'], ['s', 'o']].map(([source, target], i) => ({ id: `e${i}`, source, target })),
    };
    expect(compileTrackGraph(track, 'clean', undefined, { kind: 'drums', mini: 'hh*8' }).expression).toBe('s("hh*8")');
    expect(compileTrackGraph(track, 'clean').expression).toContain('stack(s("sd"), s("bd").velocity(".5"))');
  });

  const n = (id: string, type: PatchNode['type'], params: PatchNode['params'] = {}): PatchNode => ({ id, type, label: id, position: { x: 0, y: 0 }, params });
  const kit = {
    id: 't',
    name: 'T',
    nodes: [n('a', 'drumPattern', { pattern: 'bd*4', bank: 'RolandTR808' }), n('b', 'drumPattern', { pattern: '[~ hh]*4', bank: 'RolandTR909' }), n('v', 'rawChain', { chain: 'hpf(900)' }), n('s', 'stack'), n('o', 'trackOut')],
    edges: [['a', 's'], ['b', 'v'], ['v', 's'], ['s', 'o']].map(([source, target], i) => ({ id: `e${i}`, source, target })),
  };
  const play = (grid: ClipGrid) =>
    compileTrackGraph(kit, 'clean', undefined, { kind: 'drums', mini: compileGridToMini(grid), layers: compileGridLayers(grid), grid }).expression;

  it('keep the bank and modules of each source once they are a grid', () => {
    const { grid, lossless } = gridFromClip(kit, { mode: 'track', patternOverride: '', rawCode: '', lengthBars: 1 });
    expect(lossless).toBe(true);
    const code = play(grid);
    expect(code).toMatch(/s\("bd [^"]*"\)\.bank\('RolandTR808'\)/);
    expect(code).toMatch(/s\("~[^"]*hh[^"]*"\)\.bank\('RolandTR909'\)\.hpf\(900\)/);
  });

  it('play full sample names, dropped samples and synth lanes without the drum bank', () => {
    const lane = (sound: string, ownSound?: boolean) => ({ id: sound, sound, steps: [0], ownSound });
    const grid: ClipGrid = { kind: 'drums', bars: 1, stepsPerBar: 4, notes: [], drumLanes: [lane('bd'), lane('9000_cr'), lane('casio', true), lane('sawtooth')] };
    const code = play(grid);
    expect(code).toContain("s(\"bd ~ ~ ~\").bank('RolandTR808')");
    expect(code).toContain('s("9000_cr ~ ~ ~, casio ~ ~ ~, sawtooth ~ ~ ~")');
    expect(code.match(/bank/g)).toHaveLength(1);
  });

  const asIs = { mode: 'track' as const, patternOverride: '', rawCode: '' };
  const single = (type: PatchNode['type'], pattern: string) => ({
    ...kit,
    nodes: [n('a', type, { pattern }), n('o', 'trackOut')],
    edges: [{ id: 'e', source: 'a', target: 'o' }],
  });

  it('convert without asking only when later passes of the clip stay the same too', () => {
    const convert = (type: PatchNode['type'], pattern: string, lengthBars: number) => {
      const { grid, lossless } = gridFromClip(single(type, pattern), { ...asIs, lengthBars });
      return [grid.bars, lossless];
    };
    expect(convert('notePattern', '<c3 e3 g3>', 4)).toEqual([4, false]);
    expect(convert('drumPattern', 'hh*4?', 4)).toEqual([4, false]);
    expect(convert('notePattern', '<c3 e3>', 1)).toEqual([2, true]);
    expect(convert('drumPattern', 'bd*4', 4)).toEqual([1, true]);
  });

  it('leave out sources that are not plugged in, with their bank', () => {
    const track = { ...kit, edges: [{ id: 'e', source: 'b', target: 'o' }] };
    const { grid, source } = gridFromClip(track, { ...asIs, lengthBars: 1 });
    expect(source).toBe('[~ hh]*4');
    const layers = compileGridLayers(grid);
    const code = compileTrackGraph(track, 'clean', undefined, { kind: 'drums', mini: compileGridToMini(grid), layers, grid }).expression;
    expect(code).toContain("bank('RolandTR909')");
    expect(code).not.toContain('bd');
  });

  it('silence the lanes of a source that is bypassed or unplugged, and move those of a deleted one', () => {
    const { grid } = gridFromClip(kit, { ...asIs, lengthBars: 1 });
    const code = (track: typeof kit) =>
      compileTrackGraph(track, 'clean', undefined, { kind: 'drums', mini: compileGridToMini(grid), layers: compileGridLayers(grid), grid }).expression;
    const bypass = (...ids: string[]) => ({ ...kit, nodes: kit.nodes.map((x) => (ids.includes(x.id) ? { ...x, bypassed: true } : x)) });
    expect(code(bypass('b'))).toContain('bd');
    expect(code(bypass('b'))).not.toContain('hh');
    expect(code(bypass('a', 'b'))).toBe('silence');
    expect(code({ ...kit, edges: kit.edges.filter((e) => e.source !== 'b') })).not.toContain('hh');
    expect(code({ ...kit, nodes: kit.nodes.filter((x) => x.id !== 'b') })).toContain('hh');
  });

  it('keep numbered samples', () => {
    const { grid, lossless } = gridFromClip(single('drumPattern', 'bd:3 sd:1'), { ...asIs, lengthBars: 1 });
    expect(lossless).toBe(true);
    expect(grid.drumLanes.filter((l) => l.steps.length > 0).map((l) => [l.sound, l.steps])).toEqual([['bd:3', [0]], ['sd:1', [8]]]);
  });
});
