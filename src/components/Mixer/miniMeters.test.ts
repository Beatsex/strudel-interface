import { describe, expect, it } from 'vitest';
import { bandColor, levelColor } from './MiniMetersDock';

describe('MiniMeters colours', () => {
  it('colours lows red, mids green, highs blue, strongest band at full brightness', () => {
    expect(bandColor(1, 0, 0)).toEqual([255, 60, 60]);
    expect(bandColor(0, 1, 0)).toEqual([60, 255, 60]);
    expect(bandColor(0, 0, 1)).toEqual([60, 60, 255]);
    expect(bandColor(0, 0, 0)).toEqual([60, 60, 60]);
  });
  it('level colour goes green, amber from -12 dB, red from -3 dB', () => {
    expect(levelColor(-20)).toBe('#22c55e');
    expect(levelColor(-6)).toBe('#f59e0b');
    expect(levelColor(0)).toBe('#ef4444');
  });
});
