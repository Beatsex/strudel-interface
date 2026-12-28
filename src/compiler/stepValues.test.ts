import { m } from '@strudel/mini';
import { describe, expect, it } from 'vitest';
import { createDefaultGrid, type DrumLane } from '../types/project';
import { compileGridLayers } from './compileGrid';
import { duplicateLaneBar, setStep, setStepValue } from './lane';

const grid = (lane: Partial<DrumLane>) => ({ ...createDefaultGrid('drums'), drumLanes: [{ id: 'l', sound: 'hh', steps: [0, 4], ...lane }] });
type Hap = { hasOnset: () => boolean; whole: { begin: unknown }; value: unknown };
const onsets = (pattern: string) =>
  (m(pattern) as unknown as { queryArc: (a: number, b: number) => Hap[] }).queryArc(0, 1).filter((h) => h.hasOnset()).map((h) => [Number(h.whole.begin), h.value] as [number, unknown]);

describe('loudness and rolls per step', () => {
  it('leaves a Lane without them as it was', () => {
    expect(compileGridLayers(grid({ velocity: {}, roll: {} }))).toEqual(compileGridLayers(grid({})));
  });

  it('plays a roll inside its step', () => {
    const [layer] = compileGridLayers(grid({ roll: { 4: 3, 0: 99 } }));
    expect(onsets(layer.mini).map(([at]) => Math.round(at * 48))).toEqual([0, 12, 13, 14]);
  });

  it('writes a loudness per step, the Lane’s volume included', () => {
    const [layer] = compileGridLayers(grid({ gain: 0.8, velocity: { 4: 0.5 } }));
    expect(layer.velocity).toBe(1);
    expect(layer.note).toBeUndefined();
    expect(onsets(layer.velocities!)).toEqual([[0, 0.8], [0.25, 0.4]]);
  });

  it('travels with the step when a bar is copied, and goes with a removed step', () => {
    const lane = setStepValue(setStepValue(grid({}).drumLanes[0], 'roll', 4, 2), 'velocity', 4, 0.5);
    const copied = duplicateLaneBar(lane, 0, 1, 16);
    expect([copied.roll, copied.velocity]).toEqual([{ 4: 2, 20: 2 }, { 4: 0.5, 20: 0.5 }]);
    expect(setStep(lane, 4, false).roll).toEqual({});
  });
});
