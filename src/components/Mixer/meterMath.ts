export const DB_FLOOR = -90;

export function toDb(amplitude: number): number {
  return amplitude > 3.2e-5 ? 20 * Math.log10(amplitude) : DB_FLOOR;
}

/** Peak and RMS amplitude of one block of samples. */
export function peakRms(data: ArrayLike<number>): { peak: number; rms: number } {
  let peak = 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    const a = v < 0 ? -v : v;
    if (a > peak) peak = a;
    sum += v * v;
  }
  return { peak, rms: data.length ? Math.sqrt(sum / data.length) : 0 };
}

/** Pearson correlation of two blocks: +1 mono, 0 unrelated, -1 out of phase. Silence reads +1. */
export function correlation(l: ArrayLike<number>, r: ArrayLike<number>): number {
  let ll = 0;
  let rr = 0;
  let lr = 0;
  const n = Math.min(l.length, r.length);
  for (let i = 0; i < n; i++) {
    ll += l[i] * l[i];
    rr += r[i] * r[i];
    lr += l[i] * r[i];
  }
  const d = Math.sqrt(ll * rr);
  return d > 1e-12 ? Math.max(-1, Math.min(1, lr / d)) : 1;
}

/** Average of two dB values in the power domain. */
export function avgDb(a: number, b: number): number {
  return 10 * Math.log10((10 ** (a / 10) + 10 ** (b / 10)) / 2);
}

/** Log frequency axis: 0 at fMin, 1 at fMax. */
export function freqToUnit(f: number, fMin = 40, fMax = 16000): number {
  return Math.log(f / fMin) / Math.log(fMax / fMin);
}

/** FFT bin (fractional) at the log-axis position u in 0..1. */
export function unitToBin(u: number, sampleRate: number, fftSize: number, fMin = 40, fMax = 16000): number {
  const f = fMin * (fMax / fMin) ** u;
  return (f * fftSize) / sampleRate;
}

/** Peak-hold: jumps up at once, falls `rateDbPerS` dB per second. */
export function holdPeak(prev: number, current: number, dtSeconds: number, rateDbPerS = 20): number {
  return Math.max(current, prev - rateDbPerS * dtSeconds);
}

/** Map dB in [lo, hi] to 0..1. */
export function dbToUnit(db: number, lo = -90, hi = 0): number {
  return Math.min(1, Math.max(0, (db - lo) / (hi - lo)));
}

export function formatMeterDb(db: number): string {
  return db <= DB_FLOOR ? '−∞' : `${db < 0 ? '−' : '+'}${Math.abs(db).toFixed(1)}`;
}
