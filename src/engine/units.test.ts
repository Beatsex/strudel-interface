import { describe, expect, it } from 'vitest';
import { faderToGain, formatDb, formatSeconds, gainToFader } from './units';

describe('formatDb', () => {
  it('converts linear gain to dB with a real minus sign', () => {
    expect(formatDb(1)).toBe('0.0 dB');
    expect(formatDb(0.9)).toBe('−0.9 dB');
    expect(formatDb(0.5)).toBe('−6.0 dB');
    expect(formatDb(1.5)).toBe('+3.5 dB');
  });
  it('shows silence as minus infinity', () => {
    expect(formatDb(0)).toBe('−∞ dB');
    expect(formatDb(NaN)).toBe('−∞ dB');
  });
});

describe('formatSeconds', () => {
  it('uses ms below one second and s above', () => {
    expect(formatSeconds(0.002)).toBe('2 ms');
    expect(formatSeconds(0.25)).toBe('250 ms');
    expect(formatSeconds(0.999)).toBe('999 ms');
    expect(formatSeconds(1)).toBe('1.00 s');
    expect(formatSeconds(1.5)).toBe('1.50 s');
  });
});

describe('fader law', () => {
  it('puts unity at ~71%, +6 dB at the top and silence at the bottom', () => {
    expect(faderToGain(gainToFader(1))).toBeCloseTo(1);
    expect(gainToFader(1)).toBeCloseTo(0.7071, 3);
    expect(formatDb(faderToGain(1))).toBe('+6.0 dB');
    expect(faderToGain(0)).toBe(0);
  });
  it('round-trips stored gains and clamps out-of-range input', () => {
    for (const g of [0, 0.25, 0.9, 1.4, 2]) expect(faderToGain(gainToFader(g))).toBeCloseTo(g);
    expect(gainToFader(5)).toBe(1);
    expect(faderToGain(-1)).toBe(0);
  });
});
