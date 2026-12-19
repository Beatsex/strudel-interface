import type { NodeParamValues } from '../../types/project';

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

/** One-click starting points for the Synth Voice module. */
export const SYNTH_SOUNDS: { label: string; params: Partial<NodeParamValues> }[] = [
  { label: 'Wide pad', params: { waveform: 'supersaw', detune: 0.25, unison: 7, spread: 0.9, fm: 0, partials: '' } },
  { label: 'Fat lead', params: { waveform: 'supersaw', detune: 0.12, unison: 5, spread: 0.5, fm: 0, partials: '' } },
  { label: 'Sub bass', params: { waveform: 'sine', detune: 0, fm: 0, partials: '' } },
  { label: 'Square bass', params: { waveform: 'square', detune: 0, fm: 0, partials: '' } },
  { label: 'Soft pluck', params: { waveform: 'triangle', detune: 0, fm: 1.5, fmh: 2, partials: '' } },
  { label: 'FM bell', params: { waveform: 'sine', detune: 0, fm: 6, fmh: 3.5, partials: '' } },
  { label: 'Organ', params: { waveform: 'user', detune: 0, fm: 0, partials: '1 0.6 0 0.4 0 0.25 0 0.2' } },
];
