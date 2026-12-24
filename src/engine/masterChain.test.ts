import { describe, expect, it } from 'vitest';
import { DEFAULT_MASTER, masterOf } from '../types/project';
import { Limiter, LOOKAHEAD_SECONDS } from './limiterProcessor.js';
import { softClipSample, widthGains } from './masterChain';

const RATE = 48000;
const run = (input: Float32Array, ceiling: number, on = true) => {
  const limiter = new Limiter(RATE);
  const out = [new Float32Array(input.length), new Float32Array(input.length)];
  let lowest = 1;
  for (let i = 0; i < input.length; i += 128) {
    const block = input.subarray(i, i + 128);
    lowest = Math.min(lowest, limiter.process([block, block], out.map((c) => c.subarray(i, i + 128)), ceiling, 0.1, on));
  }
  return { out: out[0], lowest };
};
const loudest = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const latency = Math.round(RATE * LOOKAHEAD_SECONDS) - 1;

describe('Limiter', () => {
  it('lets nothing past the ceiling, not even the first sample of a hit', () => {
    // Quiet tone, then sudden bursts and single spikes far above full scale
    const input = Float32Array.from({ length: RATE }, (_, i) => Math.sin(i / 7) * (i % 9000 > 6000 ? 3 : 0.2) + (i % 5001 === 0 ? 6 : 0));
    const { out, lowest } = run(input, 0.9);
    expect(loudest(out)).toBeLessThanOrEqual(0.9 + 1e-6);
    expect(loudest(out)).toBeGreaterThan(0.85);
    expect(lowest).toBeLessThan(0.2);
  });

  it('only delays what stays below the ceiling, and everything while it is off', () => {
    const quiet = Float32Array.from({ length: 4800 }, (_, i) => Math.sin(i / 9) * 0.5);
    expect(run(quiet, 0.9).out.slice(latency)).toEqual(quiet.slice(0, quiet.length - latency));
    const loud = quiet.map((v) => v * 4);
    expect(run(loud, 0.9, false).out.slice(latency)).toEqual(loud.slice(0, loud.length - latency));
  });

  it('recovers after a peak, and survives a broken sample', () => {
    const input = new Float32Array(RATE).fill(0.5);
    input[100] = 5;
    input[200] = NaN;
    const { out } = run(input, 0.9);
    expect(out[RATE - 1]).toBeCloseTo(0.5, 3);
    expect(out.every(Number.isFinite)).toBe(true);
  });
});

describe('master section', () => {
  it('clips softly: unchanged when quiet, never past full scale, no step at the knee', () => {
    expect(softClipSample(0.4)).toBe(0.4);
    expect(softClipSample(-0.4)).toBe(-0.4);
    expect(softClipSample(8)).toBeLessThanOrEqual(1);
    expect(softClipSample(0.501) - softClipSample(0.499)).toBeCloseTo(0.002, 5);
  });

  it('widens the difference between the sides and leaves what is in the middle', () => {
    const side = (width: number, l: number, r: number) => widthGains(width).own * l + widthGains(width).other * r;
    for (const width of [0, 1, 2]) expect(side(width, 0.5, 0.5)).toBeCloseTo(0.5);
    expect(side(0, 1, 0)).toBe(0.5);
    expect(side(1, 1, 0)).toBe(1);
    expect(side(2, 1, 0)).toBe(1.5);
  });

  it('fills in and limits what an imported project holds', () => {
    expect(masterOf({})).toEqual(DEFAULT_MASTER);
    const wild = { gain: 1e9, width: NaN, ceiling: 'loud', clip: 1, limit: false } as never;
    expect(masterOf({ master: wild })).toEqual({ ...DEFAULT_MASTER, gain: 2, limit: false });
    expect(masterOf({ master: null as never })).toEqual(DEFAULT_MASTER);
  });
});
