import { describe, expect, it } from 'vitest';
import { m } from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import { compileTrackGraph } from './compileGraph';
import { compileGridToMini } from './compileGrid';
import { buildStrudelUrl, compileProject } from './compileProject';
import { extractClipSourcePattern, isLosslessGrid, seedGridFromPattern } from './seedGrid';
import { clonePreset, PRESET_PROJECTS } from '../store/presets';
import { useProjectStore } from '../store/useProjectStore';
import {
  createDefaultGrid,
  isValidProjectDocument,
  sanitizeSampleName,
  type Track,
} from '../types/project';

describe('compileTrackGraph', () => {
  it('compiles a linear Source -> FX -> Track Out chain in clean and runtime modes', () => {
    const track: Pick<Track, 'id' | 'name' | 'nodes' | 'edges'> = {
      id: 't1',
      name: 'Bass',
      nodes: [
        {
          id: 'n1',
          type: 'notePattern',
          label: 'Notes',
          position: { x: 0, y: 0 },
          params: { pattern: 'c2 eb2 g2', synth: 'sawtooth' },
        },
        {
          id: 'n2',
          type: 'filter',
          label: 'Filter',
          position: { x: 200, y: 0 },
          params: { filterType: 'lpf', cutoff: 900, resonance: 4, envDepth: 2 },
        },
        {
          id: 'out',
          type: 'trackOut',
          label: 'Track Out',
          position: { x: 400, y: 0 },
          params: {},
        },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n2', target: 'out' },
      ],
    };

    const clean = compileTrackGraph(track, 'clean');
    expect(clean.hasCycle).toBe(false);
    expect(clean.expression).toBe(`note("c2 eb2 g2").s('sawtooth').lpf(900).lpq(4).lpenv(2)`);

    const runtime = compileTrackGraph(track, 'runtime');
    expect(runtime.expression).toContain("uiParam('n:n2:cutoff', 900)");
    expect(runtime.expression).toContain("uiParam('n:n2:resonance', 4)");
  });

  it('applies clip patternOverride to the primary pattern source without losing FX', () => {
    const preset = clonePreset('midnight-electro');
    const bass = preset.tracks.find((t) => t.id === 'trk_bass')!;
    const res = compileTrackGraph(bass, 'clean', 'f2 ab2 c3');
    expect(res.expression).toContain('note("f2 ab2 c3")');
    expect(res.expression).toContain('.lpf(620)');
  });

  it('supports bypassing intermediate FX nodes', () => {
    const preset = clonePreset('midnight-electro');
    const bass = preset.tracks.find((t) => t.id === 'trk_bass')!;
    bass.nodes.find((n) => n.id === 'n_b_flt')!.bypassed = true;
    const res = compileTrackGraph(bass, 'clean');
    expect(res.expression).not.toContain('.lpf(');
    expect(res.expression).toContain('.attack(');
  });

  it('detects cycles safely and emits silence + warning', () => {
    const cyclic: Pick<Track, 'id' | 'name' | 'nodes' | 'edges'> = {
      id: 't_cyc',
      name: 'Cyclic',
      nodes: [
        { id: 'a', type: 'filter', label: 'A', position: { x: 0, y: 0 }, params: { filterType: 'lpf', cutoff: 800 } },
        { id: 'b', type: 'delay', label: 'B', position: { x: 100, y: 0 }, params: { amount: 0.5 } },
        { id: 'out', type: 'trackOut', label: 'Out', position: { x: 200, y: 0 }, params: {} },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'b' },
        { id: 'e2', source: 'b', target: 'a' },
        { id: 'e3', source: 'b', target: 'out' },
      ],
    };

    const res = compileTrackGraph(cyclic, 'clean');
    expect(res.hasCycle).toBe(true);
    expect(res.expression).toBe('silence');
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('warns when a second module overwrites an effect, because superdough applies each effect once in a fixed order', () => {
    const track: Pick<Track, 'id' | 'name' | 'nodes' | 'edges'> = {
      id: 't_dup',
      name: 'Acid',
      nodes: [
        { id: 'src', type: 'notePattern', label: 'Notes', position: { x: 0, y: 0 }, params: { pattern: 'c2', synth: 'sawtooth' } },
        { id: 'f1', type: 'filter', label: 'Filter 1', position: { x: 100, y: 0 }, params: { filterType: 'lpf', cutoff: 100 } },
        { id: 'd', type: 'drive', label: 'Drive', position: { x: 200, y: 0 }, params: { distort: 2 } },
        { id: 'f2', type: 'filter', label: 'Filter 2', position: { x: 300, y: 0 }, params: { filterType: 'lpf', cutoff: 800 } },
        { id: 'out', type: 'trackOut', label: 'Out', position: { x: 400, y: 0 }, params: {} },
      ],
      edges: [
        { id: 'e1', source: 'src', target: 'f1' },
        { id: 'e2', source: 'f1', target: 'd' },
        { id: 'e3', source: 'd', target: 'f2' },
        { id: 'e4', source: 'f2', target: 'out' },
      ],
    };

    const res = compileTrackGraph(track, 'clean');
    expect(res.expression).toContain('.lpf(100)');
    expect(res.expression).toContain('.lpf(800)');
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('"Filter 2"');
    expect(res.warnings[0]).toContain('.lpf()');
    expect(res.warnings[0]).not.toContain('.distort()');
    expect(res.overwrites).toEqual({ f2: ['lpf', 'lpq'] });
  });

  it('does not warn for the same effect on parallel branches, or for a high-pass after a low-pass', () => {
    const track: Pick<Track, 'id' | 'name' | 'nodes' | 'edges'> = {
      id: 't_par',
      name: 'Layers',
      nodes: [
        { id: 'a', type: 'drumPattern', label: 'Kick', position: { x: 0, y: 0 }, params: { pattern: 'bd*4' } },
        { id: 'b', type: 'drumPattern', label: 'Hats', position: { x: 0, y: 100 }, params: { pattern: 'hh*8' } },
        { id: 'ra', type: 'reverb', label: 'Room A', position: { x: 100, y: 0 }, params: { amount: 0.2 } },
        { id: 'rb', type: 'reverb', label: 'Room B', position: { x: 100, y: 100 }, params: { amount: 0.6 } },
        { id: 'st', type: 'stack', label: 'Stack', position: { x: 200, y: 0 }, params: {} },
        { id: 'lp', type: 'filter', label: 'LP', position: { x: 300, y: 0 }, params: { filterType: 'lpf', cutoff: 3000 } },
        { id: 'hp', type: 'filter', label: 'HP', position: { x: 400, y: 0 }, params: { filterType: 'hpf', cutoff: 200 } },
        { id: 'out', type: 'trackOut', label: 'Out', position: { x: 500, y: 0 }, params: {} },
      ],
      edges: [
        { id: 'e1', source: 'a', target: 'ra' },
        { id: 'e2', source: 'b', target: 'rb' },
        { id: 'e3', source: 'ra', target: 'st' },
        { id: 'e4', source: 'rb', target: 'st' },
        { id: 'e5', source: 'st', target: 'lp' },
        { id: 'e6', source: 'lp', target: 'hp' },
        { id: 'e7', source: 'hp', target: 'out' },
      ],
    };

    const res = compileTrackGraph(track, 'clean');
    expect(res.warnings).toEqual([]);
    expect(res.controls).toEqual(expect.arrayContaining(['room', 'lpf', 'hpf']));
  });

  it('flags a Raw Transform that re-sets a control already set by a module', () => {
    const track: Pick<Track, 'id' | 'name' | 'nodes' | 'edges'> = {
      id: 't_raw',
      name: 'Pad',
      nodes: [
        { id: 'src', type: 'notePattern', label: 'Notes', position: { x: 0, y: 0 }, params: { pattern: 'c3' } },
        { id: 'rv', type: 'reverb', label: 'Reverb', position: { x: 100, y: 0 }, params: { amount: 0.4 } },
        { id: 'raw', type: 'rawChain', label: 'Raw', position: { x: 200, y: 0 }, params: { chain: '.room(0.9).fast(2)' } },
        { id: 'out', type: 'trackOut', label: 'Out', position: { x: 300, y: 0 }, params: {} },
      ],
      edges: [
        { id: 'e1', source: 'src', target: 'rv' },
        { id: 'e2', source: 'rv', target: 'raw' },
        { id: 'e3', source: 'raw', target: 'out' },
      ],
    };

    const res = compileTrackGraph(track, 'clean');
    expect(res.warnings).toHaveLength(1);
    expect(res.warnings[0]).toContain('.room()');
  });
});

describe('compileProject', () => {
  it('slices timeline clips onto loop range with leading/middle/trailing silence gaps', () => {
    const project = clonePreset('midnight-electro');
    project.loopStart = 0;
    project.loopEnd = 8;
    const arp = project.tracks.find((t) => t.id === 'trk_arp')!;
    arp.clips = [
      { id: 'c1', name: 'A', startBar: 2, lengthBars: 2, mode: 'track', patternOverride: '', rawCode: '' },
      { id: 'c2', name: 'B', startBar: 5, lengthBars: 1, mode: 'code', patternOverride: '', rawCode: 'note("g4").s("sine")' },
    ];

    const compiled = compileProject(project);
    const arpResult = compiled.tracks.find((t) => t.trackId === 'trk_arp')!;
    // Expected segments: [2, silence], [2, trackExpr], [1, silence], [1, rawCode], [2, silence]
    expect(arpResult.expression).toContain('[2, silence]');
    expect(arpResult.expression).toContain('[1, silence]');
    expect(arpResult.expression).toContain('[1, (note("g4").s("sine"))]');
    expect(arpResult.expression).toContain(".orbit(3).analyze('trk_arp')");
  });

  it('generates valid Strudel code across every starter preset that parses with @strudel/transpiler', () => {
    const transpile = transpiler as (code: string) => { output: string };
    for (const preset of PRESET_PROJECTS) {
      const result = compileProject(preset);
      expect(result.warnings).toEqual([]);
      expect(() => transpile(result.cleanCode)).not.toThrow();
      expect(() => transpile(result.runtimeCode)).not.toThrow();
      const url = buildStrudelUrl(result.cleanCode);
      expect(url.startsWith('https://strudel.cc/#')).toBe(true);
    }
  });

  it('compiles a drum Grid clip by replacing stacked upstream sources while keeping downstream FX and producing exact @strudel/mini haps', () => {
    const transpile = transpiler as (code: string) => { output: string };
    const project = clonePreset('midnight-electro');
    const drums = project.tracks.find((t) => t.id === 'trk_drums')!;
    const grid = createDefaultGrid('drums');
    grid.stepsPerBar = 8;
    grid.drumLanes[0].steps = [0, 4]; // sbd on beats 1 and 3
    grid.drumLanes[1].steps = [2, 6]; // sd on beats 2 and 4

    drums.clips[0] = {
      ...drums.clips[0],
      mode: 'grid',
      grid,
    };

    const mini = compileGridToMini(grid);
    expect(mini).toBe('sbd ~ ~ ~ sbd ~ ~ ~, ~ ~ sd ~ ~ ~ sd ~');

    // Verify exact scheduled triggers via @strudel/mini
    const pat = m(mini) as { queryArc: (b: number, e: number) => Array<{ value: string; whole: { begin: { valueOf: () => number } } }> };
    const haps = pat
      .queryArc(0, 1)
      .map((h) => ({ v: h.value, at: h.whole.begin.valueOf() }))
      .sort((a, b) => a.at - b.at);
    expect(haps).toEqual([
      { v: 'sbd', at: 0 },
      { v: 'sd', at: 0.25 },
      { v: 'sbd', at: 0.5 },
      { v: 'sd', at: 0.75 },
    ]);

    const compiled = compileProject(project);
    expect(compiled.warnings).toEqual([]);
    // Must NOT include the stacked Hi-Hats module inside the Grid clip segment, MUST preserve Punch Drive (.distort)
    expect(compiled.cleanCode).toContain(`s("sbd ~ ~ ~ sbd ~ ~ ~, ~ ~ sd ~ ~ ~ sd ~").distort(0.15)`);
    expect(() => transpile(compiled.cleanCode)).not.toThrow();
    expect(() => transpile(compiled.runtimeCode)).not.toThrow();
  });

  it('compiles an empty Grid clip to silence cleanly without warnings', () => {
    const project = clonePreset('midnight-electro');
    const drums = project.tracks.find((t) => t.id === 'trk_drums')!;
    drums.clips = [
      {
        id: 'c_empty',
        name: 'Empty Grid',
        startBar: 0,
        lengthBars: 8,
        mode: 'grid',
        patternOverride: '',
        rawCode: '',
        grid: createDefaultGrid('drums'),
      },
    ];

    const compiled = compileProject(project);
    const drumsRes = compiled.tracks.find((t) => t.trackId === 'trk_drums')!;
    expect(drumsRes.expression).toBe('silence');
    expect(drumsRes.warnings).toEqual([]);
  });

  it('packs overlapping mixed-length Piano Roll notes into voice layers with exact @strudel/mini onset and sustain spans', () => {
    const transpile = transpiler as (code: string) => { output: string };
    const project = clonePreset('midnight-electro');
    const bass = project.tracks.find((t) => t.id === 'trk_bass')!;
    const grid = createDefaultGrid('melodic');
    grid.notes = [
      { id: 'n1', pitch: 'c3', step: 0, length: 8 },
      { id: 'n2', pitch: 'e4', step: 0, length: 2 },
      { id: 'n3', pitch: 'g4', step: 2, length: 2 },
    ];
    bass.clips[0] = { ...bass.clips[0], mode: 'grid', grid };

    const mini = compileGridToMini(grid);
    expect(mini).toBe('c3@8 ~@8, e4@2 g4@2 ~@12');

    // Verify exact rational onset and sustain end times via @strudel/mini
    const pat = m(mini) as {
      queryArc: (
        b: number,
        e: number,
      ) => Array<{
        value: string;
        whole: { begin: { valueOf: () => number }; end: { valueOf: () => number } };
      }>;
    };
    const haps = pat
      .queryArc(0, 1)
      .map((h) => ({
        v: h.value,
        b: h.whole.begin.valueOf(),
        e: h.whole.end.valueOf(),
      }))
      .sort((a, b) => a.b - b.b || a.v.localeCompare(b.v));

    expect(haps).toEqual([
      { v: 'c3', b: 0, e: 0.5 },
      { v: 'e4', b: 0, e: 0.125 },
      { v: 'g4', b: 0.125, e: 0.25 },
    ]);

    const compiled = compileProject(project);
    expect(compiled.warnings).toEqual([]);
    // Inherits Bass track's primary sawtooth synth and preserves downstream filter + envelope
    expect(compiled.cleanCode).toContain(`note("c3@8 ~@8, e4@2 g4@2 ~@12").s('sawtooth').lpf(620)`);
    expect(() => transpile(compiled.cleanCode)).not.toThrow();
    expect(() => transpile(compiled.runtimeCode)).not.toThrow();
  });

  it('compiles multi-bar Drum and Piano Roll Grids into <[bar1] [bar2]> verified via @strudel/mini queryArc(0, 2)', () => {
    const transpile = transpiler as (code: string) => { output: string };
    const project = clonePreset('midnight-electro');

    // 2-bar melodic Grid with chords on bar 0 and a sustained note on bar 1
    const bass = project.tracks.find((t) => t.id === 'trk_bass')!;
    const melodicGrid = createDefaultGrid('melodic');
    melodicGrid.bars = 2;
    melodicGrid.notes = [
      { id: 'b0_1', pitch: 'c3', step: 0, length: 8 },
      { id: 'b0_2', pitch: 'e4', step: 0, length: 2 },
      { id: 'b1_1', pitch: 'f3', step: 16, length: 16 },
    ];
    bass.clips[0] = { ...bass.clips[0], mode: 'grid', grid: melodicGrid };

    const melodicMini = compileGridToMini(melodicGrid);
    expect(melodicMini).toBe('<[c3@8 ~@8, e4@2 ~@14] [f3@16]>');

    const pat = m(melodicMini) as {
      queryArc: (
        b: number,
        e: number,
      ) => Array<{
        value: string;
        whole: { begin: { valueOf: () => number }; end: { valueOf: () => number } };
      }>;
    };
    const haps = pat
      .queryArc(0, 2)
      .map((h) => ({
        v: h.value,
        b: h.whole.begin.valueOf(),
        e: h.whole.end.valueOf(),
      }))
      .sort((a, b) => a.b - b.b || a.v.localeCompare(b.v));

    expect(haps).toEqual([
      { v: 'c3', b: 0, e: 0.5 },
      { v: 'e4', b: 0, e: 0.125 },
      { v: 'f3', b: 1, e: 2 },
    ]);

    // 2-bar drum Grid with bar 1 empty -> emits `~` for bar 1
    const drums = project.tracks.find((t) => t.id === 'trk_drums')!;
    const drumGrid = createDefaultGrid('drums');
    drumGrid.bars = 2;
    drumGrid.stepsPerBar = 8;
    drumGrid.drumLanes[0].steps = [0, 4];
    drums.clips[0] = { ...drums.clips[0], mode: 'grid', grid: drumGrid };
    expect(compileGridToMini(drumGrid)).toBe('<[sbd ~ ~ ~ sbd ~ ~ ~] ~>');

    // Resizing Clip shorter than Grid.bars preserves all stored Grid bars non-destructively
    bass.clips[0] = { ...bass.clips[0], lengthBars: 1 };
    expect(bass.clips[0].grid?.notes.length).toBe(3);

    const compiled = compileProject(project);
    expect(compiled.warnings).toEqual([]);
    expect(compiled.cleanCode).toContain(`note("<[c3@8 ~@8, e4@2 ~@14] [f3@16]>")`);
    expect(() => transpile(compiled.cleanCode)).not.toThrow();
    expect(() => transpile(compiled.runtimeCode)).not.toThrow();
  });
});

describe('seedGridFromPattern', () => {
  it('seeds drum Step Sequencer lanes from stacked mini-notation via @strudel/mini', () => {
    const grid = seedGridFromPattern('sbd*4, [~ sd]*2, rim ~ ~ ~', 'drums', 16);
    const sbd = grid.drumLanes.find((l) => l.sound === 'sbd')!;
    const sd = grid.drumLanes.find((l) => l.sound === 'sd')!;
    const rim = grid.drumLanes.find((l) => l.sound === 'rim')!;
    expect(sbd.steps).toEqual([0, 4, 8, 12]);
    expect(sd.steps).toEqual([4, 12]);
    expect(rim.steps).toEqual([0]);
  });

  it('seeds Piano Roll notes and simultaneous chords with enharmonic normalization and durations', () => {
    const grid = seedGridFromPattern('[c3,d#3,g3] f3', 'melodic');
    const summary = grid.notes
      .map((n) => ({ pitch: n.pitch, step: n.step, length: n.length }))
      .sort((a, b) => a.step - b.step || a.pitch.localeCompare(b.pitch));

    expect(summary).toEqual([
      { pitch: 'c3', step: 0, length: 8 },
      { pitch: 'eb3', step: 0, length: 8 },
      { pitch: 'g3', step: 0, length: 8 },
      { pitch: 'f3', step: 8, length: 8 },
    ]);
  });

  it('extracts source patterns from presets and falls back cleanly on unparseable strings', () => {
    const project = clonePreset('midnight-electro');
    const drums = project.tracks.find((t) => t.id === 'trk_drums')!;
    const pad = project.tracks.find((t) => t.id === 'trk_pad')!;

    expect(extractClipSourcePattern(drums, drums.clips[0], 'drums')).toContain('sbd*4');
    expect(extractClipSourcePattern(pad, pad.clips[1], 'melodic')).toContain('[f3,ab3,c4,eb4]');

    const safe = seedGridFromPattern('[[[unclosed', 'melodic');
    expect(safe.notes).toEqual([]);
  });
});

describe('safety, eject parity & store graph mutations', () => {
  it('validates imported JSON documents strictly and rejects malformed objects', () => {
    expect(isValidProjectDocument(clonePreset('midnight-electro'))).toBe(true);
    expect(isValidProjectDocument({ tracks: [{}] })).toBe(false);
    expect(isValidProjectDocument(null)).toBe(false);
  });

  it('escapes single quotes and newlines safely and warns on overlapping clips', () => {
    const transpile = transpiler as (code: string) => { output: string };
    const project = clonePreset('midnight-electro');
    project.name = 'Bad\nName */';
    const bass = project.tracks.find((t) => t.id === 'trk_bass')!;
    bass.name = 'Bass\nLine';
    bass.nodes[0].params.synth = "sawtooth'";
    // Add an overlapping clip fully hidden under bars 0-4
    bass.clips.push({
      id: 'c_overlap',
      name: 'Hidden Clip',
      startBar: 1,
      lengthBars: 2,
      mode: 'track',
      patternOverride: '',
      rawCode: '',
    });

    const compiled = compileProject(project);
    expect(() => transpile(compiled.cleanCode)).not.toThrow();
    expect(() => transpile(compiled.runtimeCode)).not.toThrow();
    expect(compiled.warnings.some((w) => w.includes('Hidden Clip'))).toBe(true);
  });

  it('keeps multi-source drum output identical after Eject to Pattern (no double Hi-Hats)', () => {
    const project = clonePreset('midnight-electro');
    const drums = project.tracks.find((t) => t.id === 'trk_drums')!;
    const grid = seedGridFromPattern('sbd*4, [~ sd]*2, hh*4', 'drums', 16);
    const ejectedMini = compileGridToMini(grid);

    drums.clips = [
      { id: 'c_grid', name: 'Beat', startBar: 0, lengthBars: 8, mode: 'grid', patternOverride: '', rawCode: '', grid },
    ];
    const gridClean = compileProject(project).cleanCode;

    drums.clips = [
      { id: 'c_grid', name: 'Beat', startBar: 0, lengthBars: 8, mode: 'pattern', patternOverride: ejectedMini, rawCode: '' },
    ];
    const ejectedClean = compileProject(project).cleanCode;

    expect(ejectedClean).toBe(gridClean);
  });

  it('auto-splices added FX nodes, bridges deleted nodes, and refuses to delete the last track', () => {
    const store = useProjectStore.getState();
    store.loadPreset('midnight-electro');
    const track = useProjectStore.getState().project.tracks.find((t) => t.id === 'trk_drums')!;
    const outBefore = track.nodes.find((n) => n.type === 'trackOut')!;

    store.addNode('trk_drums', 'reverb');
    const afterAdd = useProjectStore.getState().project.tracks.find((t) => t.id === 'trk_drums')!;
    const rev = afterAdd.nodes.find((n) => n.type === 'reverb')!;
    const outAfter = afterAdd.nodes.find((n) => n.type === 'trackOut')!;
    expect(rev).toBeDefined();
    expect(outAfter.position.x).toBeGreaterThanOrEqual(rev.position.x + 260);
    expect(afterAdd.edges.some((e) => e.source === 'n_d_drive' && e.target === rev.id)).toBe(true);
    expect(afterAdd.edges.some((e) => e.source === rev.id && e.target === outBefore.id)).toBe(true);

    // Deleting the spliced Reverb node bridges Punch Drive directly back to Track Out
    store.deleteNode('trk_drums', rev.id);
    const afterDelete = useProjectStore.getState().project.tracks.find((t) => t.id === 'trk_drums')!;
    expect(afterDelete.edges.some((e) => e.source === 'n_d_drive' && e.target === outBefore.id)).toBe(true);

    // Cannot delete down to 0 tracks
    while (useProjectStore.getState().project.tracks.length > 1) {
      store.deleteTrack(useProjectStore.getState().project.tracks[0].id);
    }
    const lastId = useProjectStore.getState().project.tracks[0].id;
    store.deleteTrack(lastId);
    expect(useProjectStore.getState().project.tracks.length).toBe(1);
    store.loadPreset('midnight-electro');
  });

  it('exports idiomatic strudel.cc labeled tracks with _mute, Ssolo, safe JS labels, and clean base64 URL', () => {
    const transpile = transpiler as (code: string) => { output: string };
    const project = clonePreset('midnight-electro');
    project.tracks[0].name = 'default'; // JS reserved word
    project.tracks[1].name = 'default'; // duplicate reserved word
    project.tracks[1].mixer.muted = true;
    project.tracks[2].name = '808 Arp'; // starts with digit
    project.tracks[2].mixer.solo = true;

    const { cleanCode } = compileProject(project);
    expect(cleanCode).toContain('t_default: arrange(');
    expect(cleanCode).toContain('_t_default: arrange(');
    expect(cleanCode).toContain('St_808_arp: arrange(');
    expect(cleanCode).not.toContain('uiGain(');
    expect(cleanCode).not.toContain('uiParam(');
    expect(() => transpile(cleanCode)).not.toThrow();

    // Base64 URL round-trips cleanly via plain atob (no mojibake on strudel.cc)
    const url = buildStrudelUrl(cleanCode);
    const decoded = atob(decodeURIComponent(url.replace('https://strudel.cc/#', '')));
    expect(decoded).toBe(cleanCode);
  });

  it('emits samples() for custom URL packs (auto-awaited by transpiler) and safe comments for local audio files', () => {
    const transpile = transpiler as (code: string) => { output: string };
    expect(sanitizeSampleName('808 Kick-Hard.wav')).toBe('s_808_kick_hard');
    expect(sanitizeSampleName('My Snare!.mp3')).toBe('my_snare');

    const project = clonePreset('midnight-electro');
    project.customSamples = [
      { id: 'smp_1', kind: 'url', url: 'github:tidalcycles/dirt-samples' },
      { id: 'smp_2', kind: 'file', name: 'my_kick', fileName: 'My Kick.wav', blobUrl: 'blob:http://localhost/abc' },
    ];

    const { cleanCode, runtimeCode } = compileProject(project);
    expect(cleanCode).toContain(`samples('github:tidalcycles/dirt-samples')`);
    expect(runtimeCode).toContain(`samples('github:tidalcycles/dirt-samples')`);
    expect(cleanCode).toContain('// Local sample "my_kick" (My Kick.wav)');
    expect(cleanCode).not.toContain('blob:');
    expect(transpile(cleanCode).output).toContain(`await samples('github:tidalcycles/dirt-samples')`);
    expect(() => transpile(runtimeCode)).not.toThrow();
  });
});

describe('Piano Roll chords', () => {
  it('compiles notes sharing onset and length into one chord token that plays and re-seeds', () => {
    const grid = createDefaultGrid('melodic');
    grid.notes = [
      { id: 'a', pitch: 'g3', step: 0, length: 4 },
      { id: 'b', pitch: 'c3', step: 0, length: 4 },
      { id: 'c', pitch: 'e3', step: 0, length: 4 },
      { id: 'd', pitch: 'c4', step: 0, length: 2 },
      { id: 'e', pitch: 'f3', step: 8, length: 8 },
    ];
    const mini = compileGridToMini(grid);
    expect(mini).toBe('[c3,e3,g3]@4 ~@4 f3@8, c4@2 ~@14');

    const pat = m(mini) as { queryArc: (b: number, e: number) => Array<{ value: string; whole: { begin: { valueOf: () => number }; end: { valueOf: () => number } } }> };
    const haps = pat
      .queryArc(0, 1)
      .map((h) => `${h.value}:${h.whole.begin.valueOf()}-${h.whole.end.valueOf()}`)
      .sort();
    expect(haps).toEqual(['c3:0-0.25', 'c4:0-0.125', 'e3:0-0.25', 'f3:0.5-1', 'g3:0-0.25']);

    const reseeded = seedGridFromPattern(mini, 'melodic').notes
      .map((n) => `${n.pitch}@${n.step}+${n.length}`)
      .sort();
    expect(reseeded).toEqual(['c3@0+4', 'c4@0+2', 'e3@0+4', 'f3@8+8', 'g3@0+4']);
  });
});

describe('isLosslessGrid', () => {
  it('is lossless for plain 16ths and lossy for triplets and slow alternation', () => {
    const ok = 'bd ~ bd bd, ~ sd ~ [sd sd], hh*8';
    expect(isLosslessGrid(ok, 'drums', seedGridFromPattern(ok, 'drums'), 4)).toBe(true);
    const tri = 'hh*8 [hh*3] hh*2 [hh*6]';
    expect(isLosslessGrid(tri, 'drums', seedGridFromPattern(tri, 'drums'), 1)).toBe(false);
    const slow = '<[d4,a4] [d4,b4] [e4,b4] [e4,a4]>/2';
    expect(isLosslessGrid(slow, 'melodic', seedGridFromPattern(slow, 'melodic'), 4)).toBe(false);
  });
});
