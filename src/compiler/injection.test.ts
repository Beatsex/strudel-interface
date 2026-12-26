import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { MODULE_PARAMS } from '../types/moduleParams';
import { isValidProjectDocument, NODE_TEMPLATES, type PatchNodeType, type ProjectDocument } from '../types/project';
import { clonePreset, PRESET_PROJECTS } from '../store/presets';
import { compileLiveRuntime, compileProject } from './compileProject';
import { addMidiToProject, parseMidi } from './importMidi';

/** A project can come from anyone, so only its code fields may turn into code. */
const PAYLOADS = [
  'x\u2028INJECTED//',
  'x\u2029INJECTED//',
  'x\nINJECTED//',
  "'),INJECTED,('",
  '"),INJECTED,("',
  '\\\'),INJECTED//',
  '*/INJECTED/*',
  'lpf(INJECTED).lpf',
  "12db'),INJECTED,('",
];
const CODE_FIELDS = new Set(['code', 'chain', 'rawCode', 'hydraCode']);

/** Whether `INJECTED` stands in the code itself, not inside a string or a comment. */
function injected(code: string): boolean {
  if (!code.includes('INJECTED')) return false;
  const walk = (n: ts.Node): boolean => (ts.isIdentifier(n) && n.text === 'INJECTED') || Boolean(ts.forEachChild(n, (c) => walk(c) || undefined));
  return walk(ts.createSourceFile('song.js', code, ts.ScriptTarget.ESNext, false, ts.ScriptKind.JS));
}

/** One Module of every type in front of Track Out, with every parameter present, and Clips of every kind but code. */
function everything(): ProjectDocument {
  const doc = clonePreset(PRESET_PROJECTS[0].id);
  const track = doc.tracks[0];
  const out = track.nodes.find((n) => n.type === 'trackOut')!;
  let last = track.edges.find((e) => e.target === out.id)!.source;
  track.edges = track.edges.filter((e) => e.target !== out.id);
  for (const type of Object.keys(NODE_TEMPLATES) as PatchNodeType[]) {
    if (type === 'trackOut' || type === 'rawCode' || type === 'rawChain' || type === 'lfo' || type === 'modEnv') continue;
    const params: Record<string, unknown> = {};
    for (const [name, spec] of Object.entries(MODULE_PARAMS[type])) {
      params[name] = spec.kind === 'number' ? (spec.min + spec.max) / 2 || 1 : spec.kind === 'choice' ? spec.options.at(-1) : spec.kind === 'switch' ? true : 'c3';
    }
    Object.assign(params, NODE_TEMPLATES[type].defaultParams, { mods: { cutoff: { shape: 'sine', rate: 2, min: 1, max: 2, seg: 4 } } });
    track.nodes.push({ id: type, type, label: type, position: { x: 0, y: 0 }, params });
    track.edges.push({ id: `to_${type}`, source: last, target: type });
    last = type;
  }
  track.edges.push({ id: 'to_out', source: last, target: out.id });
  track.output = { target: 'midi', midiPort: 'port', midiChannel: 2 };
  const clip = { startBar: 0, lengthBars: 1, patternOverride: 'c3', rawCode: '', offsetBars: 1 };
  track.clips = [
    { ...clip, id: 'a', name: 'a', mode: 'track' },
    { ...clip, id: 'b', name: 'b', mode: 'pattern', startBar: 1 },
    {
      ...clip, id: 'c', name: 'c', mode: 'grid', startBar: 2,
      grid: { kind: 'drums', bars: 1, stepsPerBar: 16, notes: [], drumLanes: [{ id: 'l', sound: 'bd|sd', steps: [0, 4], chance: { 0: 0.5 }, pitch: { 0: 'c3' }, length: { 4: 2 } }] },
    },
    { ...clip, id: 'd', name: 'd', mode: 'grid', startBar: 3, grid: { kind: 'melodic', bars: 1, stepsPerBar: 16, drumLanes: [], notes: [{ id: 'n', pitch: 'c3', step: 0, length: 2, velocity: 0.5 }] } },
  ];
  doc.customSamples = [{ id: 's', kind: 'url', url: 'https://example.org/strudel.json' }, { id: 'f', kind: 'file', name: 'kick', fileName: 'kick.wav' }];
  doc.tracks = [track];
  doc.loopEnabled = false;
  doc.totalBars = 4;
  return doc;
}

/** Every place in the document holding a plain value, as a path. */
function leaves(value: unknown, path: string[] = []): string[][] {
  if (value === null || typeof value !== 'object') return [path];
  return Object.entries(value).flatMap(([key, v]) => (CODE_FIELDS.has(key) ? [] : leaves(v, [...path, key])));
}

const compiledCode = (doc: ProjectDocument) => {
  const live = Object.fromEntries(doc.tracks.map((t) => [t.id, { clipId: t.clips[0]?.id ?? null, from: 1 }]));
  const c = compileProject(doc);
  return [c.cleanCode, c.runtimeCode, compileLiveRuntime(doc, live).code];
};

describe('a received project cannot turn a value into code', () => {
  it('finds code outside strings and comments only', () => {
    expect(injected("s('INJECTED') // INJECTED")).toBe(false);
    expect(injected('a // x\u2028INJECTED')).toBe(true);
  });

  it('keeps every value inside its string, number or comment', () => {
    const base = everything();
    expect(compiledCode(base).some(injected)).toBe(false);
    const holes = new Set<string>();
    // Module parameters have their own test below, which reaches every mode
    for (const path of leaves(base).filter((p) => !p.includes('params'))) {
      for (const payload of PAYLOADS) {
        const doc = structuredClone(base);
        let at = doc as unknown as Record<string, unknown>;
        for (const key of path.slice(0, -1)) at = at[key] as Record<string, unknown>;
        at[path.at(-1)!] = payload;
        if (!isValidProjectDocument(doc)) continue; // never gets opened
        let code: string[];
        try {
          code = compiledCode(doc);
        } catch {
          continue; // a project the compiler cannot read runs nothing
        }
        if (code.some(injected)) holes.add(path.join('.').replace(/\.\d+/g, ''));
      }
    }
    expect([...holes]).toEqual([]);
  }, 60_000); // thousands of compiles

  // Many values reach the code only in one mode of their module, or through a wired LFO or envelope
  const types = (Object.keys(NODE_TEMPLATES) as PatchNodeType[]).filter((t) => !['trackOut', 'rawCode', 'rawChain', 'lfo', 'modEnv'].includes(t));
  const specs = (type: PatchNodeType) => Object.entries(MODULE_PARAMS[type]);
  const filled = (type: PatchNodeType): Record<string, unknown> => ({
    ...Object.fromEntries(specs(type).map(([n, s]) => [n, s.kind === 'number' ? (s.min + s.max) / 2 || 1 : s.kind === 'choice' ? s.options[0] : s.kind === 'switch' ? true : 'c3'])),
    ...NODE_TEMPLATES[type].defaultParams,
  });
  const modes = (type: PatchNodeType) => [{}, ...specs(type).flatMap(([n, s]) => (s.kind === 'choice' ? s.options.map((o) => ({ [n]: o })) : []))];
  const node = (id: string, type: PatchNodeType, params: object) => ({ id, type, label: id, position: { x: 0, y: 0 }, params });

  // One test per Module type, so that no single one blocks the test runner for long
  it.each(types)('keeps every %s parameter harmless in every mode, also with a modulator wired to it', async (type) => {
    await new Promise((resolve) => setTimeout(resolve)); // lets the runner answer in between
    const holes = new Set<string>();
    const check = (params: object, mod?: { type: 'lfo' | 'modEnv'; params: object; param: string }) => {
      const doc = clonePreset(PRESET_PROJECTS[0].id);
      const track = doc.tracks[0];
      const out = track.nodes.find((n) => n.type === 'trackOut')!;
      const nodes = [node('src', 'synthVoice', { pattern: 'c3' }), node('m', type, params), out];
      const edges = [{ id: 'a', source: 'src', target: 'm' }, { id: 'b', source: 'm', target: out.id }];
      if (mod) {
        nodes.push(node('mod', mod.type, mod.params));
        edges.push({ id: 'c', source: 'mod', target: 'm', ...{ param: mod.param } });
      }
      doc.tracks = [{ ...track, nodes, edges, clips: [{ id: 'k', name: 'k', mode: 'track', startBar: 0, lengthBars: 1, patternOverride: '', rawCode: '' }] }];
      if (!isValidProjectDocument(doc)) return;
      try {
        if (compiledCode(doc).some(injected)) holes.add(`${type} ${Object.entries({ ...params, ...mod?.params }).filter(([k, v]) => k === 'mods' || PAYLOADS.includes(v as string)).map(([k]) => k)}`);
      } catch {
        // a project the compiler cannot read runs nothing
      }
    };

    for (const mode of modes(type)) {
      const params = { ...filled(type), ...mode };
      for (const [name] of specs(type)) for (const payload of PAYLOADS) check({ ...params, [name]: payload });
      // What a wired modulator leaves behind must not be accepted from a file
      for (const [name] of specs(type)) for (const payload of PAYLOADS) {
        for (const key of ['live', 'signal']) check({ ...params, mods: { [name]: { shape: 'sine', rate: 1, min: 0, max: 1, [key]: payload } } });
      }
    }
    for (const source of ['lfo', 'modEnv'] as const) {
      for (const target of specs(type).filter(([, s]) => s.kind === 'number').map(([n]) => n)) {
        for (const mode of modes(source)) {
          const modParams = { ...filled(source), ...mode };
          for (const [name] of specs(source)) for (const payload of PAYLOADS) check(filled(type), { type: source, params: { ...modParams, [name]: payload }, param: target });
        }
      }
    }
    expect([...holes]).toEqual([]);
  }, 60_000);

  it('keeps a MIDI track name inside its comment', () => {
    const name = new TextEncoder().encode('x\u2028INJECTED//');
    const events = [0, 0xff, 3, name.length, ...name, 0, 0x90, 60, 100, 0x60, 0x80, 60, 0, 0, 0xff, 0x2f, 0];
    const midi = Uint8Array.from([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96, 77, 84, 114, 107, 0, 0, 0, events.length, ...events]);
    let id = 0;
    const doc = addMidiToProject({ ...clonePreset(PRESET_PROJECTS[0].id), tracks: [] }, parseMidi(midi), (p) => `${p}${id++}`);
    expect(doc.tracks[0].name).toContain('INJECTED');
    expect(compiledCode(doc).some(injected)).toBe(false);
  });
});
