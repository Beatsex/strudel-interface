import { describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import { compileLiveRuntime, compileProject } from './compileProject';
import { carryPoints, cleanPoints, editPoints, liftPoints, moduleKnobs, moduleTarget, valueAt } from './automation';
import { editBars } from './barEdit';
import { trackCode } from '../agent/core/operations';
import { clonePreset } from '../store/presets';
import { MODULE_PARAMS } from '../types/moduleParams';
import { NODE_TEMPLATES, type AutomationPoint, type PatchNode, type PatchNodeType, type ProjectDocument, type Track } from '../types/project';

function project(automation: Track['automation'], patch: Partial<ProjectDocument> = {}, code = 's("bd*4")'): ProjectDocument {
  const base = clonePreset('midnight-electro');
  const clips = [{ id: 'a', name: 'a', startBar: 0, lengthBars: 8, mode: 'code' as const, patternOverride: '', rawCode: code }];
  return { ...base, loopEnabled: false, totalBars: 8, tracks: [{ ...base.tracks[0], clips, automation }], ...patch };
}

interface Hap {
  whole: { begin: { valueOf(): number } };
  value: Record<string, number> & { env?: Record<string, unknown> };
  hasOnset(): boolean;
}

/** The notes the whole exported program plays in the bars from `from` to `to`. */
async function play(p: ProjectDocument, from: number, to: number): Promise<Hap[]> {
  await core.evalScope(core, mini);
  const { evaluate } = core as unknown as { evaluate: (code: string, t: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => Hap[] } }> };
  const code = compileProject(p).cleanCode.replace(/^setcpm.*$/m, '').replace(/^[$\w]+: /gm, '');
  const { pattern } = await evaluate(code, transpiler);
  return pattern
    .queryArc(from, to)
    .filter((h) => h.hasOnset())
    .sort((a, b) => a.whole.begin.valueOf() - b.whole.begin.valueOf());
}

const read = (haps: Hap[], key: string) => haps.map((h) => Math.round(h.value[key] * 1000) / 1000);

const fade: AutomationPoint[] = [[0, 0], [2, 1]];

describe('automation', () => {
  it('leaves the code of a Project without automation as it was', () => {
    expect(compileProject(project({})).cleanCode).toBe(compileProject(project(undefined)).cleanCode);
    expect(compileProject(project(undefined)).cleanCode).not.toContain('auto');
  });

  it('moves the volume along the line, and zero stays silent', async () => {
    expect(read(await play(project({ volume: [[0, 0], [1, 0], [2, 1]] }), 0, 2), 'postgain')).toEqual([0, 0, 0, 0, 0.001, 0.25, 0.5, 0.75]);
  });

  it('ramps a note that is held on', async () => {
    const [note] = await play(project({ volume: fade }, {}, 'note("c3").slow(2)'), 0, 1);
    expect(Object.keys(note.value.env ?? {}).some((k) => k.startsWith('auto'))).toBe(true);
  });

  it('counts bars from the start of the song when only a loop plays, and again on every pass', async () => {
    const looped = project({ pan: [[2, 0], [4, 1]] }, { loopEnabled: true, loopStart: 3, loopEnd: 4 });
    expect(read(await play(looped, 0, 1), 'pan')).toEqual([0.5, 0.625, 0.75, 0.875]);
    expect(read(await play(looped, 5, 6), 'pan')).toEqual([0.5, 0.625, 0.75, 0.875]);
  });

  it('sweeps a filter from its lowest to its highest frequency', async () => {
    const [low, , , , high] = read(await play(project({ lpf: [[0, 0], [1, 1]] }), 0, 2), 'cutoff');
    expect([low, high]).toEqual([100, 20000]);
  });

  it('is not part of Live mode', () => {
    const p = project({ volume: fade });
    expect(compileLiveRuntime(p, { [p.tracks[0].id]: { playing: 'a', queued: null } } as never).code).not.toContain('auto');
  });

  it('only lets numbers into the code', () => {
    expect(cleanPoints([[0, 2], [-1, 0.5], ['0); alert(1', 1], [1, NaN], null, 'x'])).toEqual([[0, 1], [0, 0.5]]);
    expect(cleanPoints('nope')).toEqual([]);
    const evil = { volume: [['0]); alert(1); ([', 1]] as unknown as AutomationPoint[], 'x(': [[0, 1]] } as Track['automation'];
    expect(compileProject(project(evil)).cleanCode).not.toContain('alert');
  });

  it('keeps sounding the same around inserted, deleted and duplicated bars', () => {
    const line: AutomationPoint[] = [[0, 0], [8, 1]];
    const at = (points: AutomationPoint[], bars: number[]) => bars.map((b) => valueAt(points, b));
    expect(at(editPoints(line, 'insert', 2, 4), [1, 2, 3.9, 4, 6])).toEqual([0.125, 0.25, 0.25, 0.25, 0.5]);
    expect(at(editPoints(line, 'delete', 2, 4), [1, 2, 4])).toEqual([0.125, 0.5, 0.75]);
    expect(at(editPoints(line, 'duplicate', 2, 4), [1, 3, 4, 5, 6, 8])).toEqual([0.125, 0.375, 0.25, 0.375, 0.5, 0.75]);
  });

  it('moves with the bars of the song', () => {
    const edited = editBars(project({ volume: [[4, 0], [6, 1]] }), 'insert', { from: 0, to: 2 }, (p) => `${p}-new`)!;
    expect(edited.tracks[0].automation?.volume).toEqual([[0, 0], [6, 0], [8, 1]]);
  });
});

describe('one Track\'s code', () => {
  it('brings its helpers along and runs', async () => {
    await core.evalScope(core, mini);
    const { evaluate } = core as unknown as { evaluate: (code: string, t: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => Hap[] } }> };
    for (const automation of [{ pan: fade }, { volume: fade }] as Track['automation'][]) {
      const p = project(automation);
      const { pattern } = await evaluate(trackCode(p, p.tracks[0].id).code, transpiler);
      expect(pattern.queryArc(0, 1)).toHaveLength(4);
    }
  });
});

/** A module with everything on, as knobs that only shape another (FM ratio) need that other one. */
const active = (type: PatchNodeType, waveform = 'supersaw') => ({
  ...Object.fromEntries(Object.entries(MODULE_PARAMS[type]).flatMap(([name, spec]) => (spec.kind === 'number' ? [[name, spec.min + (spec.max - spec.min) * 0.6]] : []))),
  waveform,
});

describe('automation of module knobs', () => {
  it('writes every knob a lane offers into the code where its module is', () => {
    const missing: string[] = [];
    // The pulse knobs are only there for a pulse wave, the spread only for a supersaw
    const all = (Object.keys(NODE_TEMPLATES) as PatchNodeType[]).map((type) => [type, 'supersaw'] as const);
    for (const [type, wave] of [...all, ['synthVoice', 'pulse'] as const]) {
      const node = { id: 'm', type, label: type, position: { x: 0, y: 0 }, params: active(type, wave) as PatchNode['params'] };
      for (const { param } of moduleKnobs(node)) {
        const project = clonePreset('midnight-electro');
        const track = project.tracks[1];
        const out = track.nodes.find((n) => n.type === 'trackOut')!;
        const source = track.nodes.find((n) => n.type === 'notePattern')!;
        track.nodes = [source, out, node];
        track.edges = [{ id: 'a', source: source.id, target: 'm' }, { id: 'b', source: 'm', target: out.id }];
        track.automation = { [moduleTarget('m', param)]: [[0, 0.3], [4, 0.7]] };
        project.tracks = [track];
        if (!compileProject(project).cleanCode.includes('autoLine([')) missing.push(`${type}.${param}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('takes the points over a clip along, and leaves the rest of both lines alone', () => {
    const sweep: AutomationPoint[] = [[4, 0], [8, 1]];
    expect(carryPoints(sweep, sweep, 4, 4, 12, 1)).toEqual([[4, 0], [8, 1], [12, 1], [12, 0], [16, 1]]);
    expect(carryPoints(sweep, [], 16, 4, 0, 1)).toBeNull();
    expect(liftPoints([[2, 1], [4, 0], [8, 1], [9, 1]], 4, 4)).toEqual([[2, 1], [9, 1]]);
  });
});
