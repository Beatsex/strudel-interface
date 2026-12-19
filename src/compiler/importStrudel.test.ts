import { beforeAll, describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { transpiler } from '@strudel/transpiler';
import { compileTrackGraph } from './compileGraph';
import { parseStrudelCode } from './importStrudel';
import type { PatchNode } from '../types/project';

describe('parseStrudelCode', () => {
  it('makes one track per $: block, with tempo, samples, chains over lines and muted blocks', () => {
    const r = parseStrudelCode(`
// my song
setcpm(120/4)
samples('github:tidalcycles/dirt-samples')

$: s("bd*4, ~ cp") // kick
  .bank("RolandTR909")

bass: note("c2 eb2").s("sawtooth")
  .lpf(800);
_$: s("hh*8")
hush()
`);
    expect(r.cpm).toBe(30);
    expect(r.samples).toEqual(['github:tidalcycles/dirt-samples']);
    expect(r.tracks).toEqual([
      { name: 'bd', code: 's("bd*4, ~ cp") \n  .bank("RolandTR909")', muted: false },
      { name: 'bass', code: 'note("c2 eb2").s("sawtooth")\n  .lpf(800)', muted: false },
      { name: 'hh', code: 's("hh*8")', muted: true },
    ]);
    expect(r.skipped).toEqual(['hush()']);
  });

  it('splits a classic stack() song into layers and copies the trailing chain', () => {
    const r = parseStrudelCode(`setcps(0.5)
stack(
  s("bd sd"),
  note("<c e g>").s("piano"), // keys
  s("hh*4")
).room(0.3)`);
    expect(r.cpm).toBe(30);
    expect(r.tracks.map((t) => t.name)).toEqual(['bd', 'piano', 'hh']);
    expect(r.tracks[1].code).toBe('(note("<c e g>").s("piano")).room(0.3)');
  });

  it('keeps declarations a track uses, including ones they depend on', () => {
    const r = parseStrudelCode(`const root = "c2"
let bassline = note(root).s("saw")
const unused = 1
$: bassline.lpf(400)
$: s("bd")`);
    expect(r.tracks[0].code).toBe(
      '(() => {\nconst root = "c2";\nlet bassline = note(root).s("saw");\nreturn bassline.lpf(400);\n})()',
    );
    expect(r.tracks[1].code).toBe('s("bd")');
  });

  it('decodes strudel.cc share links and does not split on // or ; inside strings', () => {
    const code = 's("bd ~ sd; //x")';
    const url = `https://strudel.cc/#${encodeURIComponent(btoa(code))}`;
    expect(parseStrudelCode(url).tracks).toEqual([{ name: 'bd', code, muted: false }]);
  });

  it('numbers duplicate names', () => {
    const r = parseStrudelCode('$: s("bd")\n$: s("bd sd")\n$: n("0 1")');
    expect(r.tracks.map((t) => t.name)).toEqual(['bd', 'bd 2', 'melody']);
  });
});

describe('imported tracks evaluate in Strudel', () => {
  const { evalScope, evaluate } = core as unknown as {
    evalScope: (...m: unknown[]) => Promise<void>;
    evaluate: (code: string, transpiler?: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => { value: Record<string, unknown> }[] } }>;
  };
  beforeAll(async () => {
    await evalScope(core, mini, tonal);
  });

  it('runs a stack layer and a track that needs declarations through the patch compiler', async () => {
    const { tracks } = parseStrudelCode(`const root = "c2"
let bass = note(root).s("sawtooth")
$: stack(s("bd*2"), bass).gain(0.5)`);
    const results = [];
    for (const t of tracks) {
      const graph = {
        id: 't',
        name: t.name,
        nodes: [
          { id: 'src', type: 'rawCode', label: 'Imported', position: { x: 0, y: 0 }, params: { code: t.code } },
          { id: 'out', type: 'trackOut', label: 'Out', position: { x: 0, y: 0 }, params: {} },
        ] as PatchNode[],
        edges: [{ id: 'e', source: 'src', target: 'out' }],
      };
      const { pattern } = await evaluate(compileTrackGraph(graph, 'clean').expression, transpiler);
      results.push(pattern.queryArc(0, 1).map((h) => h.value));
    }
    expect(results[0]).toEqual([{ s: 'bd', gain: 0.5 }, { s: 'bd', gain: 0.5 }]);
    expect(results[1]).toEqual([{ note: 'c2', s: 'sawtooth', gain: 0.5 }]);
  });
});
