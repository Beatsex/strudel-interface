import { DELAY_SYNCS, MOD_SHAPES, SHAPER_TYPES, type NodeParamValues, type PatchNodeType } from './project';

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
    waveform: text('sawtooth, square, triangle, sine, supersaw, pulse, bytebeat, goabd, z_square, or a soundfont such as gm_piano'),
    detune: knob(0, 1, 'supersaw only: spreads the voices apart in pitch'),
    fm: knob(0, 12, 'FM amount'),
    fmh: knob(0.5, 8, 'FM ratio'),
    unison: whole(1, 16, 'supersaw voices'),
    spread: knob(0, 1, 'supersaw stereo width'),
    partials: text('harmonic levels, e.g. 1 0.5 0.33'),
    pw: knob(0.05, 0.95, 'pulse width (pulse only)'),
    pwsweep: knob(0, 0.45, 'PWM depth (pulse only)'),
    pwrate: knob(0.05, 10, 'PWM rate in Hz'),
    beat: whole(0, 14, 'formula (bytebeat only)'),
    vibmod: knob(0, 2, 'vibrato depth in semitones'),
    vib: knob(0.5, 12, 'vibrato rate in Hz'),
    penv: knob(-24, 24, 'pitch envelope start in semitones'),
    pdecay: knob(0.01, 1, 'pitch glide in seconds'),
    noise: knob(0, 1, 'white noise mixed in (basic waveforms only)'),
    fmdecay: knob(0, 2, 'seconds, 0 keeps FM steady'),
    fmsustain: knob(0, 1, 'where FM settles after its decay'),
  },
  rawCode: { code: text('Strudel expression') },
  stack: {},
  speed: { speedMode: choice(['fast', 'slow']), factor: knob(0.25, 8, 'how many times faster or slower') },
  euclid: { pulses: whole(1, 16, 'hits spread as evenly as possible'), steps: whole(1, 16, 'grid the hits are spread over, at least pulses'), rotation: whole(0, 15, 'shifts the rhythm by this many steps') },
  scale: {
    root: text('C, Eb, F#, …'),
    scaleMode: text('minor, major, dorian, phrygian, lydian, mixolydian, pentatonic, harmonic minor, blues, …'),
    transpose: { kind: 'number', min: -24, max: 24, int: true, lfo: true, hint: 'shift in semitones, after the scale' },
    scaleSteps: whole(-7, 7, 'shift in scale steps'),
  },
  groove: { reverse: onOff(), palindrome: onOff(), juxRev: onOff('reversed copy in one ear'), degrade: knob(0, 0.9, 'share of events dropped') },
  rawChain: { chain: text('Strudel methods, e.g. .ply(2).rev()') },
  filter: {
    filterType: choice(['lpf', 'hpf', 'bpf']),
    cutoff: knob(60, 8000, 'where the filter starts to work, in Hz'),
    resonance: knob(0, 15, 'boosts the sound around the cutoff'),
    envDepth: knob(-6, 8, 'every note opens the filter by this many octaves; negative closes it'),
    ftype: choice(['12db', '24db', 'ladder'], '24db is steeper, ladder (low-pass only) rounder'),
  },
  envelope: { attack: knob(0.002, 1.5, 'seconds to full level'), decay: knob(0.01, 1.5, 'seconds down to the sustain level'), sustain: knob(0, 1, 'level while the note is held'), release: knob(0.01, 2, 'seconds to fade out after the note') },
  delay: {
    amount: knob(0, 1, 'echo level'),
    delaySync: choice(['free', ...Object.keys(DELAY_SYNCS)], 'echo length in time with the beat; free uses time (superdough stops at 1 s)'),
    time: knob(0.04, 1, 'seconds between echoes, when delaySync is free'),
    feedback: knob(0, 0.88, 'how much each echo feeds the next'),
    delayMode: choice(['send', 'repeats'], 'repeats plays each echo as its own note and enables the four below; it needs a note value in delaySync'),
    repeats: whole(1, 8, 'how many echoes, in repeats mode'),
    pingPong: fixed(0, 1, 'how far the echoes jump left and right, in repeats mode'),
    echoDark: fixed(0, 1, 'how much darker each echo gets, in repeats mode; a later low-pass overrides it'),
    echoPitch: whole(-12, 12, 'semitones added per echo, in repeats mode'),
  },
  reverb: {
    amount: knob(0, 1, 'reverb level'),
    size: knob(0.2, 8, 'seconds the tail takes to fade'),
    damp: knob(500, 15000, 'darkens the tail: low-pass in Hz, 15000 is off'),
    dampEnd: fixed(100, 15000, 'low-pass the tail reaches at its end, in Hz'),
    swell: fixed(0, 3, 'seconds the tail takes to swell up'),
    irSound: text('sound that shapes the room instead of the computed tail, e.g. rolandtr909_cr; empty is off. It replaces damp, dampEnd and swell'),
    irBegin: fixed(0, 0.95, 'where in that sound the room starts'),
    irSpeed: fixed(1, 4, 'how fast that sound runs; higher is smaller and brighter'),
    irReverse: onOff('plays that sound backwards'),
  },
  drive: { distort: knob(0, 4, 'distortion amount; raises the level too'), crush: knob(0, 16, 'bit depth, 0 is off, lower is harsher'), phaser: knob(0, 8, 'phaser speed in Hz, 0 is off') },
  chordPattern: {
    progression: text('chord symbols, e.g. <Cm9 Fm9>'),
    chordOutput: choice(['voicing', 'root']),
    anchor: text('note the voicing sits at, e.g. c4'),
    voicingMode: choice(['above', 'below', 'duck', 'root']),
    rootOctave: whole(0, 5, 'octave of the bass notes'),
    synth: text(VOICE),
  },
  variation: {
    offShift: fixed(0, 0.5, 'echo offset in cycles, 0 is off'),
    offInterval: whole(-12, 24, 'echo interval in semitones'),
    ply: whole(1, 4, 'repeats every note this often, 1 is off'),
    iter: whole(1, 8, 'starts one slice later every cycle, 1 is off'),
    swing: knob(0, 0.33, 'delays every second eighth note, 0 is off'),
    condition: choice(['none', 'every', 'sometimes', 'often', 'rarely']),
    conditionN: whole(2, 16, 'N for every'),
    action: choice(['rev', 'fast2', 'octave', 'ply2', 'jux'], 'what the condition does'),
  },
  timeWindow: {
    zoomStart: fixed(0, 0.95, 'start of the part that plays'),
    zoomEnd: fixed(0.05, 1, 'end of the part that plays, after zoomStart'),
    fastGap: fixed(1, 4, 'squeezes the pattern, silence after; 1 is off'),
    ribbonOffset: fixed(0, 16, 'cycle the loop starts at'),
    ribbonCycles: fixed(0, 4, 'loop length in cycles, 0 is off'),
    segments: whole(0, 32, 'samples the pattern this often per cycle, 0 is off'),
  },
  structMask: { structPattern: text('rhythm, e.g. x ~ x x'), maskPattern: text('gate, e.g. <1 0>') },
  sampler: {
    begin: knob(0, 0.95, 'where in the sample playback starts'),
    end: knob(0.05, 1, 'where in the sample playback ends'),
    speed: knob(-2, 4, 'playback speed and pitch, negative plays backwards'),
    cutGroup: whole(0, 8, 'hits in one group cut each other off, 0 is off'),
    loop: onOff(),
    chop: whole(1, 32, 'cuts every hit into this many grains, 1 is off'),
    sliceCount: whole(0, 32, 'slices the sample for the order below, 0 is off'),
    slicePattern: text('slice numbers, e.g. 0 2 1 3'),
  },
  color: {
    vowel: text('a, e, i, o, u or a pattern; empty is off'),
    shape: knob(0, 0.95, 'soft distortion; raises the level too'),
    coarse: knob(0, 32, 'lowers the sample rate for a grainy sound, 0 is off'),
    tremolo: knob(0, 16, 'volume wobble in Hz, 0 is off'),
    tremoloDepth: knob(0, 1, 'how deep the volume wobble goes'),
    compressor: onOff(),
  },
  duck: {
    duckTarget: { kind: 'orbit', hint: 'the track to push down (name or orbit); the module itself goes on the kick' },
    duckDepth: knob(0, 1, 'how far the other track is pushed down'),
    duckAttack: knob(0.01, 1, 'seconds until the level is back'),
  },
  ott: { ottDepth: fixed(0, 1, 'how hard it squashes, 0 is off'), ottTime: fixed(0, 1, 'low is tight, high is smooth and pumping') },
  phaser: {
    phaserRate: knob(0.05, 8, 'sweeps per second'),
    phaserDepth: knob(0, 1, 'how wide the notch is, 0 is off'),
    phaserCenter: knob(200, 5000, 'frequency the sweep moves around, in Hz'),
    phaserSweep: knob(0, 4000, 'sweep width in cents'),
  },
  gate: {
    gateRate: whole(1, 32, 'pulses per cycle'),
    gateDepth: knob(0, 1, 'how far the level drops between pulses'),
    gateShape: choice(MOD_SHAPES),
    gateSkew: knob(0.05, 0.95, 'open share of each pulse (square and tri only)'),
  },
  shaper: { shaperDrive: knob(0, 6, 'how hard the curve is driven'), shaperType: choice(SHAPER_TYPES), shaperLevel: knob(0, 1, 'output level') },
  wobble: {
    wobbleCutoff: knob(60, 8000, 'middle of the sweep in Hz'),
    wobbleResonance: knob(0, 15, 'boosts the sound around the sweep'),
    wobbleRate: knob(0.25, 32, 'sweeps per cycle'),
    wobbleDepth: knob(0, 8, 'sweep width as a multiple of the cutoff'),
    wobbleShape: choice(MOD_SHAPES),
  },
  transient: { transAttack: fixed(-1, 1, 'punch, 0 is neutral'), transSustain: fixed(-1, 1, 'tail, 0 is neutral') },
  pitchShift: { shift: whole(-24, 24, 'semitones, 0 is off') },
  djFilter: { djf: knob(0, 1, 'below 0.5 low-pass, 0.5 off, above high-pass') },
  trackOut: {},
};
