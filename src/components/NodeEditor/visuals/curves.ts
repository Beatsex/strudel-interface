export type Pt = [number, number];

/** ADSR envelope outline in a w x h box: attack, decay, a fixed sustain hold, release. Times in seconds. */
export function adsrPoints(a: number, d: number, s: number, r: number, w: number, h: number): Pt[] {
  const A = Math.max(0.002, a);
  const D = Math.max(0.005, d);
  const R = Math.max(0.005, r);
  const hold = Math.max(0.15, (A + D + R) * 0.25);
  const total = A + D + hold + R;
  const x = (t: number) => (t / total) * w;
  const y = (v: number) => h - Math.min(1, Math.max(0, v)) * h;
  return [
    [0, y(0)] as Pt,
    [x(A), y(1)],
    [x(A + D), y(s)],
    [x(A + D + hold), y(s)],
    [w, y(0)],
  ];
}

/** Two periods of a oscillator waveform, -1..1 mapped into a w x h box. */
export function waveformPoints(wave: string, w: number, h: number, pw = 0.5, n = 96): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const ph = ((i / n) * 2) % 1;
    let v: number;
    switch (wave) {
      case 'square':
        v = ph < 0.5 ? 1 : -1;
        break;
      case 'pulse':
        v = ph < pw ? 1 : -1;
        break;
      case 'triangle':
        v = 1 - 4 * Math.abs(ph - 0.5);
        break;
      case 'sawtooth':
      case 'supersaw':
        v = 2 * ph - 1;
        break;
      default:
        v = Math.sin(2 * Math.PI * ph);
    }
    pts.push([(i / n) * w, h / 2 - v * (h / 2 - 1)]);
  }
  return pts;
}

export type FilterKind = 'lpf' | 'hpf' | 'bpf';
export type FilterModel = '12db' | 'ladder' | '24db';

/**
 * Magnitude in dB of a resonant filter at `f` Hz. Web Audio's low/high-pass Q is in dB, so `q` adds a
 * peak of about q dB at the cutoff; 24db cascades two stages; ladder is drawn as the same four-pole shape (approximate).
 */
export function filterGainDb(kind: FilterKind, f: number, fc: number, q: number, model: FilterModel = '12db'): number {
  const r = f / Math.max(1, fc);
  const qLin = kind === 'bpf' ? Math.max(0.1, q) : 10 ** (Math.max(0, q) / 20);
  const den = Math.sqrt((1 - r * r) ** 2 + (r / qLin) ** 2);
  const num = kind === 'lpf' ? 1 : kind === 'hpf' ? r * r : r / qLin;
  const mag = Math.max(1e-6, num / Math.max(1e-9, den));
  const stages = model === '12db' ? 1 : 2;
  return 20 * Math.log10(mag) * stages;
}

/** Waveshaper transfer: `shape` and `distort` both use (1+k)x / (1+k|x|); shape maps its 0..1 amount to k = 2a/(1-a). */
export function softClip(x: number, k: number): number {
  return ((1 + k) * x) / (1 + k * Math.abs(x));
}
export const shapeK = (amount: number): number => {
  const a = Math.min(Math.max(0, amount), 0.9999);
  return (2 * a) / (1 - a);
};

/** Transfer curve for input -1..1 in a w x h box. */
export function transferPoints(k: number, w: number, h: number, n = 64): Pt[] {
  const pts: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * 2 - 1;
    pts.push([(i / n) * w, h / 2 - Math.max(-1, Math.min(1, softClip(x, k))) * (h / 2 - 1)]);
  }
  return pts;
}

export const toPath = (pts: Pt[]): string => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');

/** Log-frequency position 0..1 of f between lo and hi. */
export const logUnit = (f: number, lo: number, hi: number): number => Math.log(f / lo) / Math.log(hi / lo);
export const unitLog = (u: number, lo: number, hi: number): number => lo * (hi / lo) ** u;
