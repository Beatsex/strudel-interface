/** Linear amplitude (superdough's gain, no gain curve set) to decibels, e.g. 0.9 -> "-0.9 dB". */
export function formatDb(gain: number): string {
  if (!(gain > 0)) return '−∞ dB';
  const db = 20 * Math.log10(gain);
  const rounded = Math.abs(db) < 0.05 ? 0 : db;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded).toFixed(1)} dB`;
}

/** Seconds as milliseconds below one second, seconds from there on: 0.25 -> "250 ms", 1.2 -> "1.20 s". */
export function formatSeconds(seconds: number): string {
  return seconds < 1 ? `${Math.round(seconds * 1000)} ms` : `${seconds.toFixed(2)} s`;
}

/**
 * DAW-style fader law: gain = 2 * position^2. 0 dB (gain 1) sits at ~71% of the travel,
 * the top is +6 dB (gain 2), the bottom is silence, and the curve is smooth in between (-12 dB at ~35%).
 */
export const faderToGain = (position: number): number => 2 * Math.min(1, Math.max(0, position)) ** 2;
export const gainToFader = (gain: number): number => Math.min(1, Math.sqrt(Math.max(0, gain) / 2));
