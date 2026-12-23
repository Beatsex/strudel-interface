import type {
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
  /** Source modules; more than one are layered through a Stack module. */
  sources: ModuleSpec[];
  /** Modules in series after the sources, ending at the track output. */
  chain: ModuleSpec[];
  clips: ClipSpec[];
}

interface ProjectSpec {
  id: string;
  name: string;
  bpm: number;
  beatsPerCycle?: number;
  totalBars?: number;
  loopEnd?: number;
  tracks: TrackSpec[];
}

const COLUMN = 270;
const ROW = 190;

/** Lay out a track's modules left to right (sources stacked in the first column) and wire them in series. */
function buildTrack(projectKey: string, spec: TrackSpec): Track {
  const prefix = `n_${projectKey}_${spec.key}`;
  const nodes: PatchNode[] = [];
  const edges: PatchEdge[] = [];
  const connect = (source: string, target: string) =>
    edges.push({ id: `e_${projectKey}_${spec.key}_${edges.length + 1}`, source, target });

  const sourceTop = 40;
  const midY = sourceTop + ((spec.sources.length - 1) * ROW) / 2;
  const sourceIds = spec.sources.map((m, i) => {
    const id = `${prefix}_src${i + 1}`;
    nodes.push({ id, type: m.type, label: m.label, position: { x: 40, y: sourceTop + i * ROW }, params: { ...m.params } });
    return id;
  });

  let column = 1;
  let previous = sourceIds[0];
  if (sourceIds.length > 1) {
    const stackId = `${prefix}_stack`;
    nodes.push({ id: stackId, type: 'stack', label: 'Layer', position: { x: 40 + COLUMN, y: midY }, params: {} });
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
const delay = (label: string, amount: number, time: number, feedback: number): ModuleSpec => ({
  type: 'delay',
  label,
  params: { amount, time, feedback },
});
const reverb = (label: string, amount: number, size: number): ModuleSpec => ({ type: 'reverb', label, params: { amount, size } });
const drive = (label: string, distort: number, crush = 0, phaser = 0): ModuleSpec => ({
  type: 'drive',
  label,
  params: { distort, crush, phaser },
});
const voice = (label: string, params: NodeParamValues): ModuleSpec => ({ type: 'synthVoice', label, params });
const variation = (label: string, params: NodeParamValues): ModuleSpec => ({
  type: 'variation',
  label,
  params: { offShift: 0, offInterval: 12, ply: 1, iter: 1, swing: 0, condition: 'none', conditionN: 4, action: 'rev', ...params },
});
const duck = (label: string, duckTarget: number, duckDepth = 0.8, duckAttack = 0.15): ModuleSpec => ({
  type: 'duck',
  label,
  params: { duckTarget, duckDepth, duckAttack },
});
const sine = (rate: number, min: number, max: number) => ({ shape: 'sine' as const, rate, min, max });

/** Fifteen genre starters, each a full arrangement of three to five tracks. */
export const LIBRARY_PRESETS: ProjectDocument[] = [
  buildProject({
    id: 'lofi-study',
    name: 'Lo-Fi Study Beat',
    bpm: 82,
    tracks: [
      {
        key: 'drums', name: 'Dusty Drums', color: '#f59e0b', orbit: 1, gain: 0.85,
        sources: [drums('Kick & Snare', 'bd ~ ~ bd, ~ sd ~ sd'), drums('Hats', 'hh*8', 'AkaiLinn')],
        chain: [variation('Lazy Swing', { swing: 0.18 }), drive('Tape Crush', 0, 8), lpf('Muffle', 5200)],
        clips: [
          { name: 'Head Nod', start: 0, length: 6 },
          { name: 'Turnaround', start: 6, length: 2, pattern: 'bd ~ bd bd, ~ sd ~ [sd sd], hh*8' },
        ],
      },
      {
        key: 'keys', name: 'Rhodes Chords', color: '#a78bfa', orbit: 2, gain: 0.7,
        sources: [chords('Jazz Changes', '<Dm9 G13 C^9 A7b9>', 'gm_epiano1')],
        chain: [lpf('Warm Tone', 2400), delay('Slapback', 0.2, 0.375, 0.3), reverb('Room', 0.3, 2)],
        clips: [{ name: 'ii-V-I', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Upright Bass', color: '#34d399', orbit: 3, gain: 0.8,
        sources: [notes('Root Walk', '<d2 g1 c2 a1>@3 ~', 'gm_acoustic_bass')],
        chain: [lpf('Round', 900)],
        clips: [{ name: 'Roots', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'deep-house',
    name: 'Deep House Night',
    bpm: 122,
    tracks: [
      {
        key: 'kick', name: '909 Kick', color: '#e5e7eb', orbit: 5, gain: 0.9,
        sources: [drums('Kick', 'bd*4', 'RolandTR909')],
        chain: [duck('Pump Bass', 3, 0.8, 0.1)],
        clips: [{ name: 'Kick', start: 0, length: 8 }],
      },
      {
        key: 'drums', name: '909 Groove', color: '#22d3ee', orbit: 1, gain: 0.9,
        sources: [drums('Clap', '~ cp ~ cp', 'RolandTR909'), drums('Hats', '[~ oh]*4, hh*16', 'RolandTR909')],
        chain: [variation('Shuffle', { swing: 0.08 })],
        clips: [
          { name: 'Build', start: 0, length: 2, pattern: 'hh*8' },
          { name: 'Groove', start: 2, length: 6 },
        ],
      },
      {
        key: 'stabs', name: 'Chord Stabs', color: '#f472b6', orbit: 2, gain: 0.65,
        sources: [chords('Minor 9ths', '<Am9 Dm9 Em9 Am9>', 'gm_epiano2')],
        chain: [
          { type: 'structMask', label: 'Off-beat Stabs', params: { structPattern: '~ x ~ x ~ x ~ [x x]', maskPattern: '' } },
          lpf('Sweep', 1800, 4, { mods: { cutoff: sine(8, 800, 3200) } }),
          delay('Dub Echo', 0.3, 0.375, 0.45),
        ],
        clips: [{ name: 'Stabs', start: 2, length: 6 }],
      },
      {
        key: 'bass', name: 'Deep Bass', color: '#818cf8', orbit: 3, gain: 0.8,
        sources: [notes('Off-beat Bass', '<[~ a1]*4 [~ d2]*4 [~ e2]*4 [~ a1 ~ a1 ~ g1 ~ e1]>')],
        chain: [voice('Sub', { waveform: 'sine', detune: 0, fm: 0.6, fmh: 1 }), env('Pluck', 0.005, 0.25, 0.3, 0.1)],
        clips: [{ name: 'Bassline', start: 0, length: 8 }],
      },
      {
        key: 'pad', name: 'Air Pad', color: '#94a3b8', orbit: 4, gain: 0.45, pan: 0.4,
        sources: [chords('Long Chords', '<Am9 Dm9 Em9 Am9>', 'gm_pad_warm', { voicingMode: 'above' })],
        chain: [hpf('Thin', 400), reverb('Hall', 0.55, 5)],
        clips: [{ name: 'Wash', start: 4, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'drum-and-bass',
    name: 'Liquid Drum & Bass',
    bpm: 174,
    loopEnd: 8,
    tracks: [
      {
        key: 'break', name: 'Two-Step Break', color: '#fb7185', orbit: 1, gain: 0.9,
        sources: [drums('Break', 'bd ~ ~ ~ sd ~ ~ bd ~ ~ bd ~ sd ~ ~ ~'), drums('Shaker', 'hh*8, ~ ~ ~ ~ ~ ~ ~ oh', 'RolandTR909')],
        chain: [drive('Glue', 0.08), hpf('Clean Lows', 60)],
        clips: [
          { name: 'Intro Hats', start: 0, length: 2, pattern: 'hh*8' },
          { name: 'Roller', start: 2, length: 6 },
        ],
      },
      {
        key: 'reese', name: 'Reese Bass', color: '#38bdf8', orbit: 2, gain: 0.75,
        sources: [notes('Bass Line', '<f1 f1 db1 [eb1 c1]>')],
        chain: [
          voice('Detuned Saws', { waveform: 'supersaw', detune: 0.4, unison: 5, spread: 0.3 }),
          lpf('Wobble', 500, 6, { mods: { cutoff: sine(2, 250, 1400) } }),
          drive('Grit', 0.25),
        ],
        clips: [{ name: 'Reese', start: 2, length: 6 }],
      },
      {
        key: 'pad', name: 'Liquid Pad', color: '#c084fc', orbit: 3, gain: 0.5,
        sources: [chords('Soul Chords', '<Fm9 Db^7 Bbm9 C7b9>', 'gm_string_ensemble_1', { voicingMode: 'above' })],
        chain: [env('Swell', 0.6, 0.5, 0.8, 1.2), reverb('Big Hall', 0.6, 6)],
        clips: [{ name: 'Strings', start: 0, length: 8 }],
      },
      {
        key: 'keys', name: 'Rhodes Lick', color: '#fbbf24', orbit: 4, gain: 0.5, pan: 0.65,
        sources: [notes('Lick', '~ c5 ab4 f4 ~ eb5 c5 ~', 'gm_epiano1')],
        chain: [delay('Ping', 0.35, 0.1875, 0.5), reverb('Room', 0.3, 2)],
        clips: [{ name: 'Lick', start: 4, length: 4 }],
      },
    ],
  }),

  buildProject({
    id: 'trap-808',
    name: 'Trap 808',
    bpm: 140,
    tracks: [
      {
        key: 'drums', name: '808 Kit', color: '#ef4444', orbit: 1, gain: 0.85,
        sources: [drums('Kick & Clap', 'bd ~ ~ bd ~ ~ bd ~, ~ ~ cp ~', 'RolandTR808')],
        chain: [drive('Punch', 0.1)],
        clips: [{ name: 'Bounce', start: 0, length: 8 }],
      },
      {
        key: 'hats', name: 'Hat Rolls', color: '#fde047', orbit: 2, gain: 0.55, pan: 0.6,
        sources: [drums('Hats', 'hh*8 [hh*3] hh*2 [hh*6]', 'RolandTR808')],
        chain: [variation('Rolls', { condition: 'sometimes', action: 'ply2' }), hpf('Crisp', 3000)],
        clips: [{ name: 'Rolls', start: 0, length: 8 }],
      },
      {
        key: 'sub', name: '808 Sub', color: '#a855f7', orbit: 3, gain: 0.85,
        sources: [notes('Slides', '<c2 ~ ~ c2 ~ eb2 ~ ~ g1 ~ ~ ~ bb1 ~ ~ ~>')],
        chain: [voice('Sub Sine', { waveform: 'sine', detune: 0, fm: 0.3, fmh: 1 }), env('Boom', 0.005, 0.8, 0.6, 0.4), drive('Saturate', 0.3)],
        clips: [{ name: 'Sub', start: 0, length: 8 }],
      },
      {
        key: 'bells', name: 'Dark Bells', color: '#67e8f9', orbit: 4, gain: 0.5, pan: 0.4,
        sources: [notes('Melody', '<[c5 ~ g4 ~ eb5 ~ d5 ~] [c5 ~ g4 ~ ab4 ~ g4 ~]>', 'gm_music_box')],
        chain: [reverb('Dark Room', 0.45, 4), delay('Triplet', 0.25, 0.286, 0.35)],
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
        key: 'drums', name: 'Linn Beat', color: '#f472b6', orbit: 1, gain: 0.85,
        sources: [drums('Beat', 'bd ~ ~ ~ sd ~ ~ ~, hh*8', 'LinnDrum')],
        chain: [reverb('Gated Room', 0.25, 1.5)],
        clips: [{ name: 'Drive', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Octave Bass', color: '#22d3ee', orbit: 2, gain: 0.75,
        sources: [notes('Eighths', '<[a1 a2]*4 [f1 f2]*4 [c2 c3]*4 [g1 g2]*4>')],
        chain: [voice('Square', { waveform: 'square', detune: 0, fm: 0 }), lpf('Tone', 1100, 3), env('Short', 0.005, 0.15, 0.4, 0.05)],
        clips: [{ name: 'Pulse', start: 0, length: 8 }],
      },
      {
        key: 'arp', name: 'Neon Arp', color: '#e879f9', orbit: 3, gain: 0.5, pan: 0.6,
        sources: [notes('Arpeggio', '<[a3 c4 e4 a4]*2 [f3 a3 c4 f4]*2 [c4 e4 g4 c5]*2 [g3 b3 d4 g4]*2>')],
        chain: [voice('Fat Lead', { waveform: 'supersaw', detune: 0.12, unison: 5, spread: 0.5 }), lpf('Glow', 2600, 2), delay('Dotted', 0.35, 0.45, 0.45)],
        clips: [{ name: 'Arp', start: 2, length: 6 }],
      },
      {
        key: 'pad', name: 'Strings', color: '#818cf8', orbit: 4, gain: 0.45, pan: 0.4,
        sources: [chords('Am F C G', '<Am F C G>', 'gm_synth_strings_1', { voicingMode: 'above' })],
        chain: [reverb('Hall', 0.5, 5)],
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
        key: 'drums', name: 'Kick & Hats', color: '#64748b', orbit: 1, gain: 0.85,
        sources: [drums('Kick', 'bd*4', 'RolandTR909'), drums('Hats', '[~ hh]*4, ~ ~ ~ ~ ~ ~ ~ [~ rim]', 'RolandTR909')],
        chain: [lpf('Dark', 7000)],
        clips: [{ name: 'Pulse', start: 0, length: 8 }],
      },
      {
        key: 'chord', name: 'Dub Chord', color: '#2dd4bf', orbit: 2, gain: 0.6,
        sources: [chords('Minor 7th', '<Cm7 Cm7 Bbm7 Cm7>', 'sawtooth')],
        chain: [
          { type: 'structMask', label: 'Stab Rhythm', params: { structPattern: '~ ~ x ~ ~ x ~ ~', maskPattern: '' } },
          lpf('Fog', 900, 3, { mods: { cutoff: sine(16, 500, 2000) } }),
          env('Stab', 0.005, 0.2, 0.1, 0.3),
          delay('Echo Chamber', 0.55, 0.375, 0.7),
          reverb('Cavern', 0.5, 7),
        ],
        clips: [{ name: 'Chords', start: 0, length: 8 }],
      },
      {
        key: 'sub', name: 'Sub Line', color: '#0ea5e9', orbit: 3, gain: 0.75,
        sources: [notes('Root', '<c2 c2 bb1 c2>')],
        chain: [voice('Sine', { waveform: 'sine', detune: 0, fm: 0 }), env('Long', 0.01, 0.6, 0.6, 0.3)],
        clips: [{ name: 'Sub', start: 2, length: 6 }],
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
        chain: [lpf('Breathe', 1600, 1, { mods: { cutoff: sine(32, 700, 2600) } }), reverb('Endless', 0.75, 9)],
        clips: [{ name: 'Drift', start: 0, length: 8 }],
      },
      {
        key: 'choir', name: 'Choir', color: '#f0abfc', orbit: 2, gain: 0.4, pan: 0.35,
        sources: [notes('Voices', '<[d4,a4] [d4,b4] [e4,b4] [e4,a4]>/2', 'gm_choir_aahs')],
        chain: [env('Fade In', 1.5, 1, 0.8, 2), reverb('Cathedral', 0.7, 8)],
        clips: [{ name: 'Aahs', start: 2, length: 6 }],
      },
      {
        key: 'bells', name: 'Glass Bells', color: '#fef08a', orbit: 3, gain: 0.4, pan: 0.65,
        sources: [notes('Scattered', 'd5 ~ f#5 a5 ~ e5 ~ ~ b5 ~ c#6 ~', 'gm_celesta')],
        chain: [
          { type: 'groove', label: 'Random Gaps', params: { reverse: false, palindrome: false, juxRev: false, degrade: 0.55 } },
          delay('Echoes', 0.5, 0.75, 0.65),
          reverb('Space', 0.6, 8),
        ],
        clips: [{ name: 'Sparkle', start: 1, length: 7 }],
      },
    ],
  }),

  buildProject({
    id: 'big-beat',
    name: 'Big Beat Breaks',
    bpm: 130,
    tracks: [
      {
        key: 'break', name: 'Funky Break', color: '#f97316', orbit: 1, gain: 0.9,
        sources: [drums('Break', 'bd ~ [~ bd] ~ sd ~ [~ bd] bd ~ bd [~ sd] ~ sd ~ [~ sd] ~, hh*8')],
        chain: [drive('Smash', 0.35, 0, 0), { type: 'color', label: 'Compress', params: { vowel: '', shape: 0, coarse: 0, tremolo: 0, tremoloDepth: 0.5, compressor: true } }],
        clips: [
          { name: 'Break', start: 0, length: 6 },
          { name: 'Stutter', start: 6, length: 2, pattern: 'bd*4 sd*4 bd*8 sd*8' },
        ],
      },
      {
        key: 'bass', name: 'Fuzz Bass', color: '#facc15', orbit: 2, gain: 0.7,
        sources: [notes('Riff', 'e1 ~ e1 g1 ~ e1 a1 [g1 e1]')],
        chain: [voice('Saw', { waveform: 'sawtooth', detune: 0, fm: 0 }), lpf('Acid', 700, 8, { envDepth: 3 }), drive('Fuzz', 0.5)],
        clips: [{ name: 'Riff', start: 0, length: 8 }],
      },
      {
        key: 'lead', name: 'Talk Box', color: '#4ade80', orbit: 3, gain: 0.5, pan: 0.6,
        sources: [notes('Hook', '<[e3 ~ g3 ~ a3 ~ b3 a3] [e3 ~ d3 ~ e3 ~ ~ ~]>')],
        chain: [
          voice('Square Lead', { waveform: 'square', detune: 0, fm: 0 }),
          { type: 'color', label: 'Vowel', params: { vowel: '<a e o i>', shape: 0.3, coarse: 0, tremolo: 0, tremoloDepth: 0.5, compressor: false } },
          delay('Echo', 0.25, 0.23, 0.4),
        ],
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
        key: 'kick', name: 'Kick', color: '#e5e7eb', orbit: 1, gain: 0.9,
        sources: [drums('Four to the Floor', 'bd*4', 'RolandTR909')],
        chain: [duck('Sidechain', 4, 0.75, 0.1)],
        clips: [{ name: 'Kick', start: 0, length: 8 }],
      },
      {
        key: 'perc', name: 'Click Perc', color: '#fb923c', orbit: 2, gain: 0.6, pan: 0.55,
        sources: [drums('Rims', 'rim', 'RolandTR909'), drums('Hats', '[~ hh]*4', 'RolandTR909')],
        chain: [{ type: 'euclid', label: 'Euclid 5/16', params: { pulses: 5, steps: 16, rotation: 3 } }, delay('Short Echo', 0.2, 0.125, 0.3)],
        clips: [{ name: 'Clicks', start: 0, length: 8 }],
      },
      {
        key: 'bleep', name: 'Bleeps', color: '#22c55e', orbit: 3, gain: 0.45, pan: 0.4,
        sources: [notes('Bleep Seq', 'g4 ~ bb4 g4 ~ d5 ~ g4 f4 ~ g4 ~ ~ c5 ~ ~')],
        chain: [
          voice('FM Blip', { waveform: 'sine', detune: 0, fm: 4, fmh: 2.01 }),
          env('Blip', 0.001, 0.08, 0, 0.05),
          { type: 'groove', label: 'Sparse', params: { reverse: false, palindrome: false, juxRev: false, degrade: 0.35 } },
          delay('Dub', 0.35, 0.1875, 0.55),
        ],
        clips: [{ name: 'Bleeps', start: 2, length: 6 }],
      },
      {
        key: 'bass', name: 'Rolling Bass', color: '#3b82f6', orbit: 4, gain: 0.7,
        sources: [notes('16ths', '[~ g1 g1 g1]*4')],
        chain: [voice('Saw', { waveform: 'sawtooth', detune: 0, fm: 0 }), lpf('Squelch', 400, 10, { mods: { cutoff: sine(4, 250, 1100) } }), env('Tight', 0.003, 0.1, 0.1, 0.05)],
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
        key: 'drums', name: '2-Step Drums', color: '#06b6d4', orbit: 1, gain: 0.85,
        sources: [drums('Skippy Kick', 'bd ~ ~ ~ ~ ~ [~ bd] ~ ~ bd ~ ~ ~ ~ ~ ~, ~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~', 'RolandTR909'), drums('Shuffle Hats', '[~ hh]*8, ~ ~ oh ~', 'RolandTR909')],
        chain: [variation('Garage Swing', { swing: 0.22 })],
        clips: [{ name: '2-Step', start: 0, length: 8 }],
      },
      {
        key: 'organ', name: 'Organ Stabs', color: '#f43f5e', orbit: 2, gain: 0.55,
        sources: [chords('Garage Chords', '<Fm9 Fm9 Db^7 Eb6>', 'gm_drawbar_organ')],
        chain: [
          { type: 'structMask', label: 'Stab Rhythm', params: { structPattern: 'x ~ ~ x ~ ~ x ~', maskPattern: '' } },
          env('Short', 0.005, 0.18, 0.2, 0.1),
          reverb('Club', 0.25, 2.5),
        ],
        clips: [{ name: 'Stabs', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Wobble Sub', color: '#8b5cf6', orbit: 3, gain: 0.8,
        sources: [notes('Bass', '<[f1 ~ ~ f1 ~ ~ ab1 ~] [f1 ~ ~ f1 ~ eb1 ~ ~] [db1 ~ ~ db1 ~ ~ eb1 ~] [eb1 ~ ~ eb1 ~ ~ c2 ~]>')],
        chain: [voice('Sine + FM', { waveform: 'sine', detune: 0, fm: 1.2, fmh: 1 }), lpf('Round', 600), env('Bounce', 0.005, 0.3, 0.4, 0.1)],
        clips: [{ name: 'Bass', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'afro-percussion',
    name: 'Afro Polyrhythms',
    bpm: 120,
    tracks: [
      {
        key: 'kick', name: 'Kick & Shaker', color: '#d97706', orbit: 1, gain: 0.85,
        sources: [drums('Kick', 'bd*4'), drums('Shaker', 'sh*16')],
        chain: [variation('Push', { swing: 0.1 })],
        clips: [{ name: 'Ground', start: 0, length: 8 }],
      },
      {
        key: 'toms', name: 'Talking Toms', color: '#b45309', orbit: 2, gain: 0.6, pan: 0.35,
        sources: [drums('Toms', '<lt mt ht mt>*8', 'AkaiLinn')],
        chain: [{ type: 'euclid', label: 'Euclid 7/12', params: { pulses: 7, steps: 12, rotation: 0 } }],
        clips: [{ name: 'Toms', start: 0, length: 8 }],
      },
      {
        key: 'bell', name: 'Cowbell', color: '#fde68a', orbit: 3, gain: 0.45, pan: 0.7,
        sources: [drums('Bell', 'cb', 'RolandTR808')],
        chain: [{ type: 'euclid', label: 'Euclid 5/8', params: { pulses: 5, steps: 8, rotation: 1 } }, delay('Echo', 0.2, 0.25, 0.3)],
        clips: [{ name: 'Clave', start: 2, length: 6 }],
      },
      {
        key: 'kalimba', name: 'Kalimba', color: '#10b981', orbit: 4, gain: 0.5,
        sources: [notes('Ostinato', 'a4 c5 e5 a4 g4 c5 e5 g4 f4 a4 c5 f4 e4 g4 b4 e4', 'gm_kalimba')],
        chain: [variation('Echo Off-beat', { offShift: 0.125, offInterval: 12 }), reverb('Open Air', 0.35, 3)],
        clips: [{ name: 'Ostinato', start: 0, length: 8 }],
      },
    ],
  }),

  buildProject({
    id: 'neo-soul',
    name: 'Neo Soul Session',
    bpm: 88,
    tracks: [
      {
        key: 'drums', name: 'Lazy Kit', color: '#fca5a5', orbit: 1, gain: 0.8,
        sources: [drums('Kick & Rim', 'bd ~ ~ [~ bd] ~ ~ bd ~, ~ ~ rim ~ ~ ~ rim ~'), drums('Ride', 'rd*8')],
        chain: [variation('Behind the Beat', { swing: 0.2 }), lpf('Soft', 6000)],
        clips: [{ name: 'Pocket', start: 0, length: 8 }],
      },
      {
        key: 'keys', name: 'Rhodes Voicings', color: '#c4b5fd', orbit: 2, gain: 0.6,
        sources: [chords('Soul Changes', '<Eb^9 Dm7 Gm9 C13>', 'gm_epiano1', { anchor: 'eb4' })],
        chain: [
          { type: 'structMask', label: 'Comping', params: { structPattern: 'x@3 ~ ~ x ~ ~', maskPattern: '' } },
          { type: 'color', label: 'Tremolo', params: { vowel: '', shape: 0, coarse: 0, tremolo: 3, tremoloDepth: 0.3, compressor: false } },
          reverb('Room', 0.3, 2.5),
        ],
        clips: [{ name: 'Changes', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Finger Bass', color: '#86efac', orbit: 3, gain: 0.75,
        sources: [notes('Walking', '<[eb2 ~ g2 bb2] [d2 ~ f2 a2] [g1 ~ bb1 d2] [c2 ~ e2 g2]>', 'gm_electric_bass_finger')],
        chain: [lpf('Warm', 1200)],
        clips: [{ name: 'Walk', start: 0, length: 8 }],
      },
      {
        key: 'sax', name: 'Sax Line', color: '#fdba74', orbit: 4, gain: 0.45, pan: 0.62,
        sources: [notes('Phrase', '<[~ bb4 g4 f4] [eb4 ~ ~ ~] [~ d5 bb4 g4] [f4 ~ ~ ~]>', 'gm_alto_sax')],
        chain: [reverb('Plate', 0.35, 3)],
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
        key: 'noise', name: 'Noise Drums', color: '#f87171', orbit: 1, gain: 0.75,
        sources: [drums('8-bit Kit', 'bd ~ hh bd sd ~ hh ~, ~ ~ ~ ~ ~ ~ ~ hh')],
        chain: [drive('Bitcrush', 0, 4), { type: 'color', label: 'Lo-Res', params: { vowel: '', shape: 0, coarse: 6, tremolo: 0, tremoloDepth: 0.5, compressor: false } }],
        clips: [{ name: 'Beat', start: 0, length: 8 }],
      },
      {
        key: 'lead', name: 'Square Lead', color: '#60a5fa', orbit: 2, gain: 0.45, pan: 0.55,
        sources: [notes('Theme', '<[c5 e5 g5 c6 b5 g5 e5 g5] [a4 c5 e5 a5 g5 e5 c5 e5] [f4 a4 c5 f5 e5 c5 a4 c5] [g4 b4 d5 g5 f5 d5 b4 d5]>')],
        chain: [voice('Pulse', { waveform: 'square', detune: 0, fm: 0 }), env('Blip', 0.001, 0.1, 0.5, 0.05), drive('8-bit', 0, 6)],
        clips: [
          { name: 'Theme', start: 0, length: 6 },
          { name: 'Fanfare', start: 6, length: 2, pattern: '[c5 c5 c5 g5]*2' },
        ],
      },
      {
        key: 'bass', name: 'Triangle Bass', color: '#34d399', orbit: 3, gain: 0.65,
        sources: [notes('Roots', '<[c3 c3 g2 c3]*2 [a2 a2 e2 a2]*2 [f2 f2 c3 f2]*2 [g2 g2 d3 g2]*2>')],
        chain: [voice('Triangle', { waveform: 'triangle', detune: 0, fm: 0 }), env('Plucky', 0.001, 0.12, 0.4, 0.05)],
        clips: [{ name: 'Bass', start: 0, length: 8 }],
      },
      {
        key: 'arp', name: 'Arp Echo', color: '#fbbf24', orbit: 4, gain: 0.3, pan: 0.35,
        sources: [notes('Fast Arp', '<[c4 e4 g4]*4 [a3 c4 e4]*4 [f3 a3 c4]*4 [g3 b3 d4]*4>')],
        chain: [voice('Square', { waveform: 'square', detune: 0, fm: 0 }), env('Tick', 0.001, 0.05, 0, 0.02), delay('Echo', 0.3, 0.2, 0.35)],
        clips: [{ name: 'Arp', start: 2, length: 6 }],
      },
    ],
  }),

  buildProject({
    id: 'roots-dub',
    name: 'Roots Dub',
    bpm: 75,
    tracks: [
      {
        key: 'drums', name: 'One Drop', color: '#16a34a', orbit: 1, gain: 0.85,
        sources: [drums('Drop', '~ ~ [bd,rim] ~'), drums('Hats', '[hh hh hh]*4', 'LinnDrum')],
        chain: [reverb('Spring', 0.3, 2)],
        clips: [{ name: 'One Drop', start: 0, length: 8 }],
      },
      {
        key: 'skank', name: 'Guitar Skank', color: '#facc15', orbit: 2, gain: 0.55, pan: 0.62,
        sources: [chords('Skank Chords', '<Am Dm Am Em>', 'gm_electric_guitar_muted', { voicingMode: 'above' })],
        chain: [
          { type: 'structMask', label: 'Off-beats', params: { structPattern: '~ x ~ x', maskPattern: '' } },
          hpf('Thin', 500),
          delay('Tape Echo', 0.45, 0.6, 0.6),
        ],
        clips: [{ name: 'Skank', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Dub Bass', color: '#dc2626', orbit: 3, gain: 0.85,
        sources: [notes('Bassline', '<[a1 ~ ~ c2 ~ e2 ~ ~] [d2 ~ ~ f2 ~ a1 ~ ~] [a1 ~ ~ c2 ~ e2 ~ g2] [e2 ~ ~ g1 ~ b1 ~ ~]>')],
        chain: [voice('Round Sine', { waveform: 'sine', detune: 0, fm: 0.5, fmh: 1 }), lpf('Deep', 500), env('Thump', 0.005, 0.4, 0.5, 0.2)],
        clips: [{ name: 'Bass', start: 0, length: 8 }],
      },
      {
        key: 'melodica', name: 'Melodica', color: '#38bdf8', orbit: 4, gain: 0.4, pan: 0.38,
        sources: [notes('Call', '<[e5 ~ d5 c5 a4 ~ ~ ~] ~ [g5 ~ e5 d5 e5 ~ ~ ~] ~>', 'gm_harmonica')],
        chain: [delay('Echo Chamber', 0.5, 0.4, 0.65), reverb('Dub Room', 0.5, 5)],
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
        key: 'drums', name: 'Steel Drums', color: '#9ca3af', orbit: 1, gain: 0.85,
        sources: [drums('Kick & Snare', 'bd*4, ~ sd ~ sd', 'RolandTR707'), drums('Metal', '~ cp ~ cp ~ cp [cp cp] ~, cb*8', 'RolandTR707')],
        chain: [drive('Distort', 0.45, 0, 0), { type: 'color', label: 'Metallic', params: { vowel: '', shape: 0.2, coarse: 3, tremolo: 0, tremoloDepth: 0.5, compressor: true } }],
        clips: [{ name: 'March', start: 0, length: 8 }],
      },
      {
        key: 'bass', name: 'Sequencer Bass', color: '#ef4444', orbit: 2, gain: 0.7,
        sources: [notes('16th Seq', '<[e1 e2 e1 e1 e2 e1 g1 e2]*2 [d1 d2 d1 d1 d2 d1 f1 d2]*2>')],
        chain: [
          voice('Square', { waveform: 'square', detune: 0, fm: 0 }),
          lpf('Squelch', 700, 7, { envDepth: 2.5, mods: { cutoff: sine(8, 400, 1500) } }),
          env('Gate', 0.002, 0.09, 0.2, 0.03),
          drive('Grind', 0.3),
        ],
        clips: [{ name: 'Seq', start: 0, length: 8 }],
      },
      {
        key: 'stab', name: 'Brass Stab', color: '#f59e0b', orbit: 3, gain: 0.45, pan: 0.6,
        sources: [notes('Hits', '<[e3,g3,b3] ~ ~ [d3,f3,a3] ~ ~ ~ ~>', 'gm_synth_brass_1')],
        chain: [drive('Crunch', 0.2, 10), reverb('Factory', 0.4, 4)],
        clips: [{ name: 'Hits', start: 2, length: 6 }],
      },
    ],
  }),
];
