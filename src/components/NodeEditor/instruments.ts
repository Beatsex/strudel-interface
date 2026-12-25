import { NODE_TEMPLATES, type NodeParamValues, type PatchNode, type PatchNodeType } from '../../types/project';

const SYNTH_NAMES: Record<string, string> = {
  sbd: 'Synth kick',
  white: 'White noise',
  pink: 'Pink noise',
  brown: 'Brown noise',
  zzfx: 'ZzFX (game sounds)',
  z_sine: 'ZzFX sine',
  z_sawtooth: 'ZzFX sawtooth',
  z_triangle: 'ZzFX triangle',
  z_square: 'ZzFX square',
  z_tan: 'ZzFX tan',
  z_noise: 'ZzFX noise',
  goabd: 'Goa kick',
  user: 'Custom partials',
  none: 'None',
};

/** Readable name for a Strudel sound id; the id itself stays the stored value. */
export function voiceLabel(id: string): string {
  if (SYNTH_NAMES[id]) return SYNTH_NAMES[id];
  const words = id
    .replace(/^(gm|wt)_/, '')
    .replace(/_/g, ' ')
    .replace(/([a-z])(\d+)$/, '$1 $2');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** First playable note or sample in a mini-notation pattern, for a quick preview. */
export function firstToken(pattern: string): string {
  for (const raw of pattern.split(/[\s,[\]<>{}()|]+/)) {
    const token = raw.replace(/[*/!@?:].*$/, '');
    if (token && token !== '~' && token !== '-' && token !== '_') return token;
  }
  return '';
}

const DRY_ECHO: Partial<NodeParamValues> = { delayMode: 'repeats', pingPong: 0, echoDark: 0, echoPitch: 0 };

/** Starting points for the Delay module. Each sets every value, so none is left over from the last. */
export const DELAY_SOUNDS: { label: string; params: Partial<NodeParamValues> }[] = [
  { label: 'Classic echo', params: { delayMode: 'send', amount: 0.35, delaySync: '1/8.', feedback: 0.45 } },
  { label: 'Slapback', params: { delayMode: 'send', amount: 0.4, delaySync: 'free', time: 0.1, feedback: 0.1 } },
  { label: 'Dub echo', params: { ...DRY_ECHO, amount: 0.7, delaySync: '1/8.', feedback: 0.7, repeats: 7, echoDark: 0.45, pingPong: 0.3 } },
  { label: 'Ping-pong', params: { ...DRY_ECHO, amount: 0.6, delaySync: '1/8', feedback: 0.65, repeats: 6, pingPong: 1 } },
  { label: 'Rising octaves', params: { ...DRY_ECHO, amount: 0.45, delaySync: '1/16', feedback: 0.7, repeats: 3, echoPitch: 12, pingPong: 0.6 } },
  { label: 'Falling fifths', params: { ...DRY_ECHO, amount: 0.5, delaySync: '1/8', feedback: 0.7, repeats: 3, echoPitch: -7, echoDark: 0.2 } },
];

const COMPUTED_ROOM: Partial<NodeParamValues> = { irSound: '', irBegin: 0, irSpeed: 1, irReverse: false };

/** Starting points for the Reverb module. */
export const REVERB_SOUNDS: { label: string; params: Partial<NodeParamValues> }[] = [
  { label: 'Small room', params: { ...COMPUTED_ROOM, amount: 0.25, size: 0.6, damp: 7000, dampEnd: 3000, swell: 0 } },
  { label: 'Plate', params: { ...COMPUTED_ROOM, amount: 0.3, size: 1.8, damp: 15000, dampEnd: 9000, swell: 0 } },
  { label: 'Hall', params: { ...COMPUTED_ROOM, amount: 0.35, size: 3.2, damp: 9000, dampEnd: 1500, swell: 0.05 } },
  { label: 'Cathedral', params: { ...COMPUTED_ROOM, amount: 0.45, size: 7, damp: 7000, dampEnd: 800, swell: 0.2 } },
  { label: 'Dark cave', params: { ...COMPUTED_ROOM, amount: 0.5, size: 5, damp: 1800, dampEnd: 200, swell: 0.1 } },
  { label: 'Slow swell', params: { ...COMPUTED_ROOM, amount: 0.6, size: 4, damp: 10000, dampEnd: 3000, swell: 1.5 } },
];

// Each starting sound clears the extra modulation so it doesn't inherit the last sound's
const CLEAN: Partial<NodeParamValues> = { vibmod: 0, penv: 0, noise: 0, fmdecay: 0, pwsweep: 0 };
const sound = (label: string, params: Partial<NodeParamValues>) => ({ label, params: { ...CLEAN, ...params } });

/** One-click starting points for the Synth Voice module. */
export const SYNTH_SOUNDS: { label: string; params: Partial<NodeParamValues> }[] = [
  { label: 'Wide pad', params: { waveform: 'supersaw', detune: 0.25, unison: 7, spread: 0.9, fm: 0, partials: '' } },
  { label: 'Fat lead', params: { waveform: 'supersaw', detune: 0.12, unison: 5, spread: 0.5, fm: 0, partials: '' } },
  { label: 'Sub bass', params: { waveform: 'sine', detune: 0, fm: 0, partials: '' } },
  { label: 'Square bass', params: { waveform: 'square', detune: 0, fm: 0, partials: '' } },
  { label: 'Soft pluck', params: { waveform: 'triangle', detune: 0, fm: 1.5, fmh: 2, partials: '' } },
  { label: 'FM bell', params: { waveform: 'sine', detune: 0, fm: 6, fmh: 3.5, partials: '' } },
  { label: 'Organ', params: { waveform: 'user', detune: 0, fm: 0, partials: '1 0.6 0 0.4 0 0.25 0 0.2' } },
  { label: 'Zap bass', params: { waveform: 'square', detune: 0, fm: 0, partials: '', penv: 24, pdecay: 0.06 } },
  { label: 'Breathy lead', params: { waveform: 'triangle', detune: 0, fm: 0, partials: '', noise: 0.25, vib: 5.5, vibmod: 0.25 } },
  { label: 'PWM strings', params: { waveform: 'pulse', detune: 0, fm: 0, partials: '', pw: 0.5, pwrate: 0.4, pwsweep: 0.3 } },
  { label: 'Pluck bell', params: { waveform: 'sine', detune: 0, fm: 5, fmh: 2, fmdecay: 0.3, fmsustain: 0.1, partials: '' } },
  { label: 'Reese bass', params: { waveform: 'supersaw', detune: 0.4, unison: 3, spread: 0.3, fm: 0, partials: '' } },
  { label: 'Hoover', params: { waveform: 'supersaw', detune: 0.6, unison: 9, spread: 0.8, fm: 0, partials: '', penv: -12, pdecay: 0.12, vib: 5, vibmod: 0.2 } },
  { label: 'FM bass', params: { waveform: 'sine', detune: 0, fm: 4, fmh: 1, fmdecay: 0.18, fmsustain: 0.2, partials: '' } },
  { label: 'Electric piano', params: { waveform: 'sine', detune: 0, fm: 1.6, fmh: 1, fmdecay: 0.7, fmsustain: 0.15, partials: '' } },
  { label: 'Glass keys', params: { waveform: 'triangle', detune: 0, fm: 2.5, fmh: 7, fmdecay: 0.25, fmsustain: 0.05, partials: '' } },
  { label: 'Metal drone', params: { waveform: 'sine', detune: 0, fm: 9, fmh: 1.4, partials: '', vib: 0.5, vibmod: 0.15 } },
  { label: 'Clarinet', params: { waveform: 'user', detune: 0, fm: 0, partials: '1 0 0.5 0 0.3 0 0.15', noise: 0.04, vib: 5, vibmod: 0.1 } },
  { label: 'Reedy lead', params: { waveform: 'pulse', detune: 0, fm: 0, partials: '', pw: 0.12, vib: 5.5, vibmod: 0.2 } },
  { label: 'Chiptune', params: { waveform: 'pulse', detune: 0, fm: 0, partials: '', pw: 0.25 } },
  { label: 'Laser', params: { waveform: 'sawtooth', detune: 0, fm: 0, partials: '', penv: 24, pdecay: 0.25 } },
  { label: 'Goa kick', params: { waveform: 'goabd', detune: 0, fm: 0, partials: '' } },
  { label: 'Bytebeat', params: { waveform: 'bytebeat', detune: 0, fm: 0, partials: '', beat: 6 } },
].map((s) => sound(s.label, s.params));

export type VoiceControl = 'unison' | 'fm' | 'vibrato' | 'pitch' | 'noise' | 'partials' | 'pulse' | 'beat';

/** The Synth Voice controls a sound reacts to in superdough; the rest would do nothing. */
export function voiceControls(sound: string): VoiceControl[] {
  if (sound === 'supersaw') return ['unison', 'fm', 'vibrato', 'pitch'];
  if (sound === 'pulse') return ['pulse', 'fm', 'vibrato', 'pitch'];
  if (sound === 'sine') return ['fm', 'vibrato', 'pitch', 'noise'];
  if (['sawtooth', 'square', 'triangle', 'user'].includes(sound)) return ['partials', 'fm', 'vibrato', 'pitch', 'noise'];
  if (sound === 'bytebeat') return ['beat'];
  if (sound === 'sbd' || sound === 'goabd') return ['pitch'];
  if (sound.startsWith('gm_')) return ['vibrato', 'pitch'];
  if (sound.startsWith('wt_')) return ['fm', 'vibrato', 'pitch'];
  return [];
}

/** Effects superdough applies once per note, so a second one in the same chain overwrites the first. */
const SINGLE_USE_FX: PatchNodeType[] = ['filter', 'envelope', 'delay', 'reverb', 'drive', 'color', 'ott', 'phaser', 'gate', 'shaper', 'wobble', 'transient', 'pitchShift', 'djFilter', 'compressor', 'pitchMotion', 'fmStack', 'wavetable', 'zzfx'];

/** The active module that a new `type` would duplicate (a high-pass next to a low-pass does not), if any. */
export function duplicateFx(nodes: PatchNode[], type: PatchNodeType): PatchNode | undefined {
  if (!SINGLE_USE_FX.includes(type)) return undefined;
  const wanted = NODE_TEMPLATES[type].defaultParams.filterType ?? 'lpf';
  return nodes.find(
    (n) => n.type === type && !n.bypassed && (type !== 'filter' || (n.params.filterType ?? 'lpf') === wanted),
  );
}

export function duplicateFxNotice(existing: PatchNode, type: PatchNodeType): string {
  return `"${existing.label}" is already in this patch. Superdough applies each ${NODE_TEMPLATES[type].label.toLowerCase()} once per note, so a second one overwrites the first. The new module was added anyway; bypass or delete one.`;
}
