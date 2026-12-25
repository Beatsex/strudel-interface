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
    if (type === 'trackOut' || type === 'rawCode' || type === 'rawChain') continue;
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
    for (const path of leaves(base)) {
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
