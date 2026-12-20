import { NODE_TEMPLATES, type NodeParamValues, type PatchNode, type PatchNodeType } from '../../types/project';

const SYNTH_NAMES: Record<string, string> = {
  sbd: 'Synth kick',
  white: 'White noise',
  pink: 'Pink noise',
  brown: 'Brown noise',
  zzfx: 'ZzFX (game sounds)',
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
].map((s) => sound(s.label, s.params));

/** Effects superdough applies once per note, so a second one in the same chain overwrites the first. */
const SINGLE_USE_FX: PatchNodeType[] = ['filter', 'envelope', 'delay', 'reverb', 'drive', 'color', 'ott'];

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
