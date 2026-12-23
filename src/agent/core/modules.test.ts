import { describe, expect, it } from 'vitest';
import { isValidProjectDocument, type ProjectDocument } from '../../types/project';
import { MODULE_TYPES, moduleAdd, moduleConnect, moduleDisconnect, moduleLfo, moduleList, moduleRemove, moduleSet, moduleTypes } from './modules';
import { projectNew, trackAdd } from './operations';
import type { Applied } from './result';

const must = (a: Applied): ProjectDocument => {
  if (!a.result.ok) throw new Error(a.result.summary);
  return a.project;
};
const base = () => must(trackAdd(must(trackAdd(projectNew().project, { name: 'Beat', kind: 'drums' })), { name: 'Bass' }));
/** Bass with only its source wired to Track Out, so the tests do not depend on the starter patch. */
const bare = () => {
  const p = base();
  const bass = p.tracks[1];
  const src = bass.nodes.find((n) => n.type === 'notePattern')!;
  const out = bass.nodes.find((n) => n.type === 'trackOut')!;
  const track = { ...bass, nodes: [{ ...src, label: 'Notes' }, out], edges: [{ id: 'e1', source: src.id, target: out.id }] };
  return { ...p, tracks: [p.tracks[0], track] };
};
const cables = (p: ProjectDocument) =>
  p.tracks[1].edges.map((e) => [e.source, e.target].map((id) => p.tracks[1].nodes.find((n) => n.id === id)?.label).join('>')).sort();
const refused = (p: ProjectDocument, a: Applied, text: string) => {
  expect(a.result.ok).toBe(false);
  expect(a.result.summary).toContain(text);
  expect(a.project).toBe(p);
};

describe('agent operations: modules', () => {
  it('adds effects in front of Track Out or behind a module, without stacking them on the canvas', () => {
    const before = bare();
    const a = moduleAdd(before, { track: 'Bass', type: 'reverb' });
    const { project, result } = moduleAdd(a.project, { track: 'Bass', type: 'filter', after: 'Notes', set: { cutoff: '800', resonance: 5 } });
    expect(cables(project)).toEqual(['Filter>Reverb', 'Notes>Filter', 'Reverb>Track Out']);
    expect(result.summary).toBe('Added to Bass: Filter (filter) filterType=lpf, cutoff=800, resonance=5, envDepth=0 -> Reverb');
    expect(result.code).toContain('.lpf(800).lpq(5)');
    expect(new Set(project.tracks[1].nodes.map((n) => n.position.x)).size).toBe(4);
    expect(cables(before)).toEqual(['Notes>Track Out']);
    expect(isValidProjectDocument(JSON.parse(JSON.stringify(project)))).toBe(true);
  });

  it('every module type can be added to a patch and parses', () => {
    for (const type of MODULE_TYPES) {
      const { result } = moduleAdd(bare(), { track: 'Bass', type });
      expect(result.ok, type).toBe(true);
      expect(result.warnings.filter((w) => w.includes('does not parse')), type).toEqual([]);
    }
  });

  it('a second source plays alongside; then an effect needs after, and a stack gathers both', () => {
    const two = must(moduleAdd(bare(), { track: 'Bass', type: 'rawCode', label: 'Hat', set: { code: 's("hh*8")' } }));
    expect(cables(two)).toEqual(['Hat>Track Out', 'Notes>Track Out']);
    const vague = moduleAdd(two, { track: 'Bass', type: 'delay' });
    refused(two, vague, 'give after');
    expect(vague.result.error?.candidates).toHaveLength(2);
    const stacked = must(moduleAdd(two, { track: 'Bass', type: 'stack' }));
    expect(cables(stacked)).toEqual(['Hat>Stack Layer', 'Notes>Stack Layer', 'Stack Layer>Track Out']);
    expect(cables(must(moduleRemove(stacked, { track: 'Bass', module: 'stack' })))).toEqual(cables(two));
    const mixed = must(moduleAdd(stacked, { track: 'Bass', type: 'delay' }));
    refused(mixed, moduleRemove(mixed, { track: 'Bass', module: 'stack' }), 'takes one');
  });

  it('a second module of a type gets its own label; the type alone is then ambiguous', () => {
    const one = must(moduleAdd(bare(), { track: 'Bass', type: 'filter' }));
    const { project, result } = moduleAdd(one, { track: 'Bass', type: 'filter', set: { filterType: 'hpf' } });
    expect(result.summary).toContain('Filter 2');
    refused(project, moduleSet(project, { track: 'Bass', module: 'nope', bypass: true }), 'No module');
    const renamed = must(moduleSet(project, { track: 'Bass', module: 'Filter', label: 'Low' }));
    refused(renamed, moduleSet(renamed, { track: 'Bass', module: 'filter', bypass: true }), 'ambiguous');
    refused(renamed, moduleSet(renamed, { track: 'Bass', module: 'Low', label: 'filter 2' }), 'already has');
  });

  it('checks names, ranges and types, and says what fits', () => {
    const p = must(moduleAdd(bare(), { track: 'Bass', type: 'filter' }));
    const set = (values: Record<string, unknown>) => moduleSet(p, { track: 'Bass', module: 'Filter', set: values });
    refused(p, set({ cutof: 1 }), 'cutoff 60 to 8000');
    refused(p, set({ constructor: 1 }), 'no parameter');
    refused(p, set({ cutoff: 20 }), 'from 60 to 8000');
    refused(p, set({ cutoff: '' }), 'from 60 to 8000');
    refused(p, set({ filterType: 'lowpass' }), 'one of lpf, hpf, bpf');
    refused(p, moduleSet(p, { track: 'Bass', module: 'Filter' }), 'Nothing to change');
    refused(p, moduleAdd(p, { track: 'Bass', type: 'euclid', set: { pulses: 9, steps: 8 } }), 'at least pulses');
    refused(p, moduleAdd(p, { track: 'Bass', type: 'euclid', set: { pulses: 2.5 } }), 'whole number');
  });

  it('bypass takes a module out of the code and back in', () => {
    const p = must(moduleAdd(bare(), { track: 'Bass', type: 'filter' }));
    const off = moduleSet(p, { track: 'Bass', module: 'Filter', bypass: true });
    expect(off.result.summary).toContain('bypassed');
    expect(off.result.code).not.toContain('.lpf(');
    expect(moduleSet(off.project, { track: 'Bass', module: 'Filter', bypass: false }).result.code).toContain('.lpf(');
  });

  it('an LFO moves a parameter, can be adjusted and taken off; a fixed value under it is flagged', () => {
    const p = must(moduleAdd(bare(), { track: 'Bass', type: 'filter' }));
    const ref = { track: 'Bass', module: 'Filter', param: 'cutoff' };
    const on = moduleLfo(p, { ...ref, min: 300, max: 2000, rate: 8 });
    expect(on.result.code).toContain('.lpf(sine.slow(8).range(300, 2000))');
    expect(moduleLfo(on.project, { ...ref, shape: 'saw', steps: 8 }).result.code).toContain('saw.slow(8).range(300, 2000).segment(8)');
    expect(moduleSet(on.project, { track: 'Bass', module: 'Filter', set: { cutoff: 500 } }).result.warnings[0]).toContain('follows an LFO');
    const off = must(moduleLfo(on.project, { ...ref, off: true }));
    expect(off.tracks[1].nodes).toEqual(p.tracks[1].nodes);
    refused(p, moduleLfo(p, ref), 'Give min and max');
    refused(p, moduleLfo(p, { ...ref, min: 10, max: 2000 }), 'within 60 to 8000');
    refused(p, moduleLfo(p, { ...ref, param: 'ftype' }), 'it can move cutoff, resonance, envDepth');
  });

  it('a duck names the track it pushes down, and warns when that is its own', () => {
    const p = bare();
    const { project, result } = moduleAdd(p, { track: 'Beat', type: 'duck', set: { duckTarget: 'Bass' } });
    expect(result.code).toContain(`.duckorbit(${p.tracks[1].orbit})`);
    expect(result.warnings).toEqual([]);
    const own = moduleSet(project, { track: 'Beat', module: 'duck', set: { duckTarget: 'Beat' } });
    expect(own.result.warnings.join()).toContain('ducks its own orbit');
    refused(p, moduleAdd(p, { track: 'Beat', type: 'duck', set: { duckTarget: 'Pad' } }), 'No track "Pad"');
  });

  it('connects and disconnects, refusing loops, sources as targets and double cables', () => {
    let p = must(moduleAdd(bare(), { track: 'Bass', type: 'filter' }));
    p = must(moduleAdd(p, { track: 'Bass', type: 'delay' }));
    const link = (from: string, to: string) => ({ track: 'Bass', from, to });
    refused(p, moduleConnect(p, link('Delay', 'Filter')), 'loop');
    refused(p, moduleConnect(p, link('Delay', 'Delay')), 'loop');
    refused(p, moduleConnect(p, link('Filter', 'Notes')), 'takes no input');
    refused(p, moduleConnect(p, link('Track Out', 'Filter')), 'no output');
    refused(p, moduleConnect(p, link('Filter', 'Delay')), 'already connected');
    const dry = moduleConnect(p, link('Notes', 'Delay'));
    expect(dry.result.summary).toBe('Bass: connected Notes -> Delay, instead of Filter');
    expect(moduleList(dry.project, { track: 'Bass' }).summary).toContain('-> not connected');
    const cut = moduleDisconnect(p, link('Delay', 'Track Out'));
    expect(cut.result.warnings.join()).toContain('nothing wired into Track Out');
    refused(p, moduleDisconnect(p, link('Notes', 'Track Out')), 'not connected');
  });

  it('removing a module closes the gap; Track Out stays', () => {
    const p = must(moduleAdd(bare(), { track: 'Bass', type: 'filter' }));
    expect(cables(must(moduleRemove(p, { track: 'Bass', module: 'Filter' })))).toEqual(['Notes>Track Out']);
    refused(p, moduleRemove(p, { track: 'Bass', module: 'trackOut' }), 'cannot be removed');
  });

  it('lists types with their ranges', () => {
    expect(moduleTypes('reverb').summary).toContain('size 0.2 to 8 ~');
    expect(moduleTypes().summary.split('\n')).toHaveLength(MODULE_TYPES.length + 1);
  });
});
