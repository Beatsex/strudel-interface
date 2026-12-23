import { describe, expect, it } from 'vitest';
import { bandLevels } from './hydraView';

describe('bandLevels', () => {
  it('puts a tone in its band and silence at 0', () => {
    const spectrum = new Float32Array(2048).fill(-Infinity);
    expect(bandLevels(spectrum, 48000)).toEqual([0, 0, 0, 0]);
    spectrum[Math.round(1000 / (24000 / 2048))] = -20;
    expect(bandLevels(spectrum, 48000)).toEqual([0, 0, 1, 0]);
  });
});
