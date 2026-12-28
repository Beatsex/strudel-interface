import { SYNTH_SOUNDS } from '../components/NodeEditor/instruments';
import type {
  DelaySync,
  NodeParamValues,
  PatchEdge,
  PatchNode,
  PatchNodeType,
  ProjectDocument,
  TimelineClip,
  Track,
} from '../types/project';

/** One module in a spec: its type, label and the params that differ from the template. */
interface ModuleSpec {
  type: PatchNodeType;
  label: string;
  params?: NodeParamValues;
}

/** A clip: `pattern` swaps the track's source pattern, `code` plays raw Strudel, neither plays the patch. */
interface ClipSpec {
  name: string;
  start: number;
  length: number;
  pattern?: string;
  code?: string;
}

interface TrackSpec {
  key: string;
  name: string;
  color: string;
  orbit: number;
  gain: number;
  pan?: number;
  /** Sources, each alone or with modules of its own behind it; more than one are layered through a Stack module. */
  sources: (ModuleSpec | ModuleSpec[])[];
  /** Modules in series after the sources, ending at the track output. */
  chain: ModuleSpec[];
  clips: ClipSpec[];
  automation?: Track['automation'];
}

interface ProjectSpec {
  id: string;
  name: string;
  bpm: number;
  beatsPerCycle?: number;
  totalBars?: number;
  loopEnd?: number;
  /** Names of the song's parts, each `SECTION_BARS` long. */
  sections?: string[];
  tracks: TrackSpec[];
}

const COLUMN = 270;
const ROW = 190;
const SECTION_BARS = 4;

/** Lay out a track's modules left to right (sources stacked in the first column) and wire them in series. */
function buildTrack(projectKey: string, spec: TrackSpec): Track {
  const prefix = `n_${projectKey}_${spec.key}`;
  const nodes: PatchNode[] = [];
  const edges: PatchEdge[] = [];
  const connect = (source: string, target: string) =>
    edges.push({ id: `e_${projectKey}_${spec.key}_${edges.length + 1}`, source, target });

  const sourceTop = 40;
  const midY = sourceTop + ((spec.sources.length - 1) * ROW) / 2;
  const branches = spec.sources.map((s) => (Array.isArray(s) ? s : [s]));
  const sourceIds = branches.map((branch, i) =>
    branch.reduce((previous, m, j) => {
      const id = `${prefix}_src${i + 1}${j ? `_${j + 1}` : ''}`;
      nodes.push({ id, type: m.type, label: m.label, position: { x: 40 + j * COLUMN, y: sourceTop + i * ROW }, params: { ...m.params } });
      if (previous) connect(previous, id);
      return id;
    }, ''),
  );

  let column = Math.max(...branches.map((b) => b.length));
  let previous = sourceIds[0];
  if (sourceIds.length > 1) {
    const stackId = `${prefix}_stack`;
    nodes.push({ id: stackId, type: 'stack', label: 'Layer', position: { x: 40 + column * COLUMN, y: midY }, params: {} });
    for (const id of sourceIds) connect(id, stackId);
    previous = stackId;
    column += 1;
  }

  spec.chain.forEach((m, i) => {
    const id = `${prefix}_fx${i + 1}`;
    nodes.push({ id, type: m.type, label: m.label, position: { x: 40 + column * COLUMN, y: midY }, params: { ...m.params } });
    connect(previous, id);
    previous = id;
    column += 1;
  });

  const outId = `${prefix}_out`;
  nodes.push({ id: outId, type: 'trackOut', label: 'Track Out', position: { x: 40 + column * COLUMN, y: midY }, params: {} });
  connect(previous, outId);

  const clips: TimelineClip[] = spec.clips.map((c, i) => ({
    id: `c_${projectKey}_${spec.key}_${i + 1}`,
    name: c.name,
    startBar: c.start,
    lengthBars: c.length,
    mode: c.code !== undefined ? 'code' : c.pattern !== undefined ? 'pattern' : 'track',
    patternOverride: c.pattern ?? '',
    rawCode: c.code ?? '',
  }));

  return {
    id: `trk_${projectKey}_${spec.key}`,
    name: spec.name,
    color: spec.color,
    orbit: spec.orbit,
    mixer: { gain: spec.gain, pan: spec.pan ?? 0.5, muted: false, solo: false },
    nodes,
    edges,
    clips,
    ...(spec.automation && { automation: spec.automation }),
  };
}

function buildProject(spec: ProjectSpec): ProjectDocument {
  const key = spec.id.replace(/[^a-z0-9]+/g, '');
  return {
    id: spec.id,
    name: spec.name,
    bpm: spec.bpm,
    beatsPerCycle: spec.beatsPerCycle ?? 4,
    totalBars: spec.totalBars ?? 16,
    loopStart: 0,
    loopEnd: spec.loopEnd ?? 8,
    loopEnabled: true,
    tracks: spec.tracks.map((t) => buildTrack(key, t)),
    ...(spec.sections && { sections: spec.sections.map((name, i) => ({ id: `s_${key}_${i + 1}`, name, startBar: i * SECTION_BARS })) }),
  };
}

// Shorthands for the modules used most
const notes = (label: string, pattern: string, synth = ''): ModuleSpec => ({ type: 'notePattern', label, params: { pattern, synth } });
const drums = (label: string, pattern: string, bank = ''): ModuleSpec => ({ type: 'drumPattern', label, params: { pattern, bank } });
const chords = (label: string, progression: string, synth: string, extra: NodeParamValues = {}): ModuleSpec => ({
  type: 'chordPattern',
  label,
  params: { progression, synth, chordOutput: 'voicing', anchor: 'c4', voicingMode: 'below', ...extra },
});
/** A Synth Voice set to one of the sounds the module itself offers. */
const voice = (label: string, extra: NodeParamValues = {}): ModuleSpec => ({
  type: 'synthVoice',
  label,
  params: { ...SYNTH_SOUNDS.find((s) => s.label === label)!.params, ...extra },
});
/** Loudness per hit, for accents and ghost notes. */
const accent = (label: string, pattern: string): ModuleSpec => ({ type: 'rawChain', label, params: { chain: `velocity("${pattern}")` } });
const lpf = (label: string, cutoff: number, resonance = 1, extra: NodeParamValues = {}): ModuleSpec => ({
  type: 'filter',
  label,
  params: { filterType: 'lpf', cutoff, resonance, envDepth: 0, ...extra },
});
const hpf = (label: string, cutoff: number, resonance = 1): ModuleSpec => ({
  type: 'filter',
  label,
  params: { filterType: 'hpf', cutoff, resonance, envDepth: 0 },
});
const env = (label: string, attack: number, decay: number, sustain: number, release: number): ModuleSpec => ({
  type: 'envelope',
  label,
  params: { attack, decay, sustain, release },
});
const delay = (label: string, amount: number, delaySync: DelaySync, feedback: number): ModuleSpec => ({
  type: 'delay',
  label,
  params: { amount, delaySync, time: 0.25, feedback },
});
const reverb = (label: string, amount: number, size: number, damp = 9000): ModuleSpec => ({ type: 'reverb', label, params: { amount, size, damp } });
const drive = (label: string, distort: number, crush = 0): ModuleSpec => ({ type: 'drive', label, params: { distort, crush, phaser: 0 } });
const swing = (label: string, amount: number): ModuleSpec => ({
  type: 'variation',
  label,
  params: { offShift: 0, offInterval: 12, ply: 1, iter: 1, swing: amount, condition: 'none', conditionN: 4, action: 'rev' },
});
const struct = (label: string, structPattern: string): ModuleSpec => ({ type: 'structMask', label, params: { structPattern, maskPattern: '' } });
/** Goes on the kick: every hit pushes the track on orbit `duckTarget` down. */
const duck = (label: string, duckTarget: number, duckDepth = 0.7, duckAttack = 0.15): ModuleSpec => ({
  type: 'duck',
  label,
  params: { duckTarget, duckDepth, duckAttack },
});
const fx = (type: PatchNodeType, label: string, params: NodeParamValues): ModuleSpec => ({ type, label, params });
/** Last two bars of the loop: the groove once more, then a fill. */
const fill = (name: string, groove: string, last: string): ClipSpec => ({ name, start: 6, length: 2, pattern: `<[${groove}] [${last}]>` });
const sine = (rate: number, min: number, max: number) => ({ shape: 'sine' as const, rate, min, max });

/** Genre starters, each a full arrangement whose melodies follow its chords over four bars. */
export const LIBRARY_PRESETS: ProjectDocument[] = [
  buildProject({
    id: 'polyrhythm-techno',
    name: 'Polyrhythm Techno',
    bpm: 132,
    tracks: [
      {
        key: 'kick', name: 'Sub Kick', color: '#22d3ee', orbit: 1, gain: 0.5,
        sources: [
          drums('Off Hats', '[~ hh]*4, ~ ~ ~ ~ ~ ~ ~ [~ oh]', 'RolandTR626'),
          [drums('Synth Kick', 'sbd*4'), duck('Pump the Acid', 3, 0.8, 0.12)],
          [drums('5 over 16', '{rim ~ ~ rim ~}%16', 'RolandTR626'), accent('Rim Accents', '.5 .3 .4 .3')],
        ],
        chain: [drive('Sub Sat', 0.2)],
        clips: [{ name: 'Drive 4x4', start: 0, length: 6 }, fill('Fill', 'sbd*4, [~ hh]*4', 'sbd*4, ~ ~ ~ [cp cp*2], hh*16')],
      },
      {
        key: 'perc', name: 'FM Perc', color: '#fbbf24', orbit: 2, gain: 0.9, pan: 0.58,
        sources: [notes('Metallic Notes', '<[c3 g3 bb3 c4] [c3 g3 eb4 d4]>')],
        chain: [voice('Pluck bell', { fmh: 3.14 }), fx('euclid', 'Euclid 7/16', { pulses: 7, steps: 16, rotation: 2 }), env('Tick', 0.001, 0.12, 0, 0.08), delay('Dub Echo', 0.35, '1/8.', 0.5)],
        clips: [{ name: 'Poly 7/16', start: 2, length: 6 }],
      },
      {
        key: 'acid', name: 'Acid Line', color: '#f472b6', orbit: 3, gain: 0.85,
        sources: [notes('303 Pattern', '<[c2 c2 c3 ~ eb2 c2 ~ g2 c2 ~ bb2 c3 ~ c2 g1 bb1] [c2 c2 c3 ~ eb2 c2 ~ g2 ab2 ~ g2 eb2 ~ c2 bb1 g1]>', 'sawtooth')],
        chain: [lpf('Squelch', 700, 12, { ftype: 'ladder', envDepth: 2.5, mods: { cutoff: sine(8, 300, 1600) } }), env('Tight', 0.003, 0.14, 0.2, 0.05), fx('shaper', 'Diode', { shaperDrive: 1.5, shaperType: 'diode', shaperLevel: 0.7 })],
        clips: [{ name: 'Acid', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'ambient-chords',
    name: 'Ambient Chords',
    bpm: 88,
    tracks: [
      {
        key: 'pad', name: 'Glass Pad', color: '#34d399', orbit: 1, gain: 0.42,
        sources: [chords('Pad Chords', '<Dm9 Bb^7 Gm9 Am7>', '', { voicingMode: 'above', anchor: 'c3' })],
        chain: [voice('Wide pad'), lpf('Silk Filter', 950, 1, { mods: { cutoff: sine(8, 600, 1800) } }), env('Slow Swell', 0.6, 0.5, 0.8, 1), fx('phaser', 'Slow Phase', { phaserRate: 0.15, phaserDepth: 0.5, phaserCenter: 900, phaserSweep: 1200 }), reverb('Cathedral', 0.6, 5.5)],
        clips: [{ name: 'D Minor Drift', start: 0, length: 8 }],
      },
      {
        key: 'bell', name: 'Bell Melody', color: '#a78bfa', orbit: 2, gain: 0.78, pan: 0.62,
        sources: [notes('Theme', '<[a4@3 d5 f5@2 e5@2] [d5@3 f5 a5@4] [bb5@3 a5 f5@2 d5@2] [e5@3 c5 a4@4]>')],
        chain: [voice('Glass keys'), env('Ring', 0.005, 0.6, 0.2, 0.8), delay('Tape Echo', 0.45, '1/4', 0.5), reverb('Space', 0.5, 5)],
        clips: [{ name: 'Bells', start: 4, length: 4 }],
      },
      {
        key: 'low', name: 'Warm Root', color: '#38bdf8', orbit: 3, gain: 0.7,
        sources: [notes('Roots', '<[d2@5 a2@3] [bb1@5 f2@3] [g1@5 d2@3] [a1@5 e2@3]>')],
        chain: [voice('Sub bass'), env('Soft', 0.08, 0.4, 0.8, 0.4)],
        clips: [{ name: 'Roots', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'lofi-study',
    name: 'Lo-Fi Study Beat',
    bpm: 82,
    tracks: [
      {
        key: 'drums', name: 'Dusty Drums', color: '#f59e0b', orbit: 1, gain: 0.35,
        sources: [
          drums('Kick & Snare', '<[bd ~ ~ ~ ~ ~ ~ bd ~ ~ bd ~ ~ ~ ~ ~] [bd ~ ~ ~ ~ ~ ~ bd bd ~ ~ bd ~ ~ ~ ~]>, ~ sd ~ sd', 'EmuSP12'),
          [drums('Ghost Snare', '~ ~ ~ ~ ~ ~ ~ sd ~ sd ~ ~ ~ ~ ~ ~', 'EmuSP12'), accent('Ghosts', '.2')],
          [drums('Hats', 'hh*8', 'EmuSP12'), accent('Lazy Hats', '[.6 .3]*4')],
        ],
        chain: [swing('Lazy Swing', 0.18), drive('Tape Crush', 0, 9), lpf('Muffle', 5200)],
        clips: [{ name: 'Head Nod', start: 0, length: 6 }, fill('Turnaround', 'bd ~ ~ ~ ~ ~ ~ bd ~ ~ bd ~ ~ ~ ~ ~, ~ sd ~ sd, hh*8', 'bd ~ ~ bd ~ ~ bd ~, ~ sd ~ [sd ~ sd sd], hh*8')],
      },
      {
        key: 'keys', name: 'Rhodes Chords', color: '#a78bfa', orbit: 2, gain: 0.58,
        sources: [chords('Jazz Changes', '<Dm9 G13 C^9 A7b9>', 'gm_epiano1')],
        chain: [struct('Comping', 'x@5 x@3'), lpf('Warm Tone', 2400), reverb('Room', 0.3, 2)],
        clips: [{ name: 'ii-V-I', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Upright Bass', color: '#34d399', orbit: 3, gain: 1.05,
        sources: [notes('Bass Line', '<[d2 ~ ~ d2 ~ a2 ~ ab2] [g1 ~ ~ g1 ~ d2 ~ b1] [c2 ~ ~ c2 ~ g2 ~ bb1] [a1 ~ ~ a1 ~ e2 ~ c#2]>', 'gm_acoustic_bass')],
        chain: [lpf('Round', 900)],
        clips: [{ name: 'Walk', start: 0, length: 8 }],
      },
      {
        key: 'pluck', name: 'Sleepy Pluck', color: '#f472b6', orbit: 4, gain: 1.29, pan: 0.6,
        sources: [notes('Melody', '<[~ a4 c5 e5 ~ d5 c5 a4] [b4@3 e4@3 ~ d4] [~ g4 b4 d5 ~ e5 d5 b4] [c#5@3 bb4 a4@2 ~ ~]>')],
        chain: [voice('Soft pluck'), env('Pluck', 0.005, 0.3, 0.1, 0.2), delay('Slapback', 0.3, '1/8.', 0.35), reverb('Room', 0.25, 2)],
        clips: [{ name: 'Melody', start: 4, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'deep-house',
    name: 'Deep House Night',
    bpm: 122,
    tracks: [
      {
        key: 'drums', name: 'House Groove', color: '#22d3ee', orbit: 1, gain: 0.42,
        sources: [
          drums('Clap & Open Hat', '~ cp ~ cp, [~ oh]*4', 'AlesisSR16'),
          [drums('Kick', 'bd*4', 'AlesisSR16'), duck('Pump the Pad', 4, 0.8, 0.2)],
          [drums('Shaker & Rim', 'hh*16, ~ ~ ~ rim ~ ~ rim ~ ~ ~ ~ rim ~ ~ ~ ~', 'AlesisSR16'), accent('Shaker Groove', '[.25 .4 .7 .45]*4')],
        ],
        chain: [swing('Shuffle', 0.08)],
        clips: [
          { name: 'Build', start: 0, length: 2, pattern: 'bd*4, hh*8' },
          { name: 'Groove', start: 2, length: 4 },
          fill('Fill', 'bd*4, ~ cp ~ cp, [~ oh]*4', 'bd bd bd ~, ~ cp ~ [cp ~ cp cp], hh*16'),
        ],
      },
      {
        key: 'stabs', name: 'Chord Stabs', color: '#f472b6', orbit: 2, gain: 0.7,
        sources: [chords('Minor 9ths', '<Am9 Dm9 Em9 Am9>', 'gm_epiano2')],
        chain: [struct('Off-beat Stabs', '<[~ ~ x ~ ~ x ~ ~ ~ ~ x ~ ~ ~ x ~] [~ ~ x ~ ~ x ~ ~ ~ x ~ ~ x ~ ~ ~]>'), lpf('Sweep', 1800, 4, { mods: { cutoff: sine(8, 900, 3200) } }), delay('Dub Echo', 0.3, '1/8.', 0.45)],
        clips: [{ name: 'Stabs', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Deep Bass', color: '#818cf8', orbit: 3, gain: 0.95,
        sources: [notes('Bass Line', '<[~ ~ a1 ~ ~ a1 ~ c2 ~ ~ a1 ~ ~ g1 ~ ~] [~ ~ d2 ~ ~ d2 ~ f2 ~ ~ d2 ~ ~ c2 ~ ~] [~ ~ e2 ~ ~ e2 ~ g2 ~ ~ e2 ~ ~ d2 ~ ~] [~ ~ a1 ~ ~ a1 ~ c2 ~ ~ e2 ~ g1 ~ g#1 ~]>')],
        chain: [voice('FM bass', { fm: 2 }), env('Pluck', 0.005, 0.25, 0.5, 0.1)],
        clips: [{ name: 'Bassline', start: 0, length: 8 }],
      },
      {
        key: 'pad', name: 'Air Pad', color: '#94a3b8', orbit: 4, gain: 0.5, pan: 0.4,
        sources: [chords('Long Chords', '<Am9 Dm9 Em9 Am9>', 'gm_pad_warm', { voicingMode: 'above' })],
        chain: [hpf('Thin', 400), reverb('Hall', 0.55, 5)],
        clips: [{ name: 'Wash', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'drum-and-bass',
    name: 'Liquid Drum & Bass',
    bpm: 174,
    tracks: [
      {
        key: 'break', name: 'Two-Step Break', color: '#fb7185', orbit: 1, gain: 0.44,
        sources: [
          drums('Kick & Snare', '<[bd ~ ~ ~ sd ~ ~ ~ ~ ~ bd ~ sd ~ ~ ~] [bd ~ ~ ~ sd ~ ~ bd ~ ~ bd ~ sd ~ ~ bd]>', 'AkaiMPC60'),
          [drums('Ghost Snare', '~ ~ ~ ~ ~ ~ ~ sd ~ sd ~ ~ ~ ~ ~ sd', 'AkaiMPC60'), accent('Ghosts', '.25')],
          [drums('Hats & Ride', 'hh*8, [~ rd]*4', 'AkaiMPC60'), accent('Hat Accents', '[.5 .3]*4')],
        ],
        chain: [fx('transient', 'Snap', { transAttack: 0.4, transSustain: -0.2 }), hpf('Clean Lows', 60)],
        clips: [
          { name: 'Intro Hats', start: 0, length: 4, pattern: 'hh*8' },
          { name: 'Roller', start: 4, length: 2 },
          fill('Snare Fill', 'bd ~ ~ ~ sd ~ ~ ~ ~ ~ bd ~ sd ~ ~ ~, hh*8', 'bd ~ ~ ~ sd ~ ~ bd ~ sd bd ~ sd sd [sd sd] sd, hh*8'),
        ],
      },
      {
        key: 'reese', name: 'Reese Bass', color: '#38bdf8', orbit: 2, gain: 1.06,
        sources: [notes('Bass Line', '<[f1@6 ab1 c2] [db2@6 c2 ab1] [bb1@6 db2 f2] [c2@4 g1@2 e1@2]>')],
        chain: [voice('Reese bass'), fx('wobble', 'Slow Growl', { wobbleCutoff: 450, wobbleResonance: 5, wobbleRate: 2, wobbleDepth: 2, wobbleShape: 'sine' }), drive('Grit', 0.25)],
        clips: [{ name: 'Reese', start: 4, length: 4 }],
      },
      {
        key: 'pad', name: 'Liquid Pad', color: '#c084fc', orbit: 3, gain: 0.69,
        sources: [chords('Soul Chords', '<Fm9 Db^7 Bbm9 C7b9>', 'gm_string_ensemble_1', { voicingMode: 'above' })],
        chain: [env('Swell', 0.4, 0.5, 0.8, 0.8), reverb('Big Hall', 0.5, 6)],
        clips: [{ name: 'Strings', start: 0, length: 8 }],
      },
      {
        key: 'keys', name: 'Rhodes Lick', color: '#fbbf24', orbit: 4, gain: 1, pan: 0.62,
        sources: [notes('Lick', '<[~ ~ c5 eb5 ~ ab5 g5 eb5] [f5@3 c5@3 ab4 ~] [~ ~ db5 f5 ~ ab5 f5 db5] [e5 ~ g5 ~ bb4 ~ c5 ~]>', 'gm_epiano1')],
        chain: [delay('Ping', 0.35, '1/8.', 0.5), reverb('Room', 0.3, 2)],
        clips: [{ name: 'Lick', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'trap-808',
    name: 'Trap 808',
    bpm: 140,
    tracks: [
      {
        key: 'drums', name: 'Trap Kit', color: '#ef4444', orbit: 1, gain: 0.46,
        sources: [drums('Kick & Clap', '<[bd ~ ~ ~ ~ ~ ~ bd ~ ~ bd ~ ~ ~ ~ ~] [bd ~ ~ bd ~ ~ ~ ~ ~ ~ bd ~ ~ bd ~ ~]>, ~ ~ cp ~', 'RolandMC303'), drums('Snare Layer', '~ ~ sd ~', 'RolandMC303')],
        chain: [fx('transient', 'Punch', { transAttack: 0.5, transSustain: 0 })],
        clips: [{ name: 'Bounce', start: 0, length: 6 }, fill('Drop Out', 'bd ~ ~ ~ ~ ~ ~ bd ~ ~ bd ~ ~ ~ ~ ~, ~ ~ cp ~', 'bd ~ ~ ~, ~ ~ cp [cp cp cp]')],
      },
      {
        key: 'hats', name: 'Hat Rolls', color: '#fde047', orbit: 2, gain: 0.37, pan: 0.56,
        sources: [
          [drums('Hats', '<[hh*4 hh*4 hh*4 [hh*2 hh*6]] [hh*4 [hh*3]*2 hh*4 hh*8]>', 'RolandMC303'), accent('Hat Accents', '[.8 .45 .6 .45]*4')],
          drums('Open Hat', '~ ~ ~ ~ ~ ~ oh ~', 'RolandMC303'),
        ],
        chain: [hpf('Crisp', 3000)],
        clips: [{ name: 'Rolls', start: 0, length: 8 }],
      },
      {
        key: 'sub', name: '808 Sub', color: '#a855f7', orbit: 3, gain: 0.66,
        sources: [notes('Bass Line', '<[c2@7 c2@3 eb2@6] [ab1@3 ab1@7 g1@3 bb1@3]>')],
        chain: [voice('Sub bass', { penv: 12, pdecay: 0.05 }), env('Boom', 0.005, 0.8, 0.6, 0.15), drive('Saturate', 0.4)],
        clips: [{ name: 'Sub', start: 0, length: 8 }],
      },
      {
        key: 'bells', name: 'Dark Bells', color: '#67e8f9', orbit: 4, gain: 0.58, pan: 0.42,
        sources: [notes('Melody', '<[g5 ~ eb5 ~ d5 eb5 ~ c5] [~ ~ g4 ~ c5 ~ d5 ~] [eb5 ~ d5 ~ c5 d5 ~ ab4] [g4 ~ ~ ~ b4 ~ d5 ~]>', 'gm_music_box')],
        chain: [delay('Triplet Echo', 0.3, '1/8T', 0.4), reverb('Dark Room', 0.4, 4, 5000)],
        clips: [{ name: 'Hook', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'synthwave',
    name: 'Synthwave Drive',
    bpm: 100,
    tracks: [
      {
        key: 'drums', name: 'Retro Beat', color: '#f472b6', orbit: 1, gain: 0.25,
        sources: [
          drums('Snare', '~ sd ~ sd', 'OberheimDMX'),
          [drums('Kick', '<[bd ~ ~ ~ ~ ~ bd ~ bd ~ ~ ~ ~ ~ ~ ~] [bd ~ ~ ~ ~ ~ bd ~ bd ~ ~ bd ~ ~ ~ ~]>', 'OberheimDMX'), duck('Pump the Bass', 2, 0.5, 0.12)],
          [drums('Hats', 'hh*8', 'OberheimDMX'), accent('Hat Accents', '[.4 .7]*4')],
        ],
        chain: [reverb('Gated Room', 0.25, 1)],
        clips: [{ name: 'Drive', start: 0, length: 6 }, fill('Tom Fill', 'bd ~ ~ bd bd ~ ~ ~, ~ sd ~ sd, hh*8', 'bd ~ bd ~, ~ sd ~ ~, ~ ~ ~ [ht mt lt lt], hh*8')],
      },
      {
        key: 'bass', name: 'Octave Bass', color: '#22d3ee', orbit: 2, gain: 0.8,
        sources: [notes('Eighths', '<[a1 a1 a2 a1]*4 [f1 f1 f2 f1]*4 [c2 c2 c3 c2]*4 [g1 g1 g2 b1]*4>')],
        chain: [voice('Square bass'), lpf('Tone', 900, 3, { envDepth: 1.5, ftype: '24db' }), env('Short', 0.005, 0.12, 0.4, 0.05)],
        clips: [{ name: 'Pulse', start: 0, length: 8 }],
      },
      {
        key: 'arp', name: 'Neon Arp', color: '#e879f9', orbit: 3, gain: 0.5, pan: 0.64,
        sources: [notes('Arpeggio', '<[a3 c4 e4 a4 c5 a4 e4 c4]*2 [f3 a3 c4 f4 a4 f4 c4 a3]*2 [g3 c4 e4 g4 c5 g4 e4 c4]*2 [g3 b3 d4 g4 b4 g4 d4 b3]*2>')],
        chain: [voice('Chiptune', { pw: 0.35 }), lpf('Glow', 2200, 2, { mods: { cutoff: sine(8, 1200, 4000) } }), env('Pluck', 0.005, 0.15, 0.2, 0.08), delay('Dotted', 0.3, '1/8.', 0.4)],
        clips: [{ name: 'Arp', start: 0, length: 8 }],
      },
      {
        key: 'lead', name: 'Sunset Lead', color: '#fb923c', orbit: 5, gain: 0.74,
        sources: [notes('Theme', '<[e5@3 d5 c5@2 a4@2] [c5@3 d5 c5@2 a4@2] [g4@3 c5 e5@2 d5@2] [d5@6 b4@2]>')],
        chain: [voice('Fat lead', { vib: 5, vibmod: 0.15 }), lpf('Soften', 3200), env('Lead', 0.02, 0.2, 0.7, 0.25), delay('Echo', 0.3, '1/4', 0.35), reverb('Hall', 0.35, 4)],
        clips: [{ name: 'Theme', start: 4, length: 4 }],
      },
      {
        key: 'pad', name: 'Strings', color: '#818cf8', orbit: 4, gain: 0.5, pan: 0.42,
        sources: [chords('Am F C G', '<Am F C G>', 'gm_synth_strings_1', { voicingMode: 'above' })],
        chain: [reverb('Hall', 0.4, 5)],
        clips: [{ name: 'Sky', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'dub-techno',
    name: 'Dub Techno Haze',
    bpm: 118,
    tracks: [
      {
        key: 'drums', name: 'Kick & Hats', color: '#64748b', orbit: 1, gain: 0.68,
        sources: [
          [drums('Kick', 'bd*4', 'RolandCompurhythm8000'), duck('Breathe', 3, 0.6, 0.2)],
          [drums('Hats', '[~ hh]*4', 'RolandCompurhythm8000'), accent('Hat Accents', '.5 .7 .5 .8')],
          [drums('Shaker & Rim', 'hh*16, <[~ ~ ~ ~ ~ ~ ~ rim ~ ~ ~ ~ ~ ~ rim ~] [~ ~ ~ ~ ~ ~ ~ rim ~ ~ ~ ~ rim ~ ~ ~]>', 'RolandCompurhythm8000'), accent('Low Shaker', '[.1 .2 .3 .2]*4')],
        ],
        chain: [lpf('Dark', 7000)],
        clips: [{ name: 'Pulse', start: 0, length: 8 }],
      },
      {
        key: 'chord', name: 'Dub Chord', color: '#2dd4bf', orbit: 2, gain: 0.75,
        sources: [chords('Minor 7th', '<Cm9 Cm9 Bbm7 Cm9>', 'sawtooth')],
        chain: [
          struct('Stab Rhythm', '<[~ ~ x ~ ~ x ~ ~] [~ ~ x ~ ~ ~ ~ x]>'),
          lpf('Fog', 900, 3, { ftype: '24db', mods: { cutoff: sine(16, 500, 2400) } }),
          env('Stab', 0.005, 0.2, 0.1, 0.3),
          fx('phaser', 'Haze', { phaserRate: 0.2, phaserDepth: 0.6, phaserCenter: 1200, phaserSweep: 1500 }),
          delay('Echo Chamber', 0.5, '1/8.', 0.65),
          reverb('Cavern', 0.4, 6, 4000),
        ],
        clips: [{ name: 'Chords', start: 0, length: 8 }],
      },
      {
        key: 'sub', name: 'Sub Line', color: '#0ea5e9', orbit: 3, gain: 0.85,
        sources: [notes('Bass Line', '<[c2@3 c2 ~ ~ ~ ~] [c2@3 ~ ~ ~ eb2@2] [bb1@3 bb1 ~ ~ ~ ~] [c2@3 g1 ~ ~ bb1@2]>')],
        chain: [voice('Sub bass'), env('Long', 0.01, 0.6, 0.7, 0.15)],
        clips: [{ name: 'Sub', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'ambient-drone',
    name: 'Ambient Drone',
    bpm: 70,
    tracks: [
      {
        key: 'pad', name: 'Warm Drone', color: '#93c5fd', orbit: 1, gain: 0.55,
        sources: [chords('Slow Changes', '<D^7 Bm7 Em9 A7sus>/2', 'gm_pad_warm', { voicingMode: 'above' })],
        chain: [lpf('Breathe', 1600, 1, { mods: { cutoff: sine(32, 700, 2600) } }), reverb('Endless', 0.7, 9)],
        clips: [{ name: 'Drift', start: 0, length: 8 }],
      },
      {
        key: 'choir', name: 'Choir', color: '#f0abfc', orbit: 2, gain: 1, pan: 0.38,
        sources: [notes('Voices', '<[f#4 a4] [d4 f#4] [g4 b4] [a4 g4]>/2', 'gm_choir_aahs')],
        chain: [env('Fade In', 1.2, 1, 0.8, 1.5), reverb('Cathedral', 0.6, 8)],
        clips: [{ name: 'Aahs', start: 0, length: 8 }],
      },
      {
        key: 'bells', name: 'Glass Bells', color: '#fef08a', orbit: 3, gain: 0.6, pan: 0.62,
        sources: [notes('Melody', '<[a4@3 c#5 f#5@4] [~ ~ e5 d5 a4@4] [b4@3 d5 f#5@4] [~ ~ g5 f#5 d5@4]>', 'gm_celesta')],
        chain: [fx('groove', 'Random Gaps', { reverse: false, palindrome: false, juxRev: false, degrade: 0.15 }), delay('Echoes', 0.45, '1/8.', 0.6), reverb('Space', 0.6, 8)],
        clips: [{ name: 'Sparkle', start: 4, length: 4 }],
      },
      {
        key: 'sub', name: 'Deep Root', color: '#60a5fa', orbit: 4, gain: 0.6,
        sources: [notes('Roots', '<d2 b1 e2 a1>/2')],
        chain: [voice('Sub bass'), env('Tide', 0.8, 1, 0.8, 1)],
        clips: [{ name: 'Roots', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'big-beat',
    name: 'Big Beat Breaks',
    bpm: 130,
    tracks: [
      {
        key: 'break', name: 'Funky Break', color: '#f97316', orbit: 1, gain: 0.15,
        sources: [
          drums('Kick & Snare', '<[bd ~ bd ~ sd ~ ~ ~ ~ ~ bd bd sd ~ ~ ~] [bd ~ bd ~ sd ~ ~ ~ ~ ~ bd ~ ~ ~ sd ~]>', 'AkaiXR10'),
          [drums('Ghost Snare', '~ ~ ~ ~ ~ ~ ~ sd ~ sd ~ ~ ~ ~ ~ sd', 'AkaiXR10'), accent('Ghosts', '.3')],
          [drums('Hats', 'hh*8, <~ ~ ~ [~ ~ ~ oh]>', 'AkaiXR10'), accent('Hat Accents', '[.7 .4]*4')],
        ],
        chain: [drive('Smash', 0.3), fx('color', 'Compress', { vowel: '', shape: 0, coarse: 0, tremolo: 0, tremoloDepth: 0.5, compressor: true })],
        clips: [
          { name: 'Break', start: 0, length: 6 },
          fill('Stutter', 'bd ~ bd ~ sd ~ ~ ~ ~ ~ bd bd sd ~ ~ ~, hh*8', 'bd ~ bd ~ sd ~ [sd sd] ~ bd*2 sd*2 bd*4 sd*4'),
        ],
      },
      {
        key: 'bass', name: 'Fuzz Bass', color: '#facc15', orbit: 2, gain: 0.23,
        sources: [notes('Riff', '<[e1 ~ e1 g1 ~ a1 ~ e1 e1 ~ b1 ~ a1 g1 ~ d1] [e1 ~ e1 g1 ~ a1 ~ e1 d2 ~ b1 ~ a1 b1 g1 ~]>', 'sawtooth')],
        chain: [lpf('Acid', 700, 8, { envDepth: 3 }), fx('shaper', 'Fuzz', { shaperDrive: 2.5, shaperType: 'asym', shaperLevel: 0.6 })],
        clips: [{ name: 'Riff', start: 0, length: 8 }],
      },
      {
        key: 'lead', name: 'Talk Box', color: '#4ade80', orbit: 3, gain: 0.64, pan: 0.58,
        sources: [notes('Hook', '<[e4 ~ g4 ~ a4 b4 ~ a4] [g4 ~ e4 ~ d4 e4 ~ ~] [e4 ~ g4 ~ a4 b4 ~ d5] [b4 ~ a4 g4 ~ e4 ~ ~]>', 'square')],
        chain: [fx('color', 'Vowel', { vowel: '<a e o i>', shape: 0.3, coarse: 0, tremolo: 0, tremoloDepth: 0.5, compressor: false }), delay('Echo', 0.25, '1/8', 0.4)],
        clips: [{ name: 'Hook', start: 4, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'minimal-techno',
    name: 'Minimal Techno',
    bpm: 128,
    tracks: [
      {
        key: 'kick', name: 'Kick', color: '#e5e7eb', orbit: 1, gain: 0.4,
        sources: [drums('Four to the Floor', 'bd*4', 'YamahaRY30')],
        chain: [duck('Pump the Bass', 4, 0.8, 0.12)],
        clips: [{ name: 'Kick', start: 0, length: 6 }, fill('Pickup', 'bd*4', 'bd bd bd [~ ~ bd bd]')],
      },
      {
        key: 'perc', name: 'Click Perc', color: '#fb923c', orbit: 2, gain: 0.48, pan: 0.55,
        sources: [
          [drums('Rims', 'rim', 'YamahaRY30'), fx('euclid', 'Euclid 5/16', { pulses: 5, steps: 16, rotation: 3 }), accent('Rim Level', '.6 .4')],
          [drums('Hats', '[~ hh]*4, hh*16, ~ cp ~ cp', 'YamahaRY30'), accent('Hat Groove', '[.3 .2 .6 .25]*4')],
        ],
        chain: [delay('Short Echo', 0.15, '1/16', 0.3)],
        clips: [{ name: 'Clicks', start: 0, length: 8 }],
      },
      {
        key: 'bleep', name: 'Bleeps', color: '#22c55e', orbit: 3, gain: 0.8, pan: 0.42,
        sources: [notes('Bleep Seq', '<[g4 ~ ~ bb4 ~ ~ g4 ~ ~ d5 ~ ~ f4 ~ ~ ~] [g4 ~ ~ bb4 ~ ~ g4 ~ ~ f5 ~ d5 ~ ~ c5 ~]>')],
        chain: [voice('Pluck bell', { fmh: 2.01 }), env('Blip', 0.001, 0.1, 0, 0.05), delay('Dub', 0.35, '1/8.', 0.5)],
        clips: [{ name: 'Bleeps', start: 2, length: 6 }],
      },
      {
        key: 'bass', name: 'Rolling Bass', color: '#3b82f6', orbit: 4, gain: 0.95,
        sources: [notes('16ths', '<[~ g1 g1 g2 ~ g1 g1 g1 ~ g1 bb1 g1 ~ g1 f1 g1] [~ g1 g1 g2 ~ g1 g1 g1 ~ d2 bb1 g1 ~ f1 f1 f#1]>', 'sawtooth')],
        chain: [lpf('Squelch', 500, 8, { ftype: '24db', mods: { cutoff: sine(4, 350, 1300) } }), env('Tight', 0.003, 0.12, 0.3, 0.05)],
        clips: [{ name: 'Roll', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'uk-garage',
    name: 'UK Garage 2-Step',
    bpm: 132,
    tracks: [
      {
        key: 'drums', name: '2-Step Drums', color: '#06b6d4', orbit: 1, gain: 0.4,
        sources: [
          [drums('Kick', '<[bd ~ ~ ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~] [bd ~ ~ ~ ~ ~ ~ bd ~ ~ bd ~ ~ ~ ~ ~]>', 'RolandTR909'), duck('Pump the Chords', 2, 0.4, 0.15)],
          drums('Clap', '~ cp ~ cp', 'RolandTR909'),
          [drums('Shuffle Hats', 'hh*8, [~ oh]*4', 'RolandTR909'), accent('Hat Groove', '[.35 .6]*4')],
        ],
        chain: [swing('Garage Swing', 0.25)],
        clips: [{ name: '2-Step', start: 0, length: 8 }],
      },
      {
        key: 'keys', name: 'Garage Keys', color: '#f43f5e', orbit: 2, gain: 0.7,
        sources: [chords('Garage Chords', '<Fm9 Fm9 Db^7 Eb6>', 'gm_epiano2')],
        chain: [struct('Stab Rhythm', '<[~ x ~ ~ x ~ ~ ~] [~ ~ x ~ ~ ~ x ~]>'), lpf('Warm', 2600), delay('Echo', 0.2, '1/8.', 0.3), reverb('Club', 0.25, 2)],
        clips: [{ name: 'Stabs', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Deep Sub', color: '#8b5cf6', orbit: 3, gain: 0.8,
        sources: [notes('Bass', '<[f1 ~ ~ f1 ~ ~ ab1@2] [f1 ~ ~ f1 ~ eb1@2 ~] [db2 ~ ~ db2 ~ ~ ab1@2] [eb2 ~ ~ eb2 ~ g1 bb1 ~]>')],
        chain: [voice('Sub bass'), env('Bounce', 0.005, 0.25, 0.7, 0.08), drive('Warm', 0.2)],
        clips: [{ name: 'Bass', start: 0, length: 8 }],
      },
      {
        key: 'lead', name: 'Bell Hook', color: '#facc15', orbit: 4, gain: 0.8, pan: 0.6,
        sources: [notes('Hook', '<[~ c5 ~ eb5 ~ ~ c5 ab4] [~ ~ ~ ~ ~ ~ ~ ~] [~ c5 ~ ab4 ~ ~ f4 ab4] [~ ~ ~ ~ ~ ~ ~ ~]>', 'gm_vibraphone')],
        chain: [delay('Echo', 0.3, '1/8.', 0.4), reverb('Club', 0.3, 2.5)],
        clips: [{ name: 'Hook', start: 4, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'afro-percussion',
    name: 'Afro Polyrhythms',
    bpm: 120,
    tracks: [
      {
        key: 'kick', name: 'Kick & Shaker', color: '#d97706', orbit: 1, gain: 0.36,
        sources: [drums('Kick', 'bd*4, ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ bd ~', 'RolandR8'), [drums('Shaker', 'sh*16', 'RolandR8'), accent('Shaker Groove', '[.9 .4 .6 .4]*4')]],
        chain: [swing('Push', 0.1)],
        clips: [{ name: 'Ground', start: 0, length: 8 }],
      },
      {
        key: 'toms', name: 'Talking Toms', color: '#b45309', orbit: 2, gain: 0.38, pan: 0.38,
        sources: [
          [drums('Call', '<[lt ~ ~ mt ~ ~ ht ~ ~ mt ~ ~ ht ht ~ ~] [lt ~ ~ mt ~ ~ ht ~ lt ~ mt ~ ht ~ mt lt]>', 'RolandTR626'), accent('Tom Accents', '.9 .6 .8 .7')],
          [drums('7 over 12', 'ht', 'RolandTR626'), fx('euclid', 'Euclid 7/12', { pulses: 7, steps: 12, rotation: 0 }), accent('Background', '.25')],
        ],
        chain: [reverb('Yard', 0.2, 1.5)],
        clips: [{ name: 'Toms', start: 0, length: 8 }],
      },
      {
        key: 'bell', name: 'Clave Bell', color: '#fde68a', orbit: 3, gain: 0.49, pan: 0.66,
        sources: [drums('3-2 Clave', 'cb ~ ~ cb ~ ~ cb ~ ~ ~ cb ~ cb ~ ~ ~', 'RolandR8')],
        chain: [delay('Echo', 0.15, '1/8', 0.3)],
        clips: [{ name: 'Clave', start: 2, length: 6 }],
      },
      {
        key: 'kalimba', name: 'Kalimba', color: '#10b981', orbit: 4, gain: 1.4,
        sources: [notes('Ostinato', '<[a4 ~ c5 e5 ~ a4 g4 ~ c5 ~ e5 g5 ~ e5 c5 ~] [f4 ~ a4 c5 ~ f4 e4 ~ g4 ~ b4 e5 ~ d5 b4 ~]>', 'gm_kalimba')],
        chain: [delay('Off-beat Echo', 0.25, '1/8.', 0.3), reverb('Open Air', 0.3, 3)],
        clips: [{ name: 'Ostinato', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Log Bass', color: '#7c3aed', orbit: 5, gain: 0.85,
        sources: [notes('Bass Line', '<[a1 ~ ~ a1 ~ ~ c2 ~ ~ ~ a1 ~ g1 ~ ~ ~] [f1 ~ ~ f1 ~ ~ a1 ~ ~ ~ e1 ~ e2 ~ g1 ~]>')],
        chain: [voice('Zap bass', { waveform: 'sine', penv: 12, pdecay: 0.04 }), env('Knock', 0.002, 0.25, 0.3, 0.08), drive('Wood', 0.3)],
        clips: [{ name: 'Bass', start: 2, length: 6 }],
      },
    ],
  }),

  buildProject({
    id: 'neo-soul',
    name: 'Neo Soul Session',
    bpm: 88,
    tracks: [
      {
        key: 'drums', name: 'Lazy Kit', color: '#fca5a5', orbit: 1, gain: 0.46,
        sources: [
          drums('Kick & Snare', '<[bd ~ ~ bd ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~] [bd ~ ~ bd ~ ~ ~ bd ~ ~ bd ~ ~ ~ ~ ~]>, ~ sd ~ sd', 'LinnLM2'),
          [drums('Rim Ghosts', '~ ~ ~ ~ ~ ~ rim ~ ~ rim ~ ~ ~ ~ ~ rim', 'LinnLM2'), accent('Ghosts', '.25')],
          [drums('Hats', 'hh*8, ~ ~ ~ ~ ~ ~ ~ oh', 'LinnLM2'), accent('Hat Accents', '[.5 .3]*4')],
        ],
        chain: [swing('Behind the Beat', 0.2), lpf('Soft', 6000)],
        clips: [{ name: 'Pocket', start: 0, length: 8 }],
      },
      {
        key: 'keys', name: 'Rhodes Voicings', color: '#c4b5fd', orbit: 2, gain: 0.9,
        sources: [chords('Soul Changes', '<Eb^9 Dm7 Gm9 C13>', 'gm_epiano1', { anchor: 'eb4' })],
        chain: [struct('Comping', '<[x@3 ~ ~ x ~ ~] [x@3 ~ x ~ x ~]>'), fx('gate', 'Soft Tremolo', { gateRate: 8, gateDepth: 0.3, gateShape: 'sine', gateSkew: 0.5 }), reverb('Room', 0.3, 2.5)],
        clips: [{ name: 'Changes', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Finger Bass', color: '#86efac', orbit: 3, gain: 1.62,
        sources: [notes('Bass Line', '<[eb2 ~ ~ eb2 ~ ~ g2 ~ ~ ~ bb2 ~ eb2 ~ ~ e2] [d2 ~ ~ d2 ~ ~ f2 ~ ~ ~ a2 ~ d2 ~ ~ f#1] [g1 ~ ~ g1 ~ ~ bb1 ~ ~ ~ d2 ~ g1 ~ ~ b1] [c2 ~ ~ c2 ~ ~ e2 ~ ~ ~ bb1 ~ c2 ~ d2 ~]>', 'gm_electric_bass_finger')],
        chain: [lpf('Warm', 1200)],
        clips: [{ name: 'Groove', start: 0, length: 8 }],
      },
      {
        key: 'sax', name: 'Sax Line', color: '#fdba74', orbit: 4, gain: 1.62, pan: 0.6,
        sources: [notes('Phrase', '<[~ ~ bb4 d5 ~ f5 d5 bb4] [c5@2 a4@2 f4@2 ~ ~] [~ ~ bb4 d5 ~ a5 g5 f5] [e5@2 d5 bb4@2 g4@2 ~]>', 'gm_alto_sax')],
        chain: [env('Breath', 0.03, 0.2, 0.8, 0.12), reverb('Plate', 0.35, 3)],
        clips: [{ name: 'Answer', start: 4, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'chiptune',
    name: 'Chiptune Quest',
    bpm: 150,
    tracks: [
      {
        key: 'noise', name: 'Noise Drums', color: '#f87171', orbit: 1, gain: 0.42,
        sources: [
          drums('8-bit Kit', '<[bd ~ ~ bd sd ~ ~ ~ bd ~ bd ~ sd ~ ~ ~] [bd ~ ~ bd sd ~ ~ bd ~ ~ bd ~ sd ~ sd sd]>', 'CasioRZ1'),
          [drums('8-bit Hats', 'hh*8', 'CasioRZ1'), accent('Hat Accents', '[.4 .7]*4')],
        ],
        chain: [drive('Bitcrush', 0, 5), fx('color', 'Lo-Res', { vowel: '', shape: 0, coarse: 5, tremolo: 0, tremoloDepth: 0.5, compressor: false })],
        clips: [{ name: 'Beat', start: 0, length: 6 }, fill('Roll', 'bd ~ ~ bd sd ~ ~ ~ bd ~ bd ~ sd ~ ~ ~, hh*8', 'bd ~ bd ~, ~ sd ~ sd*4, hh*8')],
      },
      {
        key: 'lead', name: 'Pulse Lead', color: '#60a5fa', orbit: 2, gain: 0.8, pan: 0.55,
        sources: [notes('Theme', '<[e5 ~ e5 g5 ~ e5 c5 d5] [e5 ~ c5 a4 ~ c5 e5 ~] [f5 ~ f5 a5 ~ g5 f5 e5] [d5 ~ g5 b5 ~ a5 g5 ~]>')],
        chain: [voice('Chiptune', { vib: 6, vibmod: 0.15 }), env('Blip', 0.001, 0.1, 0.5, 0.05), delay('Echo', 0.2, '1/8', 0.25)],
        clips: [
          { name: 'Theme', start: 0, length: 4 },
          { name: 'Answer', start: 4, length: 4, pattern: '<[g5 ~ g5 c6 ~ b5 g5 e5] [e5 ~ c5 a4 ~ c5 e5 a5] [f5 f5 f5 ~ a5 ~ c6 ~] [b5 ~ g5 a5 b5 ~ d6 ~]>' },
        ],
      },
      {
        key: 'bass', name: 'Triangle Bass', color: '#34d399', orbit: 3, gain: 0.85,
        sources: [notes('Bass Line', '<[c3 ~ c3 g2 ~ c3 e3 g2] [a2 ~ a2 e2 ~ a2 c3 e3] [f2 ~ f2 c3 ~ f2 a2 c3] [g2 ~ g2 d3 ~ g2 b2 d3]>', 'triangle')],
        chain: [env('Plucky', 0.001, 0.12, 0.6, 0.05)],
        clips: [{ name: 'Bass', start: 0, length: 8 }],
      },
      {
        key: 'arp', name: 'Arp Echo', color: '#fbbf24', orbit: 4, gain: 0.7, pan: 0.38,
        sources: [notes('Fast Arp', '<[c4 e4 g4 c5]*4 [a3 c4 e4 a4]*4 [f3 a3 c4 f4]*4 [g3 b3 d4 g4]*4>')],
        chain: [voice('Chiptune', { pw: 0.12 }), env('Tick', 0.001, 0.05, 0.1, 0.02), delay('Echo', 0.25, '1/8.', 0.35)],
        clips: [{ name: 'Arp', start: 4, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'roots-dub',
    name: 'Roots Dub',
    bpm: 75,
    tracks: [
      {
        key: 'drums', name: 'One Drop', color: '#16a34a', orbit: 1, gain: 0.48,
        sources: [
          drums('Drop', '~ ~ [bd,rim] ~, <~ ~ ~ [~ ~ ~ [~ rim rim]]>', 'RolandMT32'),
          [drums('Triplet Hats', '[hh ~ hh]*4, ~ ~ ~ [~ ~ oh]', 'RolandMT32'), accent('Hat Accents', '[.8 .4 .5]*4')],
        ],
        chain: [reverb('Spring', 0.25, 1.5)],
        clips: [{ name: 'One Drop', start: 0, length: 6 }, fill('Tom Fill', '~ ~ [bd,rim] ~, [hh ~ hh]*4', '~ ~ [bd,rim] [sd sd sd], [hh ~ hh]*3 ~')],
      },
      {
        key: 'skank', name: 'Guitar Skank', color: '#facc15', orbit: 2, gain: 1.33, pan: 0.6,
        sources: [chords('Skank Chords', '<Am Dm Am Em>', 'gm_electric_guitar_muted', { voicingMode: 'above' })],
        chain: [struct('Off-beats', '~ x ~ x'), hpf('Thin', 500), delay('Tape Echo', 0.35, '1/8.', 0.5)],
        clips: [{ name: 'Skank', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Dub Bass', color: '#dc2626', orbit: 3, gain: 1.06,
        sources: [notes('Bass Line', '<[a1@2 ~ c2 ~ e2 c2 a1] [d2@2 ~ f2 ~ a1 d2 ~] [a1@2 ~ c2 ~ e2 g2 e2] [e2@2 ~ b1 ~ g1 e1 ~]>')],
        chain: [voice('Sub bass', { fm: 0.5, fmh: 1 }), lpf('Deep', 500), env('Thump', 0.005, 0.4, 0.6, 0.12)],
        clips: [{ name: 'Bass', start: 0, length: 8 }],
      },
      {
        key: 'melodica', name: 'Melodica', color: '#38bdf8', orbit: 4, gain: 1.28, pan: 0.4,
        sources: [notes('Call', '<[e5@2 d5 c5 a4@3 ~] [~ ~ f5 e5 d5@3 ~] [g5@2 e5 d5 e5@3 ~] [~ b4 d5 b4 e4@3 ~]>', 'gm_harmonica')],
        chain: [delay('Echo Chamber', 0.4, '1/8.', 0.55), reverb('Dub Room', 0.4, 4, 5000)],
        clips: [{ name: 'Call', start: 4, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'industrial-ebm',
    name: 'Industrial EBM',
    bpm: 125,
    tracks: [
      {
        key: 'drums', name: 'Steel Drums', color: '#9ca3af', orbit: 1, gain: 0.12,
        sources: [
          drums('Snare', '~ sd ~ sd', 'RolandTR505'),
          [drums('Kick', 'bd*4, ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ ~ bd', 'RolandTR505'), duck('Pump the Bass', 2, 0.5, 0.1)],
          [drums('Metal', 'hh*8, <[~ ~ ~ cp ~ ~ cp ~] [~ ~ ~ cp ~ cp cp cp]>, cb(5,16)', 'RolandTR505'), accent('Metal Accents', '[.6 .35]*4')],
        ],
        chain: [drive('Distort', 0.35), fx('color', 'Metallic', { vowel: '', shape: 0, coarse: 2, tremolo: 0, tremoloDepth: 0.5, compressor: true })],
        clips: [{ name: 'March', start: 0, length: 6 }, fill('Machine Gun', 'bd*4, ~ sd ~ sd, hh*8', 'bd*4, ~ sd ~ sd*8')],
      },
      {
        key: 'bass', name: 'Sequencer Bass', color: '#ef4444', orbit: 2, gain: 0.22,
        sources: [notes('16th Seq', '<[e1 e1 e2 e1 e1 g1 e2 e1 e1 e1 e2 e1 b1 a1 g1 e2] [e1 e1 e2 e1 e1 g1 e2 e1 f1 f1 f2 f1 d1 d1 d2 f1]>', 'square')],
        chain: [
          lpf('Squelch', 700, 7, { envDepth: 2.5, mods: { cutoff: sine(8, 400, 1500) } }),
          env('Gate', 0.002, 0.09, 0.3, 0.03),
          fx('shaper', 'Grind', { shaperDrive: 2, shaperType: 'hard', shaperLevel: 0.6 }),
        ],
        clips: [{ name: 'Seq', start: 0, length: 8 }],
      },
      {
        key: 'stab', name: 'Hoover Hits', color: '#f59e0b', orbit: 3, gain: 0.62, pan: 0.6,
        sources: [notes('Hits', '<[[e3,b3]@3 ~ ~ [g3,d4]@3] [[f3,c4]@3 ~ ~ [d3,a3]@3]>')],
        chain: [voice('Hoover'), env('Stab', 0.01, 0.2, 0.5, 0.15), reverb('Factory', 0.35, 3)],
        clips: [{ name: 'Hits', start: 4, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'disco-funk',
    name: 'Disco Funk',
    bpm: 116,
    loopEnd: 16,
    sections: ['Intro', 'Groove', 'Breakdown', 'Finale'],
    tracks: [
      {
        key: 'drums', name: 'Disco Kit', color: '#f43f5e', orbit: 1, gain: 0.45,
        sources: [
          drums('Kick & Clap', 'bd*4, ~ cp ~ cp', 'LinnLM1'),
          [drums('Open Hats', '[~ oh]*4', 'LinnLM1'), accent('Open Level', '.5')],
          [drums('16th Hats', 'hh*16', 'LinnLM1'), accent('Hat Accents', '[.6 .25 .4 .25]*4')],
        ],
        chain: [],
        clips: [
          { name: 'Hats', start: 0, length: 4, pattern: 'bd*4, hh*8' },
          { name: 'Groove', start: 4, length: 4 },
          { name: 'Kick Only', start: 8, length: 4, pattern: 'bd*4' },
          { name: 'Finale', start: 12, length: 4 },
        ],
      },
      {
        key: 'bass', name: 'Octave Funk', color: '#fbbf24', orbit: 2, gain: 1.3,
        sources: [notes('Bass Line', '<[e2 e3 ~ e2 g2 ~ b2 d3] [a1 a2 ~ a1 c#2 ~ e2 g2] [d2 d3 ~ d2 f#2 ~ a2 c#3] [b1 b2 ~ b1 d#2 ~ f#2 a2]>', 'gm_electric_bass_finger')],
        chain: [lpf('Round', 2000)],
        clips: [{ name: 'Walk In', start: 0, length: 4 }, { name: 'Funk', start: 4, length: 4 }, { name: 'Finale', start: 12, length: 4 }],
      },
      {
        key: 'guitar', name: 'Chicken Scratch', color: '#34d399', orbit: 3, gain: 0.45, pan: 0.68,
        sources: [chords('Disco Changes', '<Em9 A13 D^9 B7>', 'gm_electric_guitar_clean', { voicingMode: 'above' })],
        chain: [struct('Scratch', '~ x x ~ x ~ x x'), hpf('Thin', 350)],
        clips: [{ name: 'Scratch', start: 4, length: 12 }],
      },
      {
        key: 'strings', name: 'Disco Strings', color: '#a78bfa', orbit: 4, gain: 0.55, pan: 0.36,
        sources: [chords('String Chords', '<Em9 A13 D^9 B7>', 'gm_string_ensemble_1', { voicingMode: 'above', anchor: 'c5' })],
        chain: [reverb('Hall', 0.4, 3)],
        clips: [{ name: 'Swell', start: 8, length: 8 }],
        automation: { lpf: [[8, 0.35], [12, 1]] },
      },
      {
        key: 'brass', name: 'Brass Hits', color: '#fb923c', orbit: 5, gain: 2,
        sources: [notes('Riff', '<[~ ~ ~ b4 ~ d5 e5 ~] [~ ~ ~ ~ c#5 ~ e5 ~] [~ ~ ~ a4 ~ c#5 d5 ~] [~ ~ d#5 ~ f#5 ~ b4 ~]>', 'gm_brass_section')],
        chain: [reverb('Room', 0.25, 1.5)],
        clips: [{ name: 'Hits', start: 12, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'reggaeton',
    name: 'Reggaeton Sunset',
    bpm: 94,
    loopEnd: 16,
    sections: ['Intro', 'Verse', 'Bridge', 'Chorus'],
    tracks: [
      {
        key: 'drums', name: 'Dembow', color: '#22d3ee', orbit: 1, gain: 0.48,
        sources: [
          [drums('Kick', 'bd*4', 'EmuDrumulator'), duck('Pump the Pad', 4, 0.6, 0.15)],
          drums('Dembow Snare', '~ ~ ~ sd ~ ~ sd ~ ~ ~ ~ sd ~ ~ sd ~', 'EmuDrumulator'),
          [drums('Hats', 'hh*8', 'EmuDrumulator'), accent('Hat Accents', '[.3 .55]*4')],
        ],
        chain: [],
        clips: [
          { name: 'Verse', start: 4, length: 4 },
          { name: 'Bridge', start: 8, length: 4, pattern: 'rim ~ ~ rim ~ ~ rim ~, hh*8' },
          { name: 'Chorus', start: 12, length: 4 },
        ],
      },
      {
        key: 'bass', name: 'Sub 808', color: '#a855f7', orbit: 2, gain: 1,
        sources: [notes('Bass Line', '<[a1@3 a1 ~ ~ a1@2] [f1@3 f1 ~ ~ f1@2] [c2@3 c2 ~ ~ c2@2] [g1@3 g1 ~ ~ b1@2]>')],
        chain: [voice('Sub bass', { penv: 12, pdecay: 0.04 }), env('Thump', 0.005, 0.5, 0.6, 0.1), drive('Warm', 0.3)],
        clips: [{ name: 'Verse', start: 4, length: 4 }, { name: 'Chorus', start: 12, length: 4 }],
      },
      {
        key: 'pluck', name: 'Marimba Hook', color: '#facc15', orbit: 3, gain: 2, pan: 0.58,
        sources: [notes('Hook', '<[a4 ~ c5 e5 ~ a4 ~ c5] [a4 ~ c5 f5 ~ a4 ~ c5] [g4 ~ c5 e5 ~ g4 ~ c5] [g4 ~ b4 d5 ~ e5 d5 b4]>', 'gm_marimba')],
        chain: [delay('Echo', 0.3, '1/8.', 0.35), reverb('Room', 0.25, 2)],
        clips: [{ name: 'Teaser', start: 0, length: 4 }, { name: 'Hook', start: 4, length: 4 }, { name: 'Chorus', start: 12, length: 4 }],
      },
      {
        key: 'pad', name: 'Sunset Pad', color: '#f472b6', orbit: 4, gain: 0.6, pan: 0.42,
        sources: [chords('Am F C G', '<Am F C G>', 'gm_pad_warm', { voicingMode: 'above' })],
        chain: [reverb('Hall', 0.4, 4)],
        clips: [{ name: 'Intro', start: 0, length: 4 }, { name: 'Lift', start: 8, length: 8 }],
        automation: { lpf: [[8, 0.35], [12, 1]] },
      },
    ],
  }),

  buildProject({
    id: 'amapiano',
    name: 'Amapiano Nights',
    bpm: 112,
    loopEnd: 16,
    sections: ['Shakers', 'Keys', 'Log Drum', 'Full'],
    tracks: [
      {
        key: 'drums', name: 'Shakers & Kick', color: '#d97706', orbit: 1, gain: 0.42,
        sources: [
          drums('Soft Kick', 'bd*4', 'RolandTR626'),
          [drums('Shaker', 'sh*16', 'RolandTR626'), accent('Shaker Groove', '[.7 .3 .5 .35]*4')],
          [drums('Rim', '~ ~ ~ rim ~ ~ rim ~ ~ ~ ~ rim ~ rim ~ ~', 'RolandTR626'), accent('Rim Level', '.6')],
        ],
        chain: [swing('Lilt', 0.1)],
        clips: [
          { name: 'Shakers', start: 0, length: 4, pattern: 'sh*16' },
          { name: 'Groove', start: 4, length: 12 },
        ],
      },
      {
        key: 'keys', name: 'Jazz Keys', color: '#c4b5fd', orbit: 2, gain: 0.75,
        sources: [chords('Changes', '<Fm9 Db^7 Ab^7 Eb7>', 'gm_epiano1')],
        chain: [struct('Comping', '<[x@3 ~ ~ x ~ ~] [~ x ~ ~ x@2 ~ ~]>'), reverb('Room', 0.35, 2.5)],
        clips: [{ name: 'Intro', start: 0, length: 4 }, { name: 'Keys', start: 4, length: 12 }],
        automation: { lpf: [[0, 0.4], [4, 1]] },
      },
      {
        key: 'log', name: 'Log Drum', color: '#10b981', orbit: 3, gain: 0.9,
        sources: [notes('Log Line', '<[~ ~ f2 ~ ~ f2 ~ ab2 ~ ~ f2 ~ c3 ~ ab2 ~] [~ ~ db2 ~ ~ db2 ~ f2 ~ ~ db2 ~ ab2 ~ f2 ~] [~ ~ ab1 ~ ~ ab1 ~ c2 ~ ~ ab1 ~ eb2 ~ c2 ~] [~ ~ eb2 ~ ~ eb2 ~ g2 ~ eb2 ~ bb2 ~ g2 f2 ~]>')],
        chain: [voice('Zap bass', { waveform: 'sine', penv: 14, pdecay: 0.05 }), env('Knock', 0.002, 0.3, 0.25, 0.08), drive('Wood', 0.6)],
        clips: [{ name: 'Log Drum', start: 8, length: 8 }],
      },
      {
        key: 'flute', name: 'Flute Call', color: '#38bdf8', orbit: 4, gain: 1.2, pan: 0.62,
        sources: [notes('Call', '<[c5@3 eb5 f5@4] [~ ~ ab5 f5 eb5@4] [c5@3 eb5 g5@4] [~ ~ bb5 g5 eb5@4]>', 'gm_flute')],
        chain: [delay('Echo', 0.3, '1/8.', 0.4), reverb('Air', 0.35, 3)],
        clips: [{ name: 'Call', start: 12, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'boom-bap',
    name: 'Boom Bap Cipher',
    bpm: 90,
    loopEnd: 16,
    sections: ['Intro', 'Verse', 'Hook', 'Verse 2'],
    tracks: [
      {
        key: 'drums', name: 'MPC Break', color: '#f59e0b', orbit: 1, gain: 0.34,
        sources: [
          drums('Kick & Snare', '<[bd ~ ~ ~ ~ ~ ~ bd ~ bd bd ~ ~ ~ ~ ~] [bd ~ bd ~ ~ ~ ~ bd ~ ~ bd ~ ~ ~ ~ ~]>, ~ sd ~ sd', 'AkaiMPC60'),
          [drums('Hats', 'hh*8', 'AkaiMPC60'), accent('Lazy Hats', '[.55 .3]*4')],
        ],
        chain: [swing('MPC Swing', 0.2), drive('Crunch', 0, 10)],
        clips: [
          { name: 'Verse', start: 4, length: 2 },
          fill('Fill', 'bd ~ ~ ~ ~ ~ ~ bd ~ bd bd ~ ~ ~ ~ ~, ~ sd ~ sd, hh*8', 'bd ~ ~ bd ~ ~ bd ~, ~ sd ~ [sd sd], hh*8'),
          { name: 'Verse 2', start: 8, length: 8 },
        ],
      },
      {
        key: 'sample', name: 'Vinyl Piano', color: '#a78bfa', orbit: 2, gain: 0.7, pan: 0.45,
        sources: [chords('Dusty Chords', '<Cm9 Fm9 Ab^7 G7b9>', 'gm_piano')],
        chain: [struct('Chops', '<[x ~ ~ x@3 ~ x] [x@3 ~ ~ x@2 ~]>'), lpf('Dusty', 1800), reverb('Room', 0.25, 1.5)],
        clips: [{ name: 'Loop', start: 0, length: 16 }],
      },
      {
        key: 'bass', name: 'Boom Bass', color: '#34d399', orbit: 3, gain: 0.9,
        sources: [notes('Bass Line', '<[c2@3 ~ ~ c2 eb2 g1] [f1@3 ~ ~ f1 ab1 c2] [ab1@3 ~ ~ ab1 c2 eb2] [g1@3 ~ ~ g1 b1 d2]>', 'gm_acoustic_bass')],
        chain: [lpf('Round', 800)],
        clips: [{ name: 'Bass', start: 4, length: 12 }],
      },
      {
        key: 'vibes', name: 'Vibes Hook', color: '#67e8f9', orbit: 4, gain: 0.8, pan: 0.6,
        sources: [notes('Hook', '<[g4 ~ eb5 d5 ~ c5 ~ ~] [ab4 ~ eb5 ~ c5 ~ ~ ~] [g4 ~ eb5 d5 ~ c5 ~ eb5] [d5@3 b4 ~ g4 ~ ~]>', 'gm_vibraphone')],
        chain: [delay('Echo', 0.25, '1/4', 0.35), reverb('Plate', 0.3, 2)],
        clips: [{ name: 'Hook', start: 8, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'psytrance',
    name: 'Psytrance Ascent',
    bpm: 142,
    loopEnd: 16,
    sections: ['Kick & Bass', 'Acid', 'Break', 'Drop'],
    tracks: [
      {
        key: 'kick', name: 'Psy Kick', color: '#e5e7eb', orbit: 1, gain: 0.55,
        sources: [
          [drums('Kick', 'bd*4', 'RolandR8'), duck('Pump the Pad', 4, 0.7, 0.15)],
          drums('Off Hats', '[~ hh]*4', 'RolandR8'),
        ],
        chain: [],
        clips: [
          { name: 'Drive', start: 0, length: 8 },
          { name: 'Roll Up', start: 11, length: 1, pattern: 'sd*16' },
          { name: 'Drop', start: 12, length: 4 },
        ],
      },
      {
        key: 'bass', name: 'Rolling Triplets', color: '#3b82f6', orbit: 2, gain: 1.3,
        sources: [notes('Rolling', '<[~ e1 e1 e1]*4 [~ e1 e1 e1]*4 [~ e1 e1 e1]*4 [~ f1 f1 f1]*4>', 'sawtooth')],
        chain: [lpf('Tight Low', 500, 4, { envDepth: 2, ftype: '24db' }), env('Short', 0.002, 0.09, 0.2, 0.02)],
        clips: [{ name: 'Roll', start: 0, length: 8 }, { name: 'Drop', start: 12, length: 4 }],
      },
      {
        key: 'acid', name: 'Acid Riser', color: '#22c55e', orbit: 3, gain: 1.3, pan: 0.6,
        sources: [notes('Phrygian Arp', '<[e3 f3 b3 e4 f4 e4 b3 f3]*2 [e3 g3 b3 e4 g4 e4 b3 g3]*2 [e3 a3 c4 e4 a4 e4 c4 a3]*2 [f3 a3 c4 f4 a4 f4 c4 a3]*2>', 'sawtooth')],
        chain: [lpf('Squelch', 900, 10, { ftype: 'ladder', envDepth: 2, mods: { cutoff: sine(8, 500, 2800) } }), env('Pluck', 0.002, 0.1, 0.1, 0.05), delay('Dotted', 0.3, '1/8.', 0.45)],
        clips: [{ name: 'Acid', start: 4, length: 4 }, { name: 'Drop', start: 12, length: 4 }],
      },
      {
        key: 'pad', name: 'Sky Pad', color: '#c084fc', orbit: 4, gain: 0.45, pan: 0.4,
        sources: [chords('Phrygian', '<Em Em Am F>', '', { voicingMode: 'above', anchor: 'c4' })],
        chain: [voice('Wide pad'), env('Swell', 0.4, 0.5, 0.8, 0.6), reverb('Vast', 0.5, 6)],
        clips: [{ name: 'Break', start: 8, length: 8 }],
        automation: { lpf: [[8, 0.3], [12, 0.9]] },
      },
    ],
  }),
];
