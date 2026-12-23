import { describe, expect, it } from 'vitest';
import type { DrumLane, MelodicNote } from '../types/project';
import { playsSame } from './lane';
import { createLaneSession } from './laneSession';

const move = (id: string, patch: Partial<MelodicNote>) => (notes: MelodicNote[]) =>
  notes.map((n) => (n.id === id ? { ...n, ...patch } : n));

describe('createLaneSession', () => {
  it('shows an 8-step lane in 16 roll steps', () => {
    const s = createLaneSession({ id: 'l', sound: 'bd', steps: [2], length: { 2: 2 } }, { stepsPerBar: 8 });
    expect(s.notes).toMatchObject([{ step: 4, length: 4 }]);
    expect(s.toRollStep(3)).toBe(6);
    expect(s.toRollStep(null)).toBeNull();
  });

  it('an edit returns the lane to write and keeps note ids', () => {
    const s = createLaneSession({ id: 'l', sound: '808', steps: [0, 8] }, { stepsPerBar: 16 });
    const id = s.notes[1].id;
    const out = s.edit(move(id, { pitch: 'eb2', length: 4 }));
    expect(out).toMatchObject({ steps: [0, 8], pitch: { 8: 'eb2' }, length: { 8: 4 } });
    expect(s.lane).toBe(out);
    expect(s.notes[1].id).toBe(id);
  });

  it('adopting its own write is an echo: no rebuild, same notes', () => {
    const s = createLaneSession({ id: 'l', sound: '808', steps: [0, 8] }, { stepsPerBar: 16 });
    const written = s.edit(move(s.notes[0].id, { step: 4 }));
    const before = s.notes;
    expect(s.adopt({ ...written }, { stepsPerBar: 16 })).toBe(false);
    expect(s.notes).toBe(before);
  });

  it('a mono drag over a hit keeps both notes until the gesture ends', () => {
    const s = createLaneSession({ id: 'l', sound: 'sd', steps: [0, 4], pitch: { 4: 'g2' } }, { stepsPerBar: 16 });
    const out = s.edit(move(s.notes[0].id, { step: 4 }));
    // The store already gets one hit per step, the higher pitch winning
    expect(out).toMatchObject({ steps: [4], pitch: { 4: 'g2' } });
    expect(s.notes).toHaveLength(2);
    expect(s.adopt(out, { stepsPerBar: 16 })).toBe(false);
    expect(s.notes).toHaveLength(2);
    // Releasing collapses the notes; the lane itself does not change
    expect(s.settle()).toBe(true);
    expect(s.notes).toHaveLength(1);
    expect(s.lane).toBe(out);
    expect(s.settle()).toBe(false);
  });

  it('on an 8-step lane, a note between grid steps is floored in the lane and snapped on release', () => {
    const s = createLaneSession({ id: 'l', sound: 'bd', steps: [0] }, { stepsPerBar: 8 });
    const out = s.edit(move(s.notes[0].id, { step: 3 }));
    expect(out.steps).toEqual([1]);
    expect(s.notes[0].step).toBe(3);
    expect(s.settle()).toBe(true);
    expect(s.notes[0]).toMatchObject({ step: 2, length: 2 });
    expect(s.lane).toBe(out);
  });

  it('resizing one chord tone resizes the chord', () => {
    const s = createLaneSession({ id: 'p', sound: 'supersaw', steps: [0], pitch: { 0: 'c3,e3,g3' } }, { stepsPerBar: 16 });
    expect(s.poly).toBe(true);
    const out = s.edit(move(s.notes[1].id, { length: 3 }));
    expect(s.notes.map((n) => n.length)).toEqual([3, 3, 3]);
    expect(out).toMatchObject({ pitch: { 0: 'c3,e3,g3' }, length: { 0: 3 } });
    expect(s.settle()).toBe(false);
  });

  it('adopts an external change (undo, copy bar) once', () => {
    const s = createLaneSession({ id: 'l', sound: 'bd', steps: [0] }, { stepsPerBar: 16 });
    const undone: DrumLane = { id: 'l', sound: 'bd', steps: [0, 16], pitch: { 16: 'g1' } };
    expect(s.adopt(undone, { stepsPerBar: 16 })).toBe(true);
    expect(s.notes.map((n) => [n.step, n.pitch])).toEqual([[0, 'c2'], [16, 'g1']]);
    const after = s.notes;
    expect(s.adopt(undone, { stepsPerBar: 16 })).toBe(false);
    expect(s.adopt({ ...undone }, { stepsPerBar: 16 })).toBe(false);
    expect(s.notes).toBe(after);
  });

  it('takes changed sound, gain or mute without rebuilding, and writes them with the next edit', () => {
    const s = createLaneSession({ id: 'l', sound: 'bd', steps: [0] }, { stepsPerBar: 16 });
    const before = s.notes;
    expect(s.adopt({ id: 'l', sound: 'bd', steps: [0], gain: 0.5, muted: true }, { stepsPerBar: 16 })).toBe(false);
    expect(s.notes).toBe(before);
    expect(s.edit((n) => n)).toMatchObject({ gain: 0.5, muted: true });
  });

  it('rebuilds on a new lane id or grid resolution', () => {
    const s = createLaneSession({ id: 'l', sound: 'bd', steps: [2] }, { stepsPerBar: 16 });
    expect(s.adopt({ id: 'm', sound: 'bd', steps: [2] }, { stepsPerBar: 16 })).toBe(true);
    expect(s.adopt({ id: 'm', sound: 'bd', steps: [2] }, { stepsPerBar: 8 })).toBe(true);
    expect(s.notes[0].step).toBe(4);
  });

  it('settles for odd stored lanes without a write', () => {
    const odd: DrumLane[] = [
      { id: 'l', sound: 'sd', steps: [4], chance: { 4: 0.5, 9: 0.25 } }, // orphan chance
      { id: 'l', sound: 'sd', steps: [4], pitch: { 4: 'c2' }, length: { 4: 1 } }, // stored defaults
      { id: 'l', sound: 'sd', steps: [4], pitch: { 7: 'eb2' }, length: { 7: 3 } }, // orphan pitch/length
      { id: 'l', sound: 'sd', steps: [8, 4, 4], pitch: { 8: 'g1' } }, // unsorted, duplicate
      { id: 'l', sound: 'bd', steps: [0], pitch: { 0: 'c2,g2' } }, // chord left on a lane that is no longer poly
    ];
    for (const lane of odd) {
      const s = createLaneSession(lane, { stepsPerBar: 16 });
      expect(s.adopt(lane, { stepsPerBar: 16 })).toBe(false);
      expect(s.settle()).toBe(false);
    }
  });

  it('round-trip law over generated lanes: adopt and echo never rebuild', () => {
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    const pitches = ['c2', 'eb2', 'g1', 'c3,e3,g3', 'f2,c3'];
    for (let i = 0; i < 200; i++) {
      const spb = rand(2) ? 16 : 8;
      const steps = [...new Set(Array.from({ length: rand(6) }, () => rand(spb * 2)))];
      const lane: DrumLane = { id: 'l', sound: rand(2) ? 'supersaw' : '808', steps, pitch: {}, length: {} };
      for (const st of steps) {
        if (rand(2)) lane.pitch![st] = pitches[rand(pitches.length)];
        if (rand(3) === 0) lane.length![st] = 1 + rand(3);
      }
      const s = createLaneSession(lane, { stepsPerBar: spb });
      expect(s.adopt(lane, { stepsPerBar: spb })).toBe(false);
      const written = s.edit((n) => n);
      expect(playsSame(written, lane)).toBe(true);
      expect(s.adopt(written, { stepsPerBar: spb })).toBe(false);
    }
  });

  it('rebuilds only for a lane that plays differently', () => {
    const lane: DrumLane = { id: 'l', sound: 'sd', steps: [4], chance: { 4: 0.5 } };
    const s = createLaneSession(lane, { stepsPerBar: 16 });
    expect(s.adopt({ ...lane, pitch: {} }, { stepsPerBar: 16 })).toBe(false);
    expect(s.adopt({ ...lane, pitch: { 4: 'eb2' } }, { stepsPerBar: 16 })).toBe(true);
    expect(s.adopt({ ...lane, steps: [4, 8], pitch: { 4: 'eb2' } }, { stepsPerBar: 16 })).toBe(true);
  });

  it('on an 8-step lane, a one-step roll note snaps to a full grid step', () => {
    const s = createLaneSession({ id: 'l', sound: 'bd', steps: [2] }, { stepsPerBar: 8 });
    const out = s.edit(move(s.notes[0].id, { step: 13, length: 1 }));
    expect(out.steps).toEqual([6]);
    expect(s.settle()).toBe(true);
    expect(s.notes[0]).toMatchObject({ step: 12, length: 2 });
  });

  describe('chords in poly lanes', () => {
    const synth = (): DrumLane => ({ id: 'p', sound: 'supersaw', steps: [0], pitch: { 0: 'c3,e3' }, length: { 0: 2 } });
    const add = (pitch: string, length = 2) => (notes: MelodicNote[]) => [...notes, { id: 'new', pitch, step: 0, length }];

    it('a new chord tone is kept, the same pitch twice collapses on release', () => {
      const s = createLaneSession(synth(), { stepsPerBar: 16 });
      expect(s.edit(add('g3')).pitch).toEqual({ 0: 'c3,e3,g3' });
      expect(s.settle()).toBe(false);
      expect(s.edit((n) => [...n, { id: 'dup', pitch: 'g3', step: 0, length: 2 }]).pitch).toEqual({ 0: 'c3,e3,g3' });
      expect(s.notes).toHaveLength(4);
      expect(s.settle()).toBe(true);
      expect(s.notes).toHaveLength(3);
    });

    it('shortening one tone shortens the chord', () => {
      const s = createLaneSession(synth(), { stepsPerBar: 16 });
      const out = s.edit(move(s.notes[0].id, { length: 1 }));
      expect(s.notes.map((n) => n.length)).toEqual([1, 1]);
      expect(out.length).toBeUndefined();
    });

    it('a tone dropped onto a chord of another length takes the longest', () => {
      const s = createLaneSession(synth(), { stepsPerBar: 16 });
      const out = s.edit(add('g3', 1));
      expect(s.notes.map((n) => n.length)).toEqual([2, 2, 2]);
      expect(out.length).toEqual({ 0: 2 });
    });
  });
});
