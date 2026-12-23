import { fromLog, toLog } from './Knob';
import { describe, expect, it } from 'vitest';
import { clampValue, dragValue, snap, wheelValue } from './Knob';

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

describe('Knob wheel', () => {
  it('moves one step per notch, up raises, and stays in range', () => {
    expect(wheelValue(0.5, -100, 0, 1, undefined, false)).toBeCloseTo(0.51);
    expect(wheelValue(0.5, 100, 0, 1, undefined, false)).toBeCloseTo(0.49);
    expect(wheelValue(3, -100, 0, 10, 1, false)).toBe(4);
    expect(wheelValue(1, -300, 0, 1, undefined, false)).toBe(1);
    expect(wheelValue(0, 100, 0, 1, undefined, false)).toBe(0);
  });
  it('counts a small trackpad delta as one step, Shift is finer, and a huge delta is capped', () => {
    expect(wheelValue(0.5, -4, 0, 1, undefined, false)).toBeCloseTo(0.51);
    expect(wheelValue(0.5, -100, 0, 1, undefined, true)).toBeCloseTo(0.501);
    expect(wheelValue(0, -5000, 0, 100, undefined, false)).toBe(5);
    expect(wheelValue(0.5, 0, 0, 1, undefined, false)).toBe(0.5);
  });
});

describe('logarithmic travel', () => {
  it('gives every octave the same distance and comes back exactly', () => {
    expect(toLog(200, 100, 1600)).toBeCloseTo(0.25);
    expect(toLog(400, 100, 1600)).toBeCloseTo(0.5);
    for (const v of [60, 500, 8000]) expect(fromLog(toLog(v, 60, 8000), 60, 8000)).toBeCloseTo(v);
  });
});
