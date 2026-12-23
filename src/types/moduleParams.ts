import type { NodeParamValues, PatchNodeType } from './project';

export type ModuleParam =
  | { kind: 'number'; min: number; max: number; /** The compiler rounds it. */ int?: boolean; /** Can follow an LFO. */ lfo?: boolean; hint?: string }
  | { kind: 'choice'; options: readonly string[]; hint?: string }
  | { kind: 'text'; hint?: string }
  | { kind: 'switch'; hint?: string }
  /** The orbit of another Track; an agent may name the Track instead. */
  | { kind: 'orbit'; hint?: string };

export type ParamName = Exclude<keyof NodeParamValues, 'mods'>;

const knob = (min: number, max: number, hint?: string): ModuleParam => ({ kind: 'number', min, max, lfo: true, hint });
const fixed = (min: number, max: number, hint?: string): ModuleParam => ({ kind: 'number', min, max, hint });
const whole = (min: number, max: number, hint?: string): ModuleParam => ({ kind: 'number', min, max, int: true, hint });
const choice = (options: readonly string[], hint?: string): ModuleParam => ({ kind: 'choice', options, hint });
const text = (hint?: string): ModuleParam => ({ kind: 'text', hint });
const onOff = (hint?: string): ModuleParam => ({ kind: 'switch', hint });

const VOICE = 'sound: sawtooth, square, triangle, sine, supersaw, a soundfont such as gm_piano, or none';

/**
 * What each Module's parameters accept, for editing a Patch without the UI. The ranges are those of the
 * knobs in `AudioModuleNode.tsx`; change both together.
 */
export const MODULE_PARAMS: Record<PatchNodeType, Partial<Record<ParamName, ModuleParam>>> = {
  notePattern: { pattern: text('mini-notation notes, e.g. c3 eb3 g3'), synth: text(VOICE) },
  drumPattern: { pattern: text('mini-notation sounds, e.g. bd ~ sd ~'), bank: text('drum machine, e.g. RolandTR909, or empty') },
  synthVoice: {
    waveform: text('sawtooth, square, triangle, sine, supersaw, pulse, or a soundfont such as gm_piano'),
    detune: knob(0, 1, 'supersaw and wavetables only'),
    fm: knob(0, 12, 'FM amount'),
    fmh: knob(0.5, 8, 'FM ratio'),
    unison: whole(1, 16, 'supersaw voices'),
    spread: knob(0, 1, 'supersaw stereo width'),
    partials: text('harmonic levels, e.g. 1 0.5 0.33; sawtooth, square and triangle only'),
    pw: knob(0.05, 0.95, 'pulse width (pulse only)'),
    pwsweep: knob(0, 0.45, 'PWM depth (pulse only)'),
    pwrate: knob(0.05, 10, 'PWM rate in Hz'),
    vibmod: knob(0, 2, 'vibrato depth in semitones'),
    vib: knob(0.5, 12, 'vibrato rate in Hz'),
    penv: knob(-24, 24, 'pitch envelope start in semitones'),
    pdecay: knob(0.01, 1, 'pitch glide in seconds'),
    noise: knob(0, 1, 'sine, sawtooth, square and triangle only'),
    fmdecay: knob(0, 2, 'seconds, 0 keeps FM steady'),
    fmsustain: knob(0, 1),
  },
  rawCode: { code: text('Strudel expression') },
  stack: {},
  speed: { speedMode: choice(['fast', 'slow']), factor: knob(0.25, 8) },
  euclid: { pulses: whole(1, 16), steps: whole(1, 16, 'at least pulses'), rotation: whole(0, 15) },
  scale: {
    root: text('C, Eb, F#, …'),
    scaleMode: text('minor, major, dorian, phrygian, lydian, mixolydian, pentatonic, …'),
    transpose: { kind: 'number', min: -24, max: 24, int: true, lfo: true, hint: 'semitones' },
    scaleSteps: whole(-7, 7, 'shift in scale steps'),
  },
  groove: { reverse: onOff(), palindrome: onOff(), juxRev: onOff('reversed copy in one ear'), degrade: knob(0, 0.9, 'share of events dropped') },
  rawChain: { chain: text('Strudel methods, e.g. .ply(2).rev()') },
  filter: {
    filterType: choice(['lpf', 'hpf', 'bpf']),
    cutoff: knob(60, 8000, 'Hz'),
    resonance: knob(0, 15),
    envDepth: knob(-6, 8, 'envelope depth in octaves (lpf only)'),
    ftype: choice(['12db', '24db', 'ladder'], 'low-pass model'),
  },
  envelope: { attack: knob(0.002, 1.5, 's'), decay: knob(0.01, 1.5, 's'), sustain: knob(0, 1), release: knob(0.01, 2, 's') },
  delay: { amount: knob(0, 1, 'send'), time: knob(0.04, 1, 's'), feedback: knob(0.01, 0.88) },
  reverb: { amount: knob(0, 1, 'send'), size: knob(0.2, 8) },
  drive: { distort: knob(0, 4), crush: knob(0, 16, 'bit depth, 0 is off, lower is harsher'), phaser: knob(0, 8) },
  chordPattern: {
    progression: text('chord symbols, e.g. <Cm9 Fm9>'),
    chordOutput: choice(['voicing', 'root']),
    anchor: text('note the voicing sits at, e.g. c4'),
    voicingMode: choice(['above', 'below', 'duck', 'root']),
    rootOctave: whole(0, 5),
    synth: text(VOICE),
  },
  variation: {
    offShift: fixed(0, 0.5, 'echo offset in cycles, 0 is off'),
    offInterval: whole(-12, 24, 'echo interval in semitones'),
    ply: whole(1, 4),
    iter: whole(1, 8),
    swing: knob(0, 0.33),
    condition: choice(['none', 'every', 'sometimes', 'often', 'rarely']),
    conditionN: whole(2, 16, 'N for every'),
    action: choice(['rev', 'fast2', 'octave', 'ply2', 'jux'], 'what the condition does'),
  },
  timeWindow: {
    zoomStart: fixed(0, 0.95),
    zoomEnd: fixed(0.05, 1, 'after zoomStart'),
    fastGap: fixed(1, 4, '1 is off'),
    ribbonOffset: fixed(0, 16),
    ribbonCycles: fixed(0, 4, '0 is off'),
    segments: whole(0, 32, '0 is off'),
  },
  structMask: { structPattern: text('rhythm, e.g. x ~ x x'), maskPattern: text('gate, e.g. <1 0>') },
  sampler: {
    begin: knob(0, 0.95),
    end: knob(0.05, 1),
    speed: knob(-2, 4, 'negative plays backwards'),
    cutGroup: whole(0, 8, 'choke group, 0 is off'),
    loop: onOff(),
    chop: whole(1, 32),
    sliceCount: whole(0, 32, '0 is off'),
    slicePattern: text('slice numbers, e.g. 0 2 1 3'),
  },
  color: {
    vowel: text('a, e, i, o, u or a pattern; empty is off'),
    shape: knob(0, 0.95),
    coarse: knob(0, 32),
    tremolo: knob(0, 16, 'rate, 0 is off'),
    tremoloDepth: knob(0, 1),
    compressor: onOff(),
  },
  duck: {
    duckTarget: { kind: 'orbit', hint: 'the track to push down (name or orbit); the module itself goes on the kick' },
    duckDepth: knob(0, 1),
    duckAttack: knob(0.01, 1, 's until the level is back'),
  },
  ott: { ottDepth: fixed(0, 1), ottTime: fixed(0, 1) },
  trackOut: {},
};
