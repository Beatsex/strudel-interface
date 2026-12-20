/**
 * Measurements an agent can read in place of listening: level, loudness, clipping, silence,
 * frequency balance and how closely the hits sit on the tempo grid. Pure functions over decoded PCM.
 */

export interface Pcm {
  sampleRate: number;
  /** One Float32Array per channel, values in -1..1. */
  channels: Float32Array[];
}

/** Decode the 16-bit PCM WAV that `renderWav` writes (also 32-bit float). */
export function decodeWav(bytes: Uint8Array): Pcm {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(view.getUint8(o), view.getUint8(o + 1), view.getUint8(o + 2), view.getUint8(o + 3));
  if (bytes.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let format = 1;
  let channelCount = 2;
  let sampleRate = 48000;
  let bits = 16;
  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = view.getUint16(body, true);
      channelCount = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
    } else if (id === 'data') {
      const bytesPer = bits / 8;
      const frames = Math.floor(Math.min(size, bytes.length - body) / (bytesPer * channelCount));
      const channels = Array.from({ length: channelCount }, () => new Float32Array(frames));
      for (let i = 0; i < frames; i++) {
        for (let c = 0; c < channelCount; c++) {
          const at = body + (i * channelCount + c) * bytesPer;
          channels[c][i] =
            format === 3 && bits === 32
              ? view.getFloat32(at, true)
              : bits === 16
                ? view.getInt16(at, true) / (view.getInt16(at, true) < 0 ? 0x8000 : 0x7fff)
                : 0;
        }
      }
      return { sampleRate, channels };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('WAV has no data chunk');
}

const db = (x: number) => (x > 1e-12 ? 20 * Math.log10(x) : -Infinity);
const round1 = (x: number) => (Number.isFinite(x) ? Math.round(x * 10) / 10 : null);

/** Mono mix, for measurements that do not care about the stereo field. */
function mono(pcm: Pcm): Float32Array {
  const [first, ...rest] = pcm.channels;
  if (!rest.length) return first;
  const out = new Float32Array(first.length);
  for (const ch of pcm.channels) for (let i = 0; i < out.length; i++) out[i] += ch[i] / pcm.channels.length;
  return out;
}

export interface LevelStats {
  peakDb: number | null;
  rmsDb: number | null;
  /** Samples at or beyond full scale (a hard clip leaves several in a row). */
  clippedSamples: number;
}

export function levelStats(pcm: Pcm): LevelStats {
  let peak = 0;
  let sum = 0;
  let clipped = 0;
  let n = 0;
  for (const ch of pcm.channels) {
    for (let i = 0; i < ch.length; i++) {
      const a = Math.abs(ch[i]);
      if (a > peak) peak = a;
      if (a >= 0.9995) clipped++;
      sum += ch[i] * ch[i];
    }
    n += ch.length;
  }
  return { peakDb: round1(db(peak)), rmsDb: round1(db(Math.sqrt(sum / Math.max(1, n)))), clippedSamples: clipped };
}

/** Second-order section, direct form I. */
function biquad(x: Float32Array, [b0, b1, b2, a1, a2]: number[]): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    y[i] = v;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
  }
  return y;
}

/** ITU-R BS.1770 K-weighting coefficients for 48 kHz: high shelf, then high pass. */
const K_SHELF = [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585];
const K_HIGHPASS = [1.0, -2.0, 1.0, -1.99004745483398, 0.99007225036621];

/** Integrated loudness in LUFS (BS.1770 gating); only defined at 48 kHz. Null for silence. */
export function integratedLufs(pcm: Pcm): number | null {
  if (pcm.sampleRate !== 48000) return null;
  const weighted = pcm.channels.map((ch) => biquad(biquad(ch, K_SHELF), K_HIGHPASS));
  const block = 19200; // 400 ms
  const hop = 4800; // 75 % overlap
  const energies: number[] = [];
  for (let start = 0; start + block <= weighted[0].length; start += hop) {
    let e = 0;
    for (const ch of weighted) {
      let s = 0;
      for (let i = start; i < start + block; i++) s += ch[i] * ch[i];
      e += s / block;
    }
    energies.push(e);
  }
  const loudness = (e: number) => -0.691 + 10 * Math.log10(e);
  const absolute = energies.filter((e) => e > 0 && loudness(e) > -70);
  if (!absolute.length) return null;
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const relativeGate = loudness(mean(absolute)) - 10;
  const gated = absolute.filter((e) => loudness(e) > relativeGate);
  return round1(loudness(mean(gated.length ? gated : absolute)));
}

export interface SilentRange {
  fromSeconds: number;
  toSeconds: number;
}

/** Stretches of at least `minSeconds` whose level stays under `thresholdDb`. */
export function silentRanges(pcm: Pcm, thresholdDb = -60, minSeconds = 0.5): SilentRange[] {
  const x = mono(pcm);
  const win = Math.round(pcm.sampleRate * 0.05);
  const ranges: SilentRange[] = [];
  let runStart = -1;
  const close = (endWindow: number) => {
    if (runStart < 0) return;
    const from = (runStart * win) / pcm.sampleRate;
    const to = (endWindow * win) / pcm.sampleRate;
    if (to - from >= minSeconds) ranges.push({ fromSeconds: Math.round(from * 100) / 100, toSeconds: Math.round(to * 100) / 100 });
    runStart = -1;
  };
  const windows = Math.floor(x.length / win);
  for (let w = 0; w < windows; w++) {
    let s = 0;
    for (let i = w * win; i < (w + 1) * win; i++) s += x[i] * x[i];
    const quiet = db(Math.sqrt(s / win)) < thresholdDb;
    if (quiet && runStart < 0) runStart = w;
    else if (!quiet) close(w);
  }
  close(windows);
  return ranges;
}

/** In-place radix-2 FFT. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

const FRAME = 2048;

/** Magnitude spectra (FRAME/2 bins) of Hann-windowed frames, taken every `hop` samples. */
export function stft(x: Float32Array, hop: number): Float32Array[] {
  const win = new Float64Array(FRAME).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (FRAME - 1)));
  const frames: Float32Array[] = [];
  const re = new Float64Array(FRAME);
  const im = new Float64Array(FRAME);
  for (let start = 0; start + FRAME <= x.length; start += hop) {
    for (let i = 0; i < FRAME; i++) { re[i] = x[start + i] * win[i]; im[i] = 0; }
    fft(re, im);
    const mag = new Float32Array(FRAME / 2);
    for (let k = 0; k < mag.length; k++) mag[k] = Math.hypot(re[k], im[k]) / FRAME;
    frames.push(mag);
  }
  return frames;
}

export interface BandBalance {
  /** Share of the signal's energy per band, in dB relative to the whole (0 dB would be all of it). */
  lowDb: number | null;
  midDb: number | null;
  highDb: number | null;
}

/** Energy below 250 Hz, from 250 Hz to 4 kHz and above 4 kHz. */
export function bandBalance(pcm: Pcm): BandBalance {
  const x = mono(pcm);
  const frames = stft(x, FRAME);
  const hz = (k: number) => (k * pcm.sampleRate) / FRAME;
  const sums = [0, 0, 0];
  for (const f of frames) {
    for (let k = 1; k < f.length; k++) {
      const p = f[k] * f[k];
      sums[hz(k) < 250 ? 0 : hz(k) < 4000 ? 1 : 2] += p;
    }
  }
  const total = sums[0] + sums[1] + sums[2];
  const share = (s: number) => (total > 0 && s > 0 ? round1(10 * Math.log10(s / total)) : null);
  return { lowDb: share(sums[0]), midDb: share(sums[1]), highDb: share(sums[2]) };
}

export interface OnsetStats {
  count: number;
  /** Share of hits within `toleranceMs` of the 16th-note grid at the expected tempo, 0 to 1. */
  onGridRatio: number | null;
  toleranceMs: number;
}

/** Hit times in seconds, found as rises in the level envelope (10 ms hops). */
export function detectOnsets(pcm: Pcm): number[] {
  const x = mono(pcm);
  const hop = Math.round(pcm.sampleRate * 0.01);
  const env: number[] = [];
  for (let i = 0; i + hop <= x.length; i += hop) {
    let s = 0;
    for (let j = i; j < i + hop; j++) s += x[j] * x[j];
    env.push(Math.sqrt(s / hop));
  }
  const peak = Math.max(...env, 1e-9);
  const floor = peak * 0.02;
  const onsets: number[] = [];
  let lastOnset = -1;
  for (let i = 1; i < env.length; i++) {
    const rise = env[i] - env[i - 1];
    const prev = Math.max(env[i - 1], floor * 0.5);
    if (env[i] > floor && rise > 0 && env[i] / prev > 2.2 && i - lastOnset > 3) {
      // Walk back to the start of the rise so the time is the attack, not the loudest frame
      let start = i;
      while (start > 1 && env[start - 1] < env[start]) start--;
      onsets.push(((start - 1) * hop) / pcm.sampleRate);
      lastOnset = i;
    }
  }
  return onsets;
}

export function onsetStats(pcm: Pcm, bpm: number, toleranceMs = 30): OnsetStats {
  const onsets = detectOnsets(pcm);
  if (!onsets.length) return { count: 0, onGridRatio: null, toleranceMs };
  const sixteenth = 60 / bpm / 4;
  const near = onsets.filter((t) => {
    const off = t % sixteenth;
    return Math.min(off, sixteenth - off) * 1000 <= toleranceMs;
  }).length;
  return { count: onsets.length, onGridRatio: Math.round((near / onsets.length) * 100) / 100, toleranceMs };
}

export interface Analysis extends LevelStats, BandBalance {
  durationSeconds: number;
  lufs: number | null;
  silentRanges: SilentRange[];
  onsets: OnsetStats;
}

export function analyze(pcm: Pcm, bpm: number): Analysis {
  return {
    durationSeconds: Math.round((pcm.channels[0].length / pcm.sampleRate) * 100) / 100,
    ...levelStats(pcm),
    lufs: integratedLufs(pcm),
    silentRanges: silentRanges(pcm),
    ...bandBalance(pcm),
    onsets: onsetStats(pcm, bpm),
  };
}
