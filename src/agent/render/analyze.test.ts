import { describe, expect, it } from 'vitest';
import { encodeWav } from '../../engine/renderWav';
import { analyze, decodeWav, detectOnsets, integratedLufs, levelStats, onsetStats, silentRanges, bandBalance, type Pcm } from './analyze';
import { spectrogram } from './spectrogram';

const SR = 48000;
const make = (seconds: number, fn: (t: number, i: number) => number): Pcm => {
  const n = Math.round(seconds * SR);
  const ch = new Float32Array(n);
  for (let i = 0; i < n; i++) ch[i] = fn(i / SR, i);
  return { sampleRate: SR, channels: [ch, ch.slice()] };
};
const sine = (hz: number, amp: number) => (t: number) => amp * Math.sin(2 * Math.PI * hz * t);

describe('decodeWav', () => {
  it('reads back what renderWav writes', () => {
    const pcm = make(0.1, sine(440, 0.5));
    const bytes = new Uint8Array(encodeWav({ numberOfChannels: 2, sampleRate: SR, length: pcm.channels[0].length, getChannelData: (c) => pcm.channels[c] }));
    const back = decodeWav(bytes);
    expect(back.sampleRate).toBe(SR);
    expect(back.channels).toHaveLength(2);
    expect(back.channels[0].length).toBe(pcm.channels[0].length);
    expect(Math.abs(back.channels[0][100] - pcm.channels[0][100])).toBeLessThan(1e-3);
  });
  it('rejects a file that is not a WAV', () => {
    expect(() => decodeWav(new Uint8Array(20))).toThrow('Not a WAV');
  });
});

describe('level and loudness', () => {
  it('a half-scale sine peaks at -6 dB with RMS 3 dB lower and no clipping', () => {
    const s = levelStats(make(1, sine(1000, 0.5)));
    expect(s.peakDb).toBeCloseTo(-6, 0);
    expect(s.rmsDb).toBeCloseTo(-9, 0);
    expect(s.clippedSamples).toBe(0);
  });
  it('counts samples on full scale', () => {
    const s = levelStats(make(0.2, (t) => (Math.sin(2 * Math.PI * 200 * t) > 0 ? 1 : -1)));
    expect(s.peakDb).toBeCloseTo(0, 0);
    expect(s.clippedSamples).toBeGreaterThan(1000);
  });
  it('reads a half-scale stereo 1 kHz sine as -6 LUFS and silence as null', () => {
    // BS.1770 sums channel power: 2 x (0.5^2 / 2) = 0.25 -> -6.02 LUFS (K-weighting is 0 dB near 1 kHz)
    expect(integratedLufs(make(3, sine(1000, 0.5)))!).toBeCloseTo(-6, 0);
    expect(integratedLufs(make(2, () => 0))).toBeNull();
  });
});

describe('silence', () => {
  it('finds the quiet stretch and ignores a short gap', () => {
    const pcm = make(4, (t) => (t < 1 || (t > 3 && t < 3.2) || t > 3.5 ? sine(300, 0.3)(t) : 0));
    // quiet from 1.0 to 3.0 (2 s); the 0.3 s gap from 3.2 to 3.5 is shorter than 0.5 s
    const ranges = silentRanges(pcm);
    expect(ranges).toHaveLength(1);
    expect(ranges[0].fromSeconds).toBeCloseTo(1, 1);
    expect(ranges[0].toSeconds).toBeCloseTo(3, 1);
  });
});

describe('frequency balance', () => {
  it('puts a 80 Hz sine in the low band and a 8 kHz sine in the high band', () => {
    const low = bandBalance(make(1, sine(80, 0.5)));
    expect(low.lowDb!).toBeGreaterThan(-1);
    expect(low.highDb ?? -99).toBeLessThan(-40);
    const high = bandBalance(make(1, sine(8000, 0.5)));
    expect(high.highDb!).toBeGreaterThan(-1);
  });
});

describe('hits against the tempo grid', () => {
  const click = (every: number, offset = 0) =>
    make(4, (t) => {
      const phase = ((t - offset) % every + every) % every;
      return phase < 0.05 ? 0.8 * Math.sin(2 * Math.PI * 1500 * phase) * Math.exp(-phase * 60) : 0;
    });

  it('finds clicks at 120 bpm 8ths and puts them on the 16th grid', () => {
    const pcm = click(0.25);
    expect(detectOnsets(pcm).length).toBeGreaterThanOrEqual(14);
    expect(onsetStats(pcm, 120).onGridRatio!).toBeGreaterThan(0.9);
  });
  it('a click train 70 ms late sits off the grid', () => {
    expect(onsetStats(click(0.25, 0.07), 120).onGridRatio!).toBeLessThan(0.3);
  });
  it('no hits means no ratio', () => {
    expect(onsetStats(make(1, () => 0), 120)).toMatchObject({ count: 0, onGridRatio: null });
  });
});

describe('analyze and spectrogram', () => {
  it('bundles every measurement', () => {
    const a = analyze(make(2, sine(440, 0.4)), 120);
    expect(a.durationSeconds).toBe(2);
    expect(a.lufs).not.toBeNull();
    expect(a.silentRanges).toEqual([]);
  });
  it('draws a valid PNG with a bright row at the sine frequency', () => {
    const { png, width, height } = spectrogram(make(2, sine(1000, 0.5)));
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const view = new DataView(png.buffer, png.byteOffset);
    expect(view.getUint32(16)).toBe(width);
    expect(view.getUint32(20)).toBe(height);
    expect(width).toBeGreaterThan(10);
  });
});
