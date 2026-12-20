import { describe, expect, it } from 'vitest';
import { clampValue, dragValue, snap } from './Knob';

describe('Knob maths', () => {
  it('maps 200 px of drag to the full range', () => {
    expect(dragValue(0, 200, 0, 1, false)).toBeCloseTo(1);
    expect(dragValue(0.5, -100, 0, 1, false)).toBeCloseTo(0);
  });
  it('Shift drags 10x finer', () => {
    expect(dragValue(0, 100, 0, 1, true)).toBeCloseTo(0.05);
  });
  it('clamps to the range', () => {
    expect(dragValue(0.9, 500, 0, 1, false)).toBe(1);
    expect(clampValue(-3, 0, 2)).toBe(0);
  });
  it('snaps to a step from the minimum', () => {
    expect(snap(2.4, 1, 0)).toBe(2);
    expect(snap(2.6, 1, 0)).toBe(3);
    expect(snap(0.37, undefined, 0)).toBe(0.37);
  });
});
