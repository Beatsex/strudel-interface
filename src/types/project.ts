export type NodeCategory = 'source' | 'combine' | 'transform' | 'fx' | 'output';

export type PatchNodeType =
  | 'notePattern'
  | 'drumPattern'
  | 'synthVoice'
  | 'rawCode'
  | 'stack'
  | 'speed'
  | 'euclid'
  | 'scale'
  | 'groove'
  | 'rawChain'
  | 'filter'
  | 'envelope'
  | 'delay'
  | 'reverb'
  | 'drive'
  | 'trackOut';

export interface NodeParamValues {
  // notePattern / drumPattern
  pattern?: string;
  synth?: string;
  bank?: string;
  // synthVoice
  waveform?: string;
  detune?: number;
  fm?: number;
  fmh?: number;
  // rawCode / rawChain
  code?: string;
  chain?: string;
  // speed
  speedMode?: 'fast' | 'slow';
  factor?: number;
  // euclid
  pulses?: number;
  steps?: number;
  rotation?: number;
  // scale
  root?: string;
  scaleMode?: string;
  transpose?: number;
  // groove
  reverse?: boolean;
  palindrome?: boolean;
  juxRev?: boolean;
  degrade?: number;
  // filter
  filterType?: 'lpf' | 'hpf' | 'bpf';
  cutoff?: number;
  resonance?: number;
  envDepth?: number;
  // envelope
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  // delay
  amount?: number;
  time?: number;
  feedback?: number;
  // reverb
  size?: number;
  // drive
  distort?: number;
  crush?: number;
  phaser?: number;
}

export interface PatchNode {
  id: string;
  type: PatchNodeType;
  label: string;
  position: { x: number; y: number };
  bypassed?: boolean;
  params: NodeParamValues;
}

export interface PatchEdge {
  id: string;
  source: string;
  target: string;
}

export type ClipMode = 'track' | 'pattern' | 'grid' | 'code';

export type GridKind = 'drums' | 'melodic';

export interface DrumLane {
  id: string;
  sound: string;
  steps: number[];
}

export interface MelodicNote {
  id: string;
  pitch: string;
  step: number;
  length: number;
}

export interface ClipGrid {
  kind: GridKind;
  bars: 1 | 2 | 4;
  stepsPerBar: 8 | 16;
  drumLanes: DrumLane[];
  notes: MelodicNote[];
}

export const DEFAULT_DRUM_SOUNDS = ['sbd', 'sd', 'cp', 'hh', 'oh'] as const;

export function createDefaultGrid(kind: GridKind): ClipGrid {
  return {
    kind,
    bars: 1,
    stepsPerBar: 16,
    drumLanes: DEFAULT_DRUM_SOUNDS.map((sound, idx) => ({
      id: `lane_${idx}_${sound}`,
      sound,
      steps: [],
    })),
    notes: [],
  };
}

export function detectTrackGridKind(track: Pick<Track, 'nodes'>): GridKind {
  const hasDrum = track.nodes.some((n) => n.type === 'drumPattern');
  const hasNote = track.nodes.some((n) => n.type === 'notePattern' || n.type === 'synthVoice');
  if (hasDrum && !hasNote) return 'drums';
  if (hasNote) return 'melodic';
  return 'drums';
}

export interface TimelineClip {
  id: string;
  name: string;
  startBar: number;
  lengthBars: number;
  mode: ClipMode;
  patternOverride: string;
  rawCode: string;
  grid?: ClipGrid;
}

export interface TrackMixer {
  gain: number; // 0 .. 1.5
  pan: number; // 0 .. 1 (0.5 = center)
  muted: boolean;
  solo: boolean;
}

export interface Track {
  id: string;
  name: string;
  color: string;
  orbit: number;
  mixer: TrackMixer;
  nodes: PatchNode[];
  edges: PatchEdge[];
  clips: TimelineClip[];
}

export type CustomSampleSource =
  | {
      id: string;
      kind: 'url';
      url: string;
    }
  | {
      id: string;
      kind: 'file';
      name: string;
      fileName: string;
      blobUrl: string;
    };

export function sanitizeSampleName(raw: string): string {
  const stem = raw.replace(/\.[^/.]+$/, '');
  const clean = stem
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!clean) return 'sample';
  return /^[0-9]/.test(clean) ? `s_${clean}` : clean;
}

export interface ProjectDocument {
  id: string;
  name: string;
  bpm: number;
  beatsPerCycle: number;
  totalBars: number;
  loopStart: number;
  loopEnd: number;
  loopEnabled: boolean;
  tracks: Track[];
  customSamples?: CustomSampleSource[];
}

/**
 * Trust-boundary validation for user-imported project JSON files.
 */
export function isValidProjectDocument(value: unknown): value is ProjectDocument {
  if (!value || typeof value !== 'object') return false;
  const doc = value as Record<string, unknown>;
  if (
    typeof doc.id !== 'string' ||
    typeof doc.name !== 'string' ||
    typeof doc.bpm !== 'number' ||
    !Number.isFinite(doc.bpm) ||
    typeof doc.beatsPerCycle !== 'number' ||
    typeof doc.totalBars !== 'number' ||
    typeof doc.loopStart !== 'number' ||
    typeof doc.loopEnd !== 'number' ||
    typeof doc.loopEnabled !== 'boolean' ||
    !Array.isArray(doc.tracks) ||
    doc.tracks.length === 0
  ) {
    return false;
  }

  if (doc.customSamples !== undefined && !Array.isArray(doc.customSamples)) {
    return false;
  }

  return doc.tracks.every((item) => {
    if (!item || typeof item !== 'object') return false;
    const t = item as Record<string, unknown>;
    const m = t.mixer as Record<string, unknown> | undefined;
    return (
      typeof t.id === 'string' &&
      typeof t.name === 'string' &&
      typeof t.color === 'string' &&
      typeof t.orbit === 'number' &&
      Boolean(m && typeof m === 'object') &&
      typeof m?.gain === 'number' &&
      typeof m?.pan === 'number' &&
      typeof m?.muted === 'boolean' &&
      typeof m?.solo === 'boolean' &&
      Array.isArray(t.nodes) &&
      Array.isArray(t.edges) &&
      Array.isArray(t.clips)
    );
  });
}

export interface NodeTemplate {
  type: PatchNodeType;
  category: NodeCategory;
  label: string;
  shortDesc: string;
  hasInput: boolean;
  multiInput?: boolean;
  hasOutput: boolean;
  defaultParams: NodeParamValues;
}

export const NODE_TEMPLATES: Record<PatchNodeType, NodeTemplate> = {
  notePattern: {
    type: 'notePattern',
    category: 'source',
    label: 'Note Pattern',
    shortDesc: 'Melodic mini-notation notes',
    hasInput: false,
    hasOutput: true,
    defaultParams: { pattern: 'c3 eb3 g3 bb3', synth: 'sawtooth' },
  },
  drumPattern: {
    type: 'drumPattern',
    category: 'source',
    label: 'Drum / Sample',
    shortDesc: 'Rhythmic drum & sample pattern',
    hasInput: false,
    hasOutput: true,
    defaultParams: { pattern: 'bd ~ sd ~', bank: 'RolandTR909' },
  },
  synthVoice: {
    type: 'synthVoice',
    category: 'source',
    label: 'Synth Voice',
    shortDesc: 'Oscillator, unison detune & FM',
    hasInput: true,
    hasOutput: true,
    defaultParams: { waveform: 'supersaw', detune: 0.15, fm: 0, fmh: 2 },
  },
  rawCode: {
    type: 'rawCode',
    category: 'source',
    label: 'Raw Strudel Code',
    shortDesc: 'Custom Strudel pattern expression',
    hasInput: false,
    hasOutput: true,
    defaultParams: { code: 'note("c3 e3 g3 b3").s("triangle")' },
  },
  stack: {
    type: 'stack',
    category: 'combine',
    label: 'Stack Layer',
    shortDesc: 'Layer multiple patterns in parallel',
    hasInput: true,
    multiInput: true,
    hasOutput: true,
    defaultParams: {},
  },
  speed: {
    type: 'speed',
    category: 'transform',
    label: 'Speed',
    shortDesc: 'Time stretch via .fast() / .slow()',
    hasInput: true,
    hasOutput: true,
    defaultParams: { speedMode: 'fast', factor: 2 },
  },
  euclid: {
    type: 'euclid',
    category: 'transform',
    label: 'Euclidean',
    shortDesc: 'Distribute pulses across steps',
    hasInput: true,
    hasOutput: true,
    defaultParams: { pulses: 5, steps: 8, rotation: 0 },
  },
  scale: {
    type: 'scale',
    category: 'transform',
    label: 'Scale / Transpose',
    shortDesc: 'Quantize degrees to scale & shift',
    hasInput: true,
    hasOutput: true,
    defaultParams: { root: 'C', scaleMode: 'minor', transpose: 0 },
  },
  groove: {
    type: 'groove',
    category: 'transform',
    label: 'Groove / Mutate',
    shortDesc: 'Reverse, palindrome, jux & degrade',
    hasInput: true,
    hasOutput: true,
    defaultParams: { reverse: false, palindrome: false, juxRev: false, degrade: 0 },
  },
  rawChain: {
    type: 'rawChain',
    category: 'transform',
    label: 'Raw Transform',
    shortDesc: 'Append custom Strudel method chain',
    hasInput: true,
    hasOutput: true,
    defaultParams: { chain: 'sometimes(add(note(12)))' },
  },
  filter: {
    type: 'filter',
    category: 'fx',
    label: 'Filter',
    shortDesc: 'LPF / HPF / BPF + resonance & env',
    hasInput: true,
    hasOutput: true,
    defaultParams: { filterType: 'lpf', cutoff: 1400, resonance: 3, envDepth: 0 },
  },
  envelope: {
    type: 'envelope',
    category: 'fx',
    label: 'ADSR Envelope',
    shortDesc: 'Amplitude attack, decay, sustain, release',
    hasInput: true,
    hasOutput: true,
    defaultParams: { attack: 0.01, decay: 0.2, sustain: 0.5, release: 0.2 },
  },
  delay: {
    type: 'delay',
    category: 'fx',
    label: 'Delay',
    shortDesc: 'Stereo echo send, time & feedback',
    hasInput: true,
    hasOutput: true,
    defaultParams: { amount: 0.35, time: 0.25, feedback: 0.45 },
  },
  reverb: {
    type: 'reverb',
    category: 'fx',
    label: 'Reverb',
    shortDesc: 'Convolution room send & size',
    hasInput: true,
    hasOutput: true,
    defaultParams: { amount: 0.3, size: 2.5 },
  },
  drive: {
    type: 'drive',
    category: 'fx',
    label: 'Drive / Lo-Fi',
    shortDesc: 'Distortion, bitcrush & phaser',
    hasInput: true,
    hasOutput: true,
    defaultParams: { distort: 0.2, crush: 0, phaser: 0 },
  },
  trackOut: {
    type: 'trackOut',
    category: 'output',
    label: 'Track Out',
    shortDesc: 'Routes signal to track mixer & orbit',
    hasInput: true,
    hasOutput: false,
    defaultParams: {},
  },
};

export const TRACK_COLORS = [
  '#f59e0b', // warm amber
  '#38bdf8', // steel sky
  '#34d399', // sage mint
  '#fb923c', // tangerine coral
  '#eab308', // brass gold
  '#f43f5e', // signal rose
  '#2dd4bf', // studio teal
  '#d97706', // ochre
];
