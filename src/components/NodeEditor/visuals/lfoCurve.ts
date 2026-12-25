import type { LfoNodeShape } from '../../../types/project';

// Fixed steps, so the picture of a random LFO does not flicker
const RANDOM = [0.62, 0.15, 0.88, 0.4, 0.97, 0.28, 0.71, 0.05];

/** Height 0..1 of the LFO at `t` sweeps, as superdough and Strudel play it. */
export function lfoValue(shape: LfoNodeShape, t: number, skew = 0.5): number {
  const phase = t - Math.floor(t);
  switch (shape) {
    case 'sine':
      return Math.sin(2 * Math.PI * phase) * 0.5 + 0.5;
    case 'tri':
      return phase < skew ? phase / skew : (1 - phase) / (1 - skew);
    case 'ramp':
      return phase;
    case 'saw':
      return 1 - phase;
    case 'square':
      return phase < skew ? 1 : 0;
    default: {
      const at = (i: number) => RANDOM[((i % RANDOM.length) + RANDOM.length) % RANDOM.length];
      const i = Math.floor(t);
      if (shape === 'random') return at(i);
      const ease = phase * phase * (3 - 2 * phase);
      return at(i) + (at(i + 1) - at(i)) * ease;
    }
  }
}
