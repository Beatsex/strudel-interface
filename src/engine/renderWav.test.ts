import { describe, expect, it } from 'vitest';
import { scheduleDucks } from './renderWav';

type Step = [kind: 'set' | 'ramp', value: number, time: number];

function record(hits: Parameters<typeof scheduleDucks>[1]): Step[] {
  const steps: Step[] = [];
  const param = {
    setValueAtTime: (v: number, t: number) => void steps.push(['set', v, t]),
    exponentialRampToValueAtTime: (v: number, t: number) => void steps.push(['ramp', v, t]),
  };
  scheduleDucks(param as unknown as AudioParam, hits);
  return steps;
}
const hit = (t: number, depth = 1, attack = 0.1) => ({ t, onset: 0, attack, depth });

describe('ducking in exports', () => {
  it('ducks a hit at time 0 and rises back to full level', () => {
    expect(record([hit(0)])).toEqual([['set', 0.01, 0], ['ramp', 1, 0.1]]);
  });

  it('drops just before a later hit, as live playback does', () => {
    const steps = record([hit(1, 0.25)]);
    expect(steps.map((s) => s[0])).toEqual(['set', 'ramp', 'ramp']);
    expect(steps[0]).toEqual(['set', 1, 0.99]);
    expect(steps[1]).toEqual(['ramp', 0.5, 1]);
    expect(steps[2][2]).toBeCloseTo(1.1);
  });

  it('lets the next hit cut the rise short at the level it had reached', () => {
    const steps = record([hit(1, 1, 1), hit(1.51, 1, 1)]);
    const cut = steps[2];
    expect(cut[2]).toBeCloseTo(1.5);
    expect(cut[1]).toBeCloseTo(0.1); // halfway from 0.01 to 1 on an exponential curve
    expect(steps[3]).toEqual(['set', cut[1], cut[2]]);
  });

  it('never goes back in time, whatever the order and spacing of the hits', () => {
    const steps = record([hit(0.5), hit(0), hit(0.5), hit(0.505), hit(0.004), hit(2)]);
    const times = steps.map((s) => s[2]);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(steps.every((s) => s[1] > 0 && s[1] <= 1)).toBe(true);
    expect(steps.at(-1)![1]).toBe(1);
  });
});
