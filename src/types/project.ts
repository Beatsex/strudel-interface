export type NodeCategory = 'source' | 'combine' | 'transform' | 'fx' | 'mod' | 'output';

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
  | 'chordPattern'
  | 'variation'
  | 'structMask'
  | 'timeWindow'
  | 'sampler'
  | 'color'
  | 'duck'
  | 'ott'
  | 'phaser'
  | 'gate'
  | 'shaper'
  | 'wobble'
  | 'transient'
  | 'pitchShift'
  | 'djFilter'
  | 'lfo'
  | 'modEnv'
  | 'chorus'
  | 'flanger'
  | 'compressor'
  | 'stereo'
  | 'level'
  | 'pitchMotion'
  | 'fmStack'
  | 'wavetable'
  | 'zzfx'
  | 'rhythm'
  | 'trackOut';

/** Continuous Strudel signals usable as LFO shapes; all run 0..1 before `.range()`. */
export const LFO_SHAPES = ['sine', 'cosine', 'saw', 'isaw', 'tri', 'square', 'perlin', 'rand'] as const;
export type LfoShape = (typeof LFO_SHAPES)[number];

/** Waveforms of superdough's audio-rate modulators (`.tremoloshape`, `.lpshape`). */
export const MOD_SHAPES = ['square', 'saw', 'ramp', 'tri', 'sine'] as const;
export type ModShape = (typeof MOD_SHAPES)[number];

/** Waveshaping curves of `.distorttype`. */
export const SHAPER_TYPES = ['soft', 'hard', 'cubic', 'diode', 'asym', 'fold', 'sinefold', 'chebyshev', 'scurve'] as const;
export type ShaperType = (typeof SHAPER_TYPES)[number];

/** Shapes of the LFO module. `random` and `drift` exist only as patterns, so they are read once per note. */
export const LFO_NODE_SHAPES = ['sine', 'tri', 'ramp', 'saw', 'square', 'random', 'drift'] as const;
export type LfoNodeShape = (typeof LFO_NODE_SHAPES)[number];

/** Sweeps per cycle for the lengths the LFO module offers. */
export const LFO_SYNCS = { '8 bars': 1 / 8, '4 bars': 1 / 4, '2 bars': 1 / 2, '1 bar': 1, '1/2': 2, '1/4': 4, '1/4T': 6, '1/8': 8, '1/8T': 12, '1/16': 16, '1/32': 32 } as const;
export type LfoSync = 'free' | keyof typeof LFO_SYNCS;

/** What the Stereo and Rhythm FX modules do to their copy or part. */
export const COPY_ACTIONS = ['rev', 'fast2', 'octave', 'ply2'] as const;
export type CopyAction = (typeof COPY_ACTIONS)[number];

export const FM_WAVES = ['sine', 'triangle', 'square', 'sawtooth'] as const;
export const WARP_MODES = ['none', 'asym', 'mirror', 'bendp', 'bendm', 'bendmp', 'sync', 'quant', 'fold', 'pwm', 'orbit', 'spin', 'chaos', 'primes', 'binary', 'brownian', 'reciprocal', 'wormhole', 'logistic', 'sigmoid', 'fractal', 'flip'] as const;

/** Tempo-synced echo lengths in cycles. */
export const DELAY_SYNCS = { '1/32': 1 / 32, '1/16': 1 / 16, '1/8T': 1 / 12, '1/8': 1 / 8, '1/4T': 1 / 6, '1/8.': 3 / 16, '1/4': 1 / 4, '1/4.': 3 / 8, '1/2': 1 / 2 } as const;
export type DelaySync = 'free' | keyof typeof DELAY_SYNCS;

/** LFO modulation attached to one numeric knob: `<shape>.slow(rate).range(min, max)`. */
export interface ParamMod {
  shape: LfoShape;
  /** Length of one LFO period in cycles. */
  rate: number;
  min: number;
  max: number;
  /** Step the LFO into this many values per cycle (`.segment(n)`); left out = read once per event. */
  seg?: number;
}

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
  unison?: number;
  spread?: number;
  /** Additive harmonic amplitudes, space separated, e.g. "1 0.5 0.33 0.25". */
  partials?: string;
  /** Vibrato rate in Hz and depth in semitones (`.vib`, `.vibmod`). */
  vib?: number;
  vibmod?: number;
  /** Pitch envelope: start offset in semitones and glide time in seconds (`.penv`, `.pdecay`). */
  penv?: number;
  pdecay?: number;
  /** FM envelope: how fast the FM amount falls and where it settles (`.fmdecay`, `.fmsustain`). */
  fmdecay?: number;
  fmsustain?: number;
  /** White noise mixed into the oscillator, 0..1 (`.noise`). */
  noise?: number;
  /** Pulse waveform: width 0..1, PWM rate in Hz and depth (`.pw`, `.pwrate`, `.pwsweep`). */
  pw?: number;
  pwrate?: number;
  pwsweep?: number;
  /** Which built-in bytebeat formula plays (`.n`), 0..14. */
  beat?: number;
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
  /** Analog-style ladder model for the low-pass (`.ftype('ladder')`). */
  ladder?: boolean;
  /** Low-pass model (`.ftype()`); takes over from `ladder` when set. */
  ftype?: '12db' | 'ladder' | '24db';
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
  /** Echo length as a note value that follows the tempo; `time` counts when it is 'free' or unset. */
  delaySync?: DelaySync;
  /** 'repeats' plays each echo as a note of its own (`.echoWith()`), which is what the four values below need. */
  delayMode?: 'send' | 'repeats';
  repeats?: number;
  /** How far the echoes jump left and right, 0..1. */
  pingPong?: number;
  /** How much darker each echo is than the one before, 0..1. */
  echoDark?: number;
  /** Semitones each echo is higher than the one before. */
  echoPitch?: number;
  // reverb
  size?: number;
  /** Darkens the tail: low-pass in Hz (`.roomlp`); 15000 is superdough's own default. */
  damp?: number;
  /** Low-pass in Hz the tail has reached at its end (`.roomdim`); 1000 is superdough's own default. */
  dampEnd?: number;
  /** Seconds the tail takes to swell up (`.roomfade`); 0.1 is superdough's own default. */
  swell?: number;
  /** Sound that shapes the room in place of the computed tail (`.ir`), and which part of it, how fast and which way. */
  irSound?: string;
  irBegin?: number;
  irSpeed?: number;
  irReverse?: boolean;
  // drive
  distort?: number;
  crush?: number;
  phaser?: number;
  // scale
  scaleSteps?: number;
  // chordPattern
  progression?: string;
  chordOutput?: 'voicing' | 'root';
  anchor?: string;
  voicingMode?: 'below' | 'above' | 'duck' | 'root';
  rootOctave?: number;
  // variation
  offShift?: number;
  offInterval?: number;
  ply?: number;
  iter?: number;
  swing?: number;
  condition?: 'none' | 'every' | 'sometimes' | 'often' | 'rarely';
  conditionN?: number;
  action?: 'rev' | 'fast2' | 'octave' | 'ply2' | 'jux';
  // timeWindow
  zoomStart?: number;
  zoomEnd?: number;
  fastGap?: number;
  ribbonOffset?: number;
  ribbonCycles?: number;
  segments?: number;
  // structMask
  structPattern?: string;
  maskPattern?: string;
  // sampler
  begin?: number;
  end?: number;
  speed?: number;
  cutGroup?: number;
  loop?: boolean;
  chop?: number;
  sliceCount?: number;
  slicePattern?: string;
  // color
  vowel?: string;
  shape?: number;
  coarse?: number;
  tremolo?: number;
  tremoloDepth?: number;
  compressor?: boolean;
  // duck
  duckTarget?: number;
  duckDepth?: number;
  duckAttack?: number;
  // ott
  ottDepth?: number;
  ottTime?: number;
  // phaser
  phaserRate?: number;
  phaserDepth?: number;
  phaserCenter?: number;
  phaserSweep?: number;
  // gate: rate in pulses per cycle
  gateRate?: number;
  gateDepth?: number;
  gateShape?: ModShape;
  gateSkew?: number;
  // shaper
  shaperDrive?: number;
  shaperType?: ShaperType;
  shaperLevel?: number;
  // wobble: rate in sweeps per cycle
  wobbleCutoff?: number;
  wobbleResonance?: number;
  wobbleRate?: number;
  wobbleDepth?: number;
  wobbleShape?: ModShape;
  // transient
  transAttack?: number;
  transSustain?: number;
  // pitchShift, in semitones
  shift?: number;
  // djFilter: below 0.5 low-pass, above high-pass
  djf?: number;
  // filter: its own envelope, which needs envDepth; anchor 0 rises from the cutoff, 1 falls to it
  fltAttack?: number;
  fltDecay?: number;
  fltSustain?: number;
  fltRelease?: number;
  fltAnchor?: number;
  fltDrive?: number;
  wobbleFilter?: 'lpf' | 'hpf' | 'bpf';
  gatePhase?: number;
  duckOnset?: number;
  reverbDry?: number;
  loopBegin?: number;
  loopEnd?: number;
  striate?: number;
  sliceMode?: 'slice' | 'splice';
  sampleFit?: 'off' | 'note' | '1' | '2' | '4';
  // chorus and flanger, times in seconds
  chorusMix?: number;
  chorusRate?: number;
  chorusDepth?: number;
  chorusTime?: number;
  flangeMix?: number;
  flangeRate?: number;
  flangeDepth?: number;
  flangeTime?: number;
  flangeFeedback?: number;
  // compressor
  compThreshold?: number;
  compRatio?: number;
  compKnee?: number;
  compAttack?: number;
  compRelease?: number;
  compGain?: number;
  // stereo
  panPos?: number;
  juxAmount?: number;
  juxAction?: CopyAction;
  // level
  noteLength?: number;
  levelVelocity?: number;
  levelPost?: number;
  // pitchMotion
  pmAmount?: number;
  pmAttack?: number;
  pmDecay?: number;
  pmSustain?: number;
  pmRelease?: number;
  pmCurve?: 'linear' | 'exponential';
  pmVibRate?: number;
  pmVibDepth?: number;
  // fmStack
  op1Amount?: number;
  op1Ratio?: number;
  op1Wave?: string;
  op1Attack?: number;
  op2Amount?: number;
  op2Ratio?: number;
  op2Wave?: string;
  op3Amount?: number;
  op3Ratio?: number;
  op3Wave?: string;
  // wavetable
  wtPos?: number;
  wtEnv?: number;
  wtAttack?: number;
  wtDecay?: number;
  wtSustain?: number;
  wtRate?: number;
  wtDepth?: number;
  wtShape?: ModShape;
  warpMode?: string;
  warpAmount?: number;
  warpRate?: number;
  warpDepth?: number;
  // zzfx
  zSlide?: number;
  zJump?: number;
  zJumpTime?: number;
  zNoise?: number;
  zMod?: number;
  zCrush?: number;
  zEcho?: number;
  zCurve?: number;
  zRandom?: number;
  // rhythm
  linger?: '1' | '1/2' | '1/4' | '1/8' | '1/16';
  shuffleParts?: number;
  scrambleParts?: number;
  chunkParts?: number;
  chunkAction?: CopyAction;
  hurry?: number;
  press?: number;
  late?: number;
  brak?: boolean;
  // lfo: depth as a share of the knob's travel to each side
  lfoShape?: LfoNodeShape;
  lfoSync?: LfoSync;
  lfoRate?: number;
  lfoDepth?: number;
  lfoPhase?: number;
  lfoSkew?: number;
  lfoMode?: 'smooth' | 'note';
  lfoRetrig?: boolean;
  // modEnv
  envAmount?: number;
  envAttack?: number;
  envDecay?: number;
  envSustain?: number;
  envRelease?: number;
  /** LFO modulation per numeric param name. */
  mods?: Record<string, ParamMod>;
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
  /** On a cable from an LFO or Mod Envelope: the parameter it moves. */
  param?: string;
}

export type ClipMode = 'track' | 'pattern' | 'grid' | 'code' | 'audio';
export const CLIP_MODE_LABELS: Record<ClipMode, string> = {
  track: 'Track Patch',
  pattern: 'Pattern Override',
  grid: 'Grid',
  code: 'Raw Strudel Code',
  audio: 'Audio',
};

export type GridKind = 'drums' | 'melodic';

export interface DrumLane {
  id: string;
  /** Sound token. `hh|oh` picks one of the alternatives at random on each hit (mini-notation `|`). */
  sound: string;
  /** `sound` is a complete sample name from the browser, so the track's drum bank does not apply to it. */
  ownSound?: boolean;
  /** Id of the Patch's drum source this lane plays through (its bank and modules); missing means the first one. */
  source?: string;
  steps: number[];
  /** Per-step play probability (0..1) keyed by absolute step; missing means always (mini-notation `?`). */
  chance?: Record<number, number>;
  /** Per-step pitch keyed by absolute step; missing means the sample's root `c2`. */
  pitch?: Record<number, string>;
  /** Per-step length in steps keyed by absolute step; stored only when ≠ 1. */
  length?: Record<number, number>;
  /** Per-step loudness (0..1) keyed by absolute step, on top of the lane's volume; stored only when < 1. */
  velocity?: Record<number, number>;
  /** Per-step roll keyed by absolute step: the hit repeats 2 to 4 times within its length. */
  roll?: Record<number, number>;
  /** Muted lanes are left out of the pattern. */
  muted?: boolean;
  /** Lane volume 0..1 (default 1), played as velocity so the mixer's gain doesn't overwrite it. */
  gain?: number;
  /** Where in the sample the hit starts and ends, 0..1; missing means all of it. */
  begin?: number;
  end?: number;
  /** Lanes with the same cut group silence each other. */
  cut?: number;
}

export interface MelodicNote {
  id: string;
  pitch: string;
  step: number;
  length: number;
  /** 0..1, default 1. */
  velocity?: number;
  /** Steps the note sounds after `step`, as a strum does; it still ends where it would. */
  offset?: number;
}

export interface ClipGrid {
  kind: GridKind;
  bars: 1 | 2 | 4;
  /** 1 to 96; see `compiler/resolution.ts` for the note values behind it. */
  stepsPerBar: number;
  /** Steps are dotted notes; the last one of the bar is cut short. */
  dotted?: boolean;
  drumLanes: DrumLane[];
  notes: MelodicNote[];
}

/** Waveforms offered by "Synth lane": superdough oscillators play the lane's note, so the roll's pitches are what you hear. */
export const LANE_SYNTHS = ['sawtooth', 'square', 'triangle', 'sine', 'supersaw', 'pulse'] as const;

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
  const hasNote = track.nodes.some(
    (n) => n.type === 'notePattern' || n.type === 'synthVoice' || n.type === 'chordPattern',
  );
  if (hasDrum && !hasNote) return 'drums';
  if (hasNote) return 'melodic';
  return 'drums';
}

export interface TimelineClip {
  id: string;
  name: string;
  startBar: number;
  lengthBars: number;
  /** Set on recorded Clips: the bars of the pattern that come before the Clip's first bar, since a recording can begin in the middle of one. */
  offsetBars?: number;
  /** Bars over which the Clip comes in from silence and goes out to it; see `clipFades`. */
  fadeInBars?: number;
  fadeOutBars?: number;
  /** Set on split Clips: this one starts at bar `from` of the `of` bars of the Clip it was cut from. */
  cut?: { from: number; of: number };
  /** Clips with the same value share their content: editing one edits all. See `compiler/linkedClips.ts`. */
  linkId?: string;
  mode: ClipMode;
  patternOverride: string;
  rawCode: string;
  grid?: ClipGrid;
  /** What an audio Clip plays, through the Track's Patch. */
  regions?: AudioRegion[];
}

/** A stretch of a sound file placed in an audio Clip. */
export interface AudioRegion {
  /** Name of a local sample of the Project. */
  sample: string;
  /** Where it starts, in bars from the Clip's first bar. */
  at: number;
  /** Where in the file it starts, and how long the file is, in seconds. */
  start: number;
  duration: number;
  /** Unwarped: the seconds of the file that play, at the file's own speed. */
  seconds?: number;
  /** Warped: the length in bars, and the seconds of the file that fill one bar, so it follows the tempo. */
  bars?: number;
  barSeconds?: number;
  /** Warped in Re-Pitch mode: the pitch moves with the speed. */
  repitch?: boolean;
  /** Semitones. */
  pitch?: number;
  /** Linear level, 1 is untouched. */
  gain?: number;
}

/** The bar of the Clip's pattern that plays at `bar` of the Arrangement. */
export const patternBar = (clip: Pick<TimelineClip, 'startBar' | 'offsetBars' | 'cut'>, bar: number) =>
  bar - clip.startBar + (clip.offsetBars ?? 0) + (clip.cut?.from ?? 0);

export interface TrackMixer {
  gain: number; // linear amplitude; the fader reaches 0 .. 2 (+6 dB)
  pan: number; // 0 .. 1 (0.5 = center)
  muted: boolean;
  solo: boolean;
}

export type TrackOutputTarget = 'audio' | 'midi' | 'osc';

export interface TrackOutput {
  target: TrackOutputTarget;
  /** WebMIDI output port name (or empty for the first port). */
  midiPort?: string;
  midiChannel?: number;
}

/** What a Track's automation can move. Values run from 0 to 1: see compiler/automation.ts for what they mean. */
export const AUTOMATION_TARGETS = ['volume', 'pan', 'lpf', 'hpf', 'room', 'delay'] as const;
export type AutomationTarget = (typeof AUTOMATION_TARGETS)[number];
/** A Module's knob: `module:<node id>:<parameter>`. */
export type ModuleTarget = `module:${string}:${string}`;
export type LaneTarget = AutomationTarget | ModuleTarget;
/** [bar line counted from 0, value] */
export type AutomationPoint = [number, number];

export interface Track {
  id: string;
  name: string;
  color: string;
  orbit: number;
  /** Where events go. Defaults to the built-in superdough audio engine. */
  output?: TrackOutput;
  mixer: TrackMixer;
  nodes: PatchNode[];
  edges: PatchEdge[];
  clips: TimelineClip[];
  /** Lines over the Arrangement, straight from point to point; absent: nothing moves. */
  automation?: Partial<Record<LaneTarget, AutomationPoint[]>>;
}

export type CustomSampleSource =
  | {
      id: string;
      kind: 'url';
      url: string;
    }
  /** An audio file from this computer; store/localSamples.ts keeps the audio under `id`. */
  | {
      id: string;
      kind: 'file';
      name: string;
      fileName: string;
      /** MIDI note at which the file plays untouched; missing means C2. */
      root?: number;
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

/** The master section: what the whole mix runs through, in this order. */
export interface MasterSettings {
  /** Soft clipper on or off, and how hard it is driven, in dB. */
  clip: boolean;
  drive: number;
  /** Stereo width: 0 is mono, 1 unchanged, 2 double. */
  width: number;
  /** Master fader, linear. */
  gain: number;
  limit: boolean;
  /** Highest level the limiter lets through, in dBFS. */
  ceiling: number;
  /** Seconds the limiter takes to let go. */
  release: number;
}

export const DEFAULT_MASTER: MasterSettings = { clip: false, drive: 6, width: 1, gain: 1, limit: true, ceiling: -0.3, release: 0.1 };
export const MASTER_RANGES = { drive: [0, 18], width: [0, 2], gain: [0, 2], ceiling: [-12, 0], release: [0.01, 1] } as const;

/** The Project's master section with every value present and in range, whatever an imported file holds. */
export function masterOf(project: Pick<ProjectDocument, 'master'>): MasterSettings {
  const given: Partial<Record<keyof MasterSettings, unknown>> = project.master ?? {};
  const out = { ...DEFAULT_MASTER };
  for (const key of ['clip', 'limit'] as const) if (typeof given[key] === 'boolean') out[key] = given[key];
  for (const [name, [min, max]] of Object.entries(MASTER_RANGES)) {
    const key = name as keyof typeof MASTER_RANGES;
    const value = given[key];
    if (typeof value === 'number' && Number.isFinite(value)) out[key] = Math.min(max, Math.max(min, value));
  }
  return out;
}

export interface ProjectDocument {
  id: string;
  name: string;
  bpm: number;
  /** Quarter notes per bar; `bpm` counts quarter notes too. */
  beatsPerCycle: number;
  /** The lower number of the time signature, which tells 6/8 from 3/4; absent in older Projects. */
  beatUnit?: number;
  totalBars: number;
  loopStart: number;
  loopEnd: number;
  loopEnabled: boolean;
  tracks: Track[];
  /** Missing means `DEFAULT_MASTER`; read it with `masterOf`. */
  master?: MasterSettings;
  customSamples?: CustomSampleSource[];
  /** Route each orbit to its own stereo channel pair on multi-channel audio interfaces. */
  multiChannelOrbits?: boolean;
  /** Optional Hydra video-synth code run next to the music (`await initHydra()` is added for you). */
  hydraCode?: string;
  /** Add inline `._punchcard()` visuals to every track in the strudel.cc export. */
  exportVisuals?: boolean;
  /** Named parts of the song, shown above the Arrangement; they do not change the sound. Read them with `sectionsOf`. */
  sections?: Section[];
}

/** A named part of the song: it starts at bar `startBar`, counted from 0, and lasts until the next one. */
export interface Section {
  id: string;
  name: string;
  startBar: number;
}

/** The Project's Sections in order, at most one per bar, leaving out whatever an imported file holds that is none. */
export function sectionsOf(project: Pick<ProjectDocument, 'sections' | 'totalBars'>): Section[] {
  const given: unknown = project.sections;
  if (!Array.isArray(given)) return [];
  const byBar = new Map<number, Section>();
  // Renaming and removing go by id, so a file must not give two Sections the same one
  const ids = new Set<string>();
  for (const s of given as Partial<Record<keyof Section, unknown>>[]) {
    const { id, name, startBar } = s ?? {};
    if (typeof id !== 'string' || typeof name !== 'string' || typeof startBar !== 'number') continue;
    if (ids.has(id) || !Number.isInteger(startBar) || startBar < 0 || startBar >= project.totalBars) continue;
    ids.add(id);
    byBar.set(startBar, { id, name, startBar });
  }
  return [...byBar.values()].sort((a, b) => a.startBar - b.startBar);
}

/** The bar line behind the last Clip or Section start: a Project cannot be made shorter than this without losing one. */
export function contentEnd(project: ProjectDocument): number {
  const last = sectionsOf(project).at(-1);
  return Math.max(lastClipEnd(project), last ? last.startBar + 1 : 0);
}

/** The longest the interface makes a Project; an import may be longer. */
export const MAX_BARS = 999;

/** The bar line where the last Clip ends: a Project cannot be made shorter than this without cutting it. */
export function lastClipEnd(project: ProjectDocument): number {
  return Math.max(0, ...project.tracks.flatMap((t) => t.clips.map((c) => c.startBar + c.lengthBars)));
}

/** Whether a Track sounds in the mix: while any Track is soloed only soloed ones do, otherwise all but the muted. */
export function isTrackAudible(tracks: Track[], track: Track): boolean {
  return tracks.some((t) => t.mixer.solo) ? track.mixer.solo : !track.mixer.muted;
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
    !Array.isArray(doc.tracks)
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
    shortDesc: 'Oscillator, supersaw unison, FM & partials',
    hasInput: true,
    hasOutput: true,
    defaultParams: { waveform: 'supersaw', detune: 0.15, fm: 0, fmh: 2, unison: 5, spread: 0.6, partials: '' },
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
    shortDesc: 'Echo in time with the beat, with ping-pong, tone and pitch per repeat',
    hasInput: true,
    hasOutput: true,
    defaultParams: { amount: 0.35, delaySync: '1/8.', time: 0.25, feedback: 0.45 },
  },
  reverb: {
    type: 'reverb',
    category: 'fx',
    label: 'Reverb',
    shortDesc: 'Room, hall or plate: size, tone, swell, or any sound as the room',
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
  chordPattern: {
    type: 'chordPattern',
    category: 'source',
    label: 'Chords',
    shortDesc: 'Chord symbols as voicings or root-note bass',
    hasInput: false,
    hasOutput: true,
    defaultParams: {
      progression: '<Cm9 Fm9 G7b9 Cm9>',
      chordOutput: 'voicing',
      anchor: 'c4',
      voicingMode: 'above',
      rootOctave: 2,
      synth: 'supersaw',
    },
  },
  variation: {
    type: 'variation',
    category: 'transform',
    label: 'Variation',
    shortDesc: 'off, ply, iter, swing & every/sometimes',
    hasInput: true,
    hasOutput: true,
    defaultParams: {
      offShift: 0,
      offInterval: 12,
      ply: 1,
      iter: 1,
      swing: 0,
      condition: 'none',
      conditionN: 4,
      action: 'rev',
    },
  },
  timeWindow: {
    type: 'timeWindow',
    category: 'transform',
    label: 'Time Window',
    shortDesc: 'Zoom into, loop or squeeze part of the pattern',
    hasInput: true,
    hasOutput: true,
    defaultParams: { zoomStart: 0, zoomEnd: 1, fastGap: 1, ribbonOffset: 0, ribbonCycles: 0, segments: 0 },
  },
  structMask: {
    type: 'structMask',
    category: 'transform',
    label: 'Struct / Mask',
    shortDesc: 'Impose a rhythm or gate with a pattern',
    hasInput: true,
    hasOutput: true,
    defaultParams: { structPattern: '', maskPattern: '' },
  },
  sampler: {
    type: 'sampler',
    category: 'fx',
    label: 'Sampler',
    shortDesc: 'begin/end, speed, choke, loop, chop & slice',
    hasInput: true,
    hasOutput: true,
    defaultParams: {
      begin: 0,
      end: 1,
      speed: 1,
      cutGroup: 0,
      loop: false,
      chop: 1,
      sliceCount: 0,
      slicePattern: '0 1 2 3',
    },
  },
  color: {
    type: 'color',
    category: 'fx',
    label: 'Color',
    shortDesc: 'Vowel, shape, coarse, tremolo & compressor',
    hasInput: true,
    hasOutput: true,
    defaultParams: {
      vowel: '',
      shape: 0,
      coarse: 0,
      tremolo: 0,
      tremoloDepth: 0.5,
      compressor: false,
    },
  },
  duck: {
    type: 'duck',
    category: 'fx',
    label: 'Sidechain Duck',
    shortDesc: 'Duck another orbit on every hit',
    hasInput: true,
    hasOutput: true,
    defaultParams: { duckTarget: 2, duckDepth: 0.8, duckAttack: 0.15 },
  },
  ott: {
    type: 'ott',
    category: 'fx',
    label: 'OTT Squash',
    shortDesc: 'Heavy compression with make-up gain, OTT style',
    hasInput: true,
    hasOutput: true,
    defaultParams: { ottDepth: 0.5, ottTime: 0.5 },
  },
  phaser: {
    type: 'phaser',
    category: 'fx',
    label: 'Phaser',
    shortDesc: 'Sweeping notch with rate, depth & range',
    hasInput: true,
    hasOutput: true,
    defaultParams: { phaserRate: 0.5, phaserDepth: 0.75, phaserCenter: 1000, phaserSweep: 2000 },
  },
  gate: {
    type: 'gate',
    category: 'fx',
    label: 'Trance Gate',
    shortDesc: 'Chops the sound in time with the beat',
    hasInput: true,
    hasOutput: true,
    defaultParams: { gateRate: 16, gateDepth: 1, gateShape: 'square', gateSkew: 0.5 },
  },
  shaper: {
    type: 'shaper',
    category: 'fx',
    label: 'Waveshaper',
    shortDesc: 'Nine distortion curves, from soft clip to wavefolder',
    hasInput: true,
    hasOutput: true,
    defaultParams: { shaperDrive: 1.5, shaperType: 'fold', shaperLevel: 0.6 },
  },
  wobble: {
    type: 'wobble',
    category: 'fx',
    label: 'Wobble Filter',
    shortDesc: 'Ladder low-pass swept in time with the beat',
    hasInput: true,
    hasOutput: true,
    defaultParams: { wobbleCutoff: 600, wobbleResonance: 6, wobbleRate: 4, wobbleDepth: 2, wobbleShape: 'tri' },
  },
  transient: {
    type: 'transient',
    category: 'fx',
    label: 'Transient Shaper',
    shortDesc: 'More or less punch and tail',
    hasInput: true,
    hasOutput: true,
    defaultParams: { transAttack: 0.5, transSustain: 0 },
  },
  pitchShift: {
    type: 'pitchShift',
    category: 'fx',
    label: 'Pitch Shift',
    shortDesc: 'Shift the finished sound in semitones',
    hasInput: true,
    hasOutput: true,
    defaultParams: { shift: 12 },
  },
  djFilter: {
    type: 'djFilter',
    category: 'fx',
    label: 'DJ Filter',
    shortDesc: 'One knob: low-pass left, high-pass right, whole track',
    hasInput: true,
    hasOutput: true,
    defaultParams: { djf: 0.3 },
  },
  chorus: {
    type: 'chorus',
    category: 'fx',
    label: 'Chorus',
    shortDesc: 'A slightly detuned copy for a wider, thicker sound',
    hasInput: true,
    hasOutput: true,
    defaultParams: { chorusMix: 0.7, chorusRate: 0.8, chorusDepth: 0.4, chorusTime: 0.015 },
  },
  flanger: {
    type: 'flanger',
    category: 'fx',
    label: 'Flanger',
    shortDesc: 'Sweeping comb filter, from jet to metal',
    hasInput: true,
    hasOutput: true,
    defaultParams: { flangeMix: 0.8, flangeRate: 0.3, flangeDepth: 0.6, flangeTime: 0.005, flangeFeedback: 0.6 },
  },
  compressor: {
    type: 'compressor',
    category: 'fx',
    label: 'Compressor',
    shortDesc: 'Evens out loud and quiet, with every control',
    hasInput: true,
    hasOutput: true,
    defaultParams: { compThreshold: -24, compRatio: 4, compKnee: 10, compAttack: 0.005, compRelease: 0.1, compGain: 1 },
  },
  stereo: {
    type: 'stereo',
    category: 'fx',
    label: 'Stereo',
    shortDesc: 'Place the sound, or change a copy in one ear',
    hasInput: true,
    hasOutput: true,
    defaultParams: { panPos: 0.5, juxAmount: 0.6, juxAction: 'rev' },
  },
  level: {
    type: 'level',
    category: 'fx',
    label: 'Level & Length',
    shortDesc: 'Note length, velocity and level after the effects',
    hasInput: true,
    hasOutput: true,
    defaultParams: { noteLength: 1, levelVelocity: 1, levelPost: 1 },
  },
  pitchMotion: {
    type: 'pitchMotion',
    category: 'fx',
    label: 'Pitch & Vibrato',
    shortDesc: 'Pitch envelope and vibrato for synths and samples',
    hasInput: true,
    hasOutput: true,
    defaultParams: { pmAmount: 12, pmAttack: 0.001, pmDecay: 0.1, pmSustain: 0, pmRelease: 0.05, pmCurve: 'linear', pmVibRate: 5, pmVibDepth: 0 },
  },
  fmStack: {
    type: 'fmStack',
    category: 'fx',
    label: 'FM Operators',
    shortDesc: 'Up to three FM operators in a row, each with its own wave',
    hasInput: true,
    hasOutput: true,
    defaultParams: { op1Amount: 3, op1Ratio: 2, op1Wave: 'sine', op1Attack: 0, op2Amount: 1, op2Ratio: 3, op2Wave: 'sine', op3Amount: 0, op3Ratio: 1, op3Wave: 'sine' },
  },
  wavetable: {
    type: 'wavetable',
    category: 'fx',
    label: 'Wavetable Motion',
    shortDesc: 'Scan and warp a wavetable sound (wt_…)',
    hasInput: true,
    hasOutput: true,
    defaultParams: { wtPos: 0.3, wtEnv: 0, wtDepth: 0.4, wtRate: 1, wtShape: 'sine', warpMode: 'none', warpAmount: 0, warpDepth: 0 },
  },
  zzfx: {
    type: 'zzfx',
    category: 'fx',
    label: 'ZzFX Shaper',
    shortDesc: 'Slides, jumps and noise for ZzFX sounds (z_…)',
    hasInput: true,
    hasOutput: true,
    defaultParams: { zSlide: 0.3, zJump: 0, zNoise: 0, zMod: 0, zCrush: 0 },
  },
  rhythm: {
    type: 'rhythm',
    category: 'transform',
    label: 'Rhythm FX',
    shortDesc: 'Stutter, shuffle, scramble, off-beat and break',
    hasInput: true,
    hasOutput: true,
    defaultParams: { linger: '1', shuffleParts: 0, scrambleParts: 0, chunkParts: 0, chunkAction: 'rev', hurry: 1, press: 0, late: 0, brak: false },
  },
  lfo: {
    type: 'lfo',
    category: 'mod',
    label: 'LFO',
    shortDesc: 'Moves any knob in a wave; wire it to a module',
    hasInput: false,
    hasOutput: true,
    defaultParams: { lfoShape: 'sine', lfoSync: '1 bar', lfoRate: 1, lfoDepth: 0.5, lfoPhase: 0, lfoSkew: 0.5, lfoMode: 'smooth', lfoRetrig: false },
  },
  modEnv: {
    type: 'modEnv',
    category: 'mod',
    label: 'Mod Envelope',
    shortDesc: 'Moves a knob once per note; wire it to a module',
    hasInput: false,
    hasOutput: true,
    defaultParams: { envAmount: 0.5, envAttack: 0.05, envDecay: 0.3, envSustain: 0, envRelease: 0.1 },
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
