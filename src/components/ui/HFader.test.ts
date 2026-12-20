import { describe, expect, it } from 'vitest';
import { faderDrag, faderWheel } from './HFader';

describe('HFader', () => {
  it('drags across the width, Shift ten times finer, clamped', () => {
    expect(faderDrag(0.5, 28, 56, false)).toBeCloseTo(1);
    expect(faderDrag(0.5, 28, 56, true)).toBeCloseTo(0.55);
    expect(faderDrag(0.1, -100, 56, false)).toBe(0);
  });
  it('wheel moves half a dB per notch and comes up from silence at -60 dB', () => {
    expect(20 * Math.log10(faderWheel(1, -100, false))).toBeCloseTo(0.5);
    expect(20 * Math.log10(faderWheel(1, 100, true))).toBeCloseTo(-0.1);
    expect(20 * Math.log10(faderWheel(0, -100, false))).toBeCloseTo(-59.5);
    expect(faderWheel(10 ** (-59.8 / 20), 100, false)).toBe(0);
    expect(faderWheel(2, -100, false)).toBe(2);
  });
});
