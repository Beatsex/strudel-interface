import { describe, expect, it } from 'vitest';
import {
  clearBar,
  DEFAULT_LENGTH,
  DEFAULT_PITCH,
  duplicateLaneBar,
  firstSound,
  hasStepCollision,
  isPolyLane,
  isTunedLane,
  laneNeedsResync,
  laneToNotes,
  notesToLane,
  playsSame,
  remapLaneSteps,
  scaleNotes,
  setStep,
  stepLength,
  stepPitch,
  syncChordLengths,
  updateLane,
  withoutStep,
} from './lane';
import { compileGridToMini } from './compileGrid';
import { createDefaultGrid } from '../types/project';
import type { ClipGrid, DrumLane } from '../types/project';

describe('lane', () => {
  it('withoutStep drops the step and its pitch, length and chance', () => {
    const lane = { id: 'l', sound: 'bd', steps: [0, 4], pitch: { 4: 'eb2' }, length: { 4: 3 }, chance: { 4: 0.5 } };
    expect(withoutStep(lane, 4)).toEqual({ id: 'l', sound: 'bd', steps: [0], pitch: {}, length: {}, chance: {} });
  });
  it('remapLaneSteps moves pitch with its hit and scales length', () => {
    const lane = { id: 'l', sound: 'bd', steps: [2], pitch: { 2: 'g1' }, length: { 2: 4 } };
    expect(remapLaneSteps(lane, 16, 8)).toMatchObject({ steps: [1], pitch: { 1: 'g1' }, length: { 1: 2 } });
    expect(remapLaneSteps(lane, 8, 16)).toMatchObject({ steps: [4], pitch: { 4: 'g1' }, length: { 4: 8 } });
  });
  it('remapLaneSteps keeps the later hit on a collision', () => {
    const lane = { id: 'l', sound: 'bd', steps: [0, 1], pitch: { 0: 'c3', 1: 'e3' } };
    expect(remapLaneSteps(lane, 16, 8)).toMatchObject({ steps: [0], pitch: { 0: 'e3' } });
  });
  it('isTunedLane needs a pitch or length entry', () => {
    expect(isTunedLane({ id: 'l', sound: 'bd', steps: [0], pitch: {} })).toBe(false);
    expect(isTunedLane({ id: 'l', sound: 'bd', steps: [0], length: { 0: 2 } })).toBe(true);
  });
  it('round-trips a lane through notes', () => {
    const lane = { id: 'l', sound: '808', steps: [0, 8], pitch: { 8: 'eb2' }, length: { 8: 4 } };
    expect(notesToLane(lane, laneToNotes(lane))).toEqual(lane);
  });
  it('keeps one hit per step, the higher pitch wins', () => {
    const lane = { id: 'l', sound: '808', steps: [] };
    const out = notesToLane(lane, [
      { id: 'a', pitch: 'c2', step: 4, length: 1 },
      { id: 'b', pitch: 'g2', step: 4, length: 2 },
    ]);
    expect(out).toMatchObject({ steps: [4], pitch: { 4: 'g2' }, length: { 4: 2 } });
  });
  it('laneNeedsResync only fires on external lane changes', () => {
    const lane = { id: 'l', sound: 'sd', steps: [4], chance: { 4: 0.5 } };
    // Local ids differ from laneToNotes ids, and empty maps equal missing ones
    const local = [{ id: 'nt_x', pitch: 'c2', step: 4, length: 1 }];
    expect(laneNeedsResync({ ...lane, pitch: {} }, local)).toBe(false);
    expect(laneNeedsResync({ ...lane, steps: [4, 8] }, local)).toBe(true);
    expect(laneNeedsResync({ ...lane, pitch: { 4: 'eb2' } }, local)).toBe(true);
  });
  it('laneNeedsResync settles for odd stored lanes', () => {
    const odd: DrumLane[] = [
      { id: 'l', sound: 'sd', steps: [4], chance: { 4: 0.5, 9: 0.25 } }, // orphan chance
      { id: 'l', sound: 'sd', steps: [4], pitch: { 4: 'c2' }, length: { 4: 1 } }, // stored defaults
      { id: 'l', sound: 'sd', steps: [4], pitch: { 7: 'eb2' }, length: { 7: 3 } }, // orphan pitch/length
      { id: 'l', sound: 'sd', steps: [8, 4, 4], pitch: { 8: 'g1' } }, // unsorted, duplicate
    ];
    for (const lane of odd) expect(laneNeedsResync(lane, laneToNotes(lane))).toBe(false);
  });
  it('a same-step collision is not a resync, but hasStepCollision sees it', () => {
    const lane = { id: 'l', sound: 'sd', steps: [4], pitch: { 4: 'g2' } };
    const notes = [
      { id: 'a', pitch: 'g2', step: 4, length: 1 },
      { id: 'b', pitch: 'c2', step: 4, length: 1 },
    ];
    expect(laneNeedsResync(lane, notes)).toBe(false);
    expect(hasStepCollision(notes)).toBe(true);
    expect(hasStepCollision(notes.slice(0, 1))).toBe(false);
  });
  it('scaleNotes maps an 8-step lane onto the 16-step roll and back', () => {
    const lane = { id: 'l', sound: 'bd', steps: [2] };
    expect(scaleNotes(laneToNotes(lane), 2)).toMatchObject([{ step: 4, length: 2 }]);
    const drawn = [{ id: 'n', pitch: 'c2', step: 12, length: 2 }];
    expect(notesToLane(lane, scaleNotes(drawn, 0.5))).toMatchObject({ steps: [6] });
    expect(scaleNotes([{ id: 'n', pitch: 'c2', step: 13, length: 1 }], 0.5)).toMatchObject([{ step: 6, length: 1 }]);
  });
  it('an untuned lane stays untuned after removing a step and switching 8 -> 16', () => {
    const lane = { id: 'l', sound: 'oh', steps: [0, 2, 4] };
    const out = remapLaneSteps(withoutStep(lane, 4), 8, 16);
    expect(isTunedLane(out)).toBe(false);
    const grid = { ...createDefaultGrid('drums'), stepsPerBar: 16 as const, drumLanes: [out] };
    expect(compileGridToMini(grid)).not.toContain('@');
  });
  it('duplicateLaneBar copies pitch and length and clears stale destination data', () => {
    const lane = { id: 'l', sound: '808', steps: [0, 4, 9], pitch: { 0: 'eb2', 9: 'g1' }, length: { 4: 3 }, chance: { 9: 0.5 } };
    expect(duplicateLaneBar(lane, 0, 1, 8)).toEqual({
      id: 'l', sound: '808', steps: [0, 4, 8, 12],
      pitch: { 0: 'eb2', 8: 'eb2' }, length: { 4: 3, 12: 3 }, chance: {},
    });
  });
  it('duplicateLaneBar leaves the input lane untouched', () => {
    const lane = { id: 'l', sound: 'bd', steps: [0], pitch: { 0: 'eb2' } };
    duplicateLaneBar(lane, 0, 1, 16);
    expect(lane).toEqual({ id: 'l', sound: 'bd', steps: [0], pitch: { 0: 'eb2' } });
  });

  describe('chords in poly lanes', () => {
    const synth = (extra: Partial<DrumLane> = {}): DrumLane => ({ id: 's', sound: 'sawtooth', steps: [], ...extra });

    it('isPolyLane: oscillators, soundfonts and wavetables yes, samples no', () => {
      expect(isPolyLane(synth())).toBe(true);
      expect(isPolyLane(synth({ sound: 'gm_piano' }))).toBe(true);
      expect(isPolyLane(synth({ sound: 'wt_flute' }))).toBe(true);
      expect(isPolyLane({ id: 'l', sound: 'bd', steps: [] })).toBe(false);
      expect(isPolyLane({ id: 'l', sound: 'hh|oh', steps: [] })).toBe(false);
    });
    it('keeps every distinct pitch on a step, lowest first, with the longest length', () => {
      const out = notesToLane(synth(), [
        { id: 'a', pitch: 'g3', step: 0, length: 2 },
        { id: 'b', pitch: 'c3', step: 0, length: 4 },
        { id: 'c', pitch: 'eb3', step: 0, length: 2 },
        { id: 'd', pitch: 'c3', step: 0, length: 4 }, // duplicate pitch
      ]);
      expect(out).toMatchObject({ steps: [0], pitch: { 0: 'c3,eb3,g3' }, length: { 0: 4 } });
    });
    it('round-trips a chord through notes', () => {
      const lane = synth({ steps: [0, 8], pitch: { 0: 'c3,eb3,g3', 8: 'c2,g2' }, length: { 0: 4 } });
      const notes = laneToNotes(lane);
      expect(notes.filter((n) => n.step === 0).map((n) => n.pitch)).toEqual(['c3', 'eb3', 'g3']);
      expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
      expect(notesToLane(lane, notes)).toEqual(lane);
      expect(laneNeedsResync(lane, notes)).toBe(false);
    });
    it('a lone root note stays an unstored default, a root + fifth is stored', () => {
      expect(notesToLane(synth(), [{ id: 'a', pitch: 'c2', step: 0, length: 1 }]).pitch).toBeUndefined();
      expect(notesToLane(synth(), [
        { id: 'a', pitch: 'c2', step: 0, length: 1 },
        { id: 'b', pitch: 'g2', step: 0, length: 1 },
      ]).pitch).toEqual({ 0: 'c2,g2' });
    });
    it('a chord left on a lane that is no longer poly shows its highest tone and settles', () => {
      const lane: DrumLane = { id: 'l', sound: 'bd', steps: [0], pitch: { 0: 'c2,g2' } };
      expect(laneToNotes(lane)).toMatchObject([{ pitch: 'g2' }]);
      expect(laneNeedsResync(lane, laneToNotes(lane))).toBe(false);
    });
    it('hasStepCollision: chords are fine, same pitch twice or unequal chord lengths are not', () => {
      const note = (id: string, pitch: string, length = 1) => ({ id, pitch, step: 0, length });
      expect(hasStepCollision([note('a', 'c3'), note('b', 'e3')], true)).toBe(false);
      expect(hasStepCollision([note('a', 'c3'), note('b', 'c3')], true)).toBe(true);
      expect(hasStepCollision([note('a', 'c3', 1), note('b', 'e3', 3)], true)).toBe(true);
      expect(hasStepCollision([note('a', 'c3'), note('b', 'e3')])).toBe(true);
    });
    it('syncChordLengths gives the chord the length of the tone just resized', () => {
      const prev = [
        { id: 'a', pitch: 'c3', step: 0, length: 2 },
        { id: 'b', pitch: 'e3', step: 0, length: 2 },
        { id: 'c', pitch: 'c3', step: 8, length: 1 },
      ];
      const next = prev.map((n) => (n.id === 'b' ? { ...n, length: 5 } : n));
      expect(syncChordLengths(prev, next).map((n) => n.length)).toEqual([5, 5, 1]);
      // shortening works too
      expect(syncChordLengths(prev, prev.map((n) => (n.id === 'a' ? { ...n, length: 1 } : n))).map((n) => n.length)).toEqual([1, 1, 1]);
      // a tone dropped onto a chord of another length: the longest wins
      const joined = [...prev.slice(0, 2), { id: 'c', pitch: 'g3', step: 0, length: 1 }];
      expect(syncChordLengths(prev, joined).map((n) => n.length)).toEqual([2, 2, 2]);
    });
  });

  describe('step helpers', () => {
    const lane: DrumLane = { id: 'l', sound: 'bd', steps: [0, 4, 20], pitch: { 4: 'eb2' }, length: { 4: 3 }, chance: { 4: 0.5 } };

    it('stepPitch and stepLength fall back to the sample root and one step', () => {
      expect(stepPitch(lane, 0)).toBe(DEFAULT_PITCH);
      expect(stepPitch(lane, 4)).toBe('eb2');
      expect(stepLength(lane, 0)).toBe(DEFAULT_LENGTH);
      expect(stepLength(lane, 4)).toBe(3);
    });

    it('firstSound takes the first alternative of a random choice', () => {
      expect(firstSound('hh|oh')).toBe('hh');
      expect(firstSound(' sawtooth ')).toBe('sawtooth');
    });

    it('setStep adds sorted, ignores a repeat and removes with the step data', () => {
      expect(setStep({ ...lane, steps: [0, 8] }, 4, true).steps).toEqual([0, 4, 8]);
      expect(setStep(lane, 4, true)).toBe(lane);
      expect(setStep(lane, 7, false)).toBe(lane);
      expect(setStep(lane, 4, false)).toEqual({ id: 'l', sound: 'bd', steps: [0, 20], pitch: {}, length: {}, chance: {} });
    });

    it('a step switched off and on again starts fresh at the sample root', () => {
      const back = setStep(setStep(lane, 4, false), 4, true);
      expect(stepPitch(back, 4)).toBe(DEFAULT_PITCH);
      expect(stepLength(back, 4)).toBe(DEFAULT_LENGTH);
    });

    it('clearBar removes only that bar, 8 or 16 steps wide', () => {
      expect(clearBar(lane, 0, 16).steps).toEqual([20]);
      expect(clearBar(lane, 1, 16).steps).toEqual([0, 4]);
      expect(clearBar(lane, 2, 8).steps).toEqual([0, 4]);
    });

    it('updateLane changes one lane and hands back the grid itself for an unknown id', () => {
      const grid: ClipGrid = { ...createDefaultGrid('drums'), drumLanes: [lane, { id: 'm', sound: 'sd', steps: [] }] };
      const next = updateLane(grid, 'm', (l) => ({ ...l, sound: 'rim' }));
      expect(next.drumLanes.map((l) => l.sound)).toEqual(['bd', 'rim']);
      expect(next.drumLanes[0]).toBe(lane);
      expect(updateLane(grid, 'nope', (l) => l)).toBe(grid);
    });
  });

  describe('playsSame', () => {
    it('compares what plays, not how it is stored', () => {
      const a: DrumLane = { id: 'l', sound: 'bd', steps: [4, 0] };
      const b: DrumLane = { id: 'l', sound: 'bd', steps: [0, 4], pitch: { 4: 'c2' }, length: { 0: 1 } };
      expect(playsSame(a, b)).toBe(true);
      expect(playsSame(a, { ...a, pitch: { 4: 'g2' } })).toBe(false);
      expect(playsSame(a, { ...a, length: { 4: 2 } })).toBe(false);
    });

    it('holds as a round-trip law for mono and poly lanes', () => {
      const mono: DrumLane = { id: 'l', sound: '808', steps: [0, 8], pitch: { 8: 'eb2' }, length: { 8: 4 } };
      const poly: DrumLane = { id: 'p', sound: 'supersaw', steps: [0, 8], pitch: { 0: 'c3,e3,g3', 8: 'f3' }, length: { 0: 2 } };
      for (const l of [mono, poly]) expect(playsSame(notesToLane(l, laneToNotes(l)), l)).toBe(true);
    });
  });
});
