import { describe, expect, it } from 'vitest';
import { adsrPoints, filterGainDb, logUnit, shapeK, softClip, transferPoints, unitLog, waveformPoints } from './curves';

describe('adsrPoints', () => {
  it('rises to the top, falls to sustain, holds, then releases to the floor', () => {
    const p = adsrPoints(0.1, 0.2, 0.5, 0.3, 100, 40);
    expect(p[0]).toEqual([0, 40]);
    expect(p[1][1]).toBe(0);
    expect(p[2][1]).toBeCloseTo(20);
    expect(p[3][1]).toBeCloseTo(20);
    expect(p[4]).toEqual([100, 40]);
    expect(p[1][0]).toBeLessThan(p[2][0]);
  });
  it('a longer attack moves the peak right', () => {
    expect(adsrPoints(0.5, 0.2, 0.5, 0.3, 100, 40)[1][0]).toBeGreaterThan(adsrPoints(0.05, 0.2, 0.5, 0.3, 100, 40)[1][0]);
  });
});

describe('waveformPoints', () => {
  it('square swings to both rails and sine starts at the middle', () => {
    const sq = waveformPoints('square', 100, 40).map((p) => p[1]);
    expect(Math.min(...sq)).toBeCloseTo(1);
    expect(Math.max(...sq)).toBeCloseTo(39);
    expect(waveformPoints('sine', 100, 40)[0][1]).toBeCloseTo(20);
  });
  it('pulse width changes the duty cycle', () => {
    const duty = (pw: number) => waveformPoints('pulse', 100, 40, pw, 200).filter((p) => p[1] < 20).length;
    expect(duty(0.25)).toBeLessThan(duty(0.75));
  });
});

describe('filterGainDb', () => {
  it('low-pass passes lows, cuts highs, and 24db cuts twice as hard', () => {
    expect(filterGainDb('lpf', 50, 1000, 0)).toBeCloseTo(0, 1);
    const one = filterGainDb('lpf', 8000, 1000, 0, '12db');
    expect(one).toBeLessThan(-30);
    expect(filterGainDb('lpf', 8000, 1000, 0, '24db')).toBeCloseTo(one * 2, 5);
  });
  it('resonance lifts the cutoff by about q dB', () => {
    expect(filterGainDb('lpf', 1000, 1000, 12)).toBeCloseTo(12, 0);
  });
  it('high-pass mirrors it and band-pass peaks at the centre', () => {
    expect(filterGainDb('hpf', 20000, 1000, 0)).toBeCloseTo(0, 1);
    expect(filterGainDb('hpf', 50, 1000, 0)).toBeLessThan(-30);
    expect(filterGainDb('bpf', 1000, 1000, 4)).toBeGreaterThan(filterGainDb('bpf', 4000, 1000, 4));
  });
});

describe('waveshaper', () => {
  it('is the identity at k = 0 and saturates harder with more drive', () => {
    expect(softClip(0.5, 0)).toBeCloseTo(0.5);
    expect(softClip(0.5, 4)).toBeGreaterThan(softClip(0.5, 1));
    expect(softClip(1, 7)).toBeCloseTo(1);
  });
  it('maps the shape amount to k like superdough', () => {
    expect(shapeK(0)).toBe(0);
    expect(shapeK(0.5)).toBeCloseTo(2);
  });
  it('transfer curve is odd-symmetric', () => {
    const p = transferPoints(2, 100, 40);
    expect(p[0][1] + p[p.length - 1][1]).toBeCloseTo(40);
  });
});

describe('log axis', () => {
  it('round-trips', () => {
    expect(unitLog(logUnit(900, 40, 16000), 40, 16000)).toBeCloseTo(900);
  });
});
