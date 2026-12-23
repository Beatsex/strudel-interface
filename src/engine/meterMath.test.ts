import { describe, expect, it } from 'vitest';
import { SILENT_LEVEL, avgDb, correlation, dbToUnit, formatMeterDb, freqToUnit, holdPeak, meterUnit, nextLevel, peakRms, toDb, unitToBin } from './meterMath';

const sine = (n: number, amp = 1, phase = 0) => Float32Array.from({ length: n }, (_, i) => amp * Math.sin((2 * Math.PI * i) / 64 + phase));

describe('meterMath', () => {
  it('measures peak and RMS (sine RMS = peak / sqrt 2)', () => {
    const { peak, rms } = peakRms(sine(1024, 0.5));
    expect(peak).toBeCloseTo(0.5, 2);
    expect(rms).toBeCloseTo(0.5 / Math.SQRT2, 2);
  });
  it('converts to dB with a floor', () => {
    expect(toDb(1)).toBeCloseTo(0);
    expect(toDb(0.5)).toBeCloseTo(-6.02, 1);
    expect(toDb(0)).toBe(-90);
    expect(formatMeterDb(-90)).toBe('−∞');
    expect(formatMeterDb(-3.04)).toBe('−3.0');
  });
  it('correlation: mono +1, inverted -1, quadrature ~0, silence +1', () => {
    const a = sine(1024);
    expect(correlation(a, a)).toBeCloseTo(1);
    expect(correlation(a, a.map((v) => -v))).toBeCloseTo(-1);
    expect(correlation(a, sine(1024, 1, Math.PI / 2))).toBeCloseTo(0, 1);
    expect(correlation(new Float32Array(64), new Float32Array(64))).toBe(1);
  });
  it('averages dB in the power domain', () => {
    expect(avgDb(-6, -6)).toBeCloseTo(-6);
    expect(avgDb(0, -90)).toBeCloseTo(-3.01, 1);
  });
  it('log axis maps 40 Hz..16 kHz to 0..1 and back to bins', () => {
    expect(freqToUnit(40)).toBeCloseTo(0);
    expect(freqToUnit(16000)).toBeCloseTo(1);
    expect(unitToBin(0, 48000, 2048)).toBeCloseTo((40 * 2048) / 48000);
  });
  it('peak hold rises at once and decays over time', () => {
    expect(holdPeak(-60, -10, 0.016)).toBe(-10);
    expect(holdPeak(-10, -90, 0.5)).toBeCloseTo(-20);
  });
  it('scales dB to 0..1', () => {
    expect(dbToUnit(-45)).toBeCloseTo(0.5);
    expect(dbToUnit(10)).toBe(1);
  });
  it('reads both channels in dBFS, falls 24 dB per second and holds the highest peak', () => {
    const hit = nextLevel(SILENT_LEVEL, sine(1024, 0.5), sine(1024, 0.25), 0.016);
    expect(hit.l).toBeCloseTo(-6.02, 1);
    expect(hit.r).toBeCloseTo(-12.04, 1);
    const later = nextLevel(hit, new Float32Array(8), new Float32Array(8), 0.5);
    expect(later.l).toBeCloseTo(hit.l - 12);
    expect(later.peak).toBe(hit.peak);
    expect(meterUnit(6)).toBe(1);
    expect(meterUnit(-60)).toBe(0);
    expect(formatMeterDb(-0.04)).toBe('0.0');
  });
});
