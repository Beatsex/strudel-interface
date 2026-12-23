import type { DrumLane, MelodicNote } from '../types/project';
import { noteMidi } from './clipPreview';
import type { Resolution } from './resolution';
import { isPolyLane, laneToNotes, notesToLane, playsSame } from './lane';

/** Steps per bar the piano roll shows for a Grid. */
export const rollSteps = ({ stepsPerBar, dotted }: Resolution): number =>
  !dotted && 16 % stepsPerBar === 0 ? 16 : stepsPerBar;

/**
 * Editing one drum Lane as piano-roll notes.
 *
 * `notes` are in roll steps, the lane in grid steps. Grids that divide 16 evenly are edited in 16ths;
 * finer, dotted and triplet Grids are edited in their own steps.
 * Notes keep their ids across edits, so a drag survives a note passing over another hit.
 *
 * Laws:
 * - Round trip: `playsSame(notesToLane(l, laneToNotes(l)), l)`, so adopting a lane never asks for a write-back.
 * - Echo: adopting a lane this session emitted (or one that plays the same) leaves `notes` untouched.
 * - `settle` never changes the lane: `edit` already emitted the collapsed, floored lane.
 * - All calls are synchronous; the session never reads the store.
 */
export interface LaneSession {
  /** Local notes in roll steps. The array is replaced only when its content changes. */
  readonly notes: MelodicNote[];
  /** The last lane adopted or emitted. */
  readonly lane: DrumLane;
  /** True when the lane's sound can hold chords. */
  readonly poly: boolean;
  /** Apply a piano-roll edit. Returns the lane to write to the store. */
  edit(fn: (notes: MelodicNote[]) => MelodicNote[]): DrumLane;
  /** A gesture ended: collapse same-step duplicates and snap off-grid notes. True when `notes` changed. */
  settle(): boolean;
  /** Take the store's lane (every render). True when `notes` were rebuilt from it. */
  adopt(lane: DrumLane, resolution: Resolution): boolean;
  /** A grid step (the transport's playhead) in roll steps. */
  toRollStep(gridStep: number | null): number | null;
}

export function createLaneSession(initial: DrumLane, resolution: Resolution): LaneSession {
  let lane = initial;
  let factor = rollSteps(resolution) / resolution.stepsPerBar;
  const toRoll = (l: DrumLane) => (factor === 1 ? laneToNotes(l) : scaleNotes(laneToNotes(l), factor));
  const toGrid = (n: MelodicNote[]) => (factor === 1 ? n : scaleNotes(n, 1 / factor));
  let notes = toRoll(lane);

  return {
    get notes() {
      return notes;
    },
    get lane() {
      return lane;
    },
    get poly() {
      return isPolyLane(lane);
    },

    edit(fn) {
      const prev = notes;
      // A chord has one length: resizing one tone resizes them all
      notes = isPolyLane(lane) ? syncChordLengths(prev, fn(prev)) : fn(prev);
      lane = notesToLane(lane, toGrid(notes));
      return lane;
    },

    settle() {
      // On coarse grids a gesture can leave a note between grid steps; snap it to what the lane plays
      const offGrid = notes.some((n) => n.step % factor !== 0 || n.length % factor !== 0);
      if (!offGrid && !hasStepCollision(toGrid(notes), isPolyLane(lane))) return false;
      notes = toRoll(lane);
      return true;
    },

    adopt(next, nextResolution) {
      const nextFactor = rollSteps(nextResolution) / nextResolution.stepsPerBar;
      const rebuild = next.id !== lane.id || nextFactor !== factor || !playsSame(notesToLane(next, toGrid(notes)), next);
      // Always take the store's copy: sound, gain, mute and chance may have changed without touching the notes
      lane = next;
      factor = nextFactor;
      if (!rebuild) return false;
      notes = toRoll(lane);
      return true;
    },

    toRollStep(gridStep) {
      return gridStep === null ? null : gridStep * factor;
    },
  };
}

/** Rescale note positions and lengths, e.g. ×2 to show an 8-step lane in the 16-step roll, ×0.5 back. */
function scaleNotes(notes: MelodicNote[], factor: number): MelodicNote[] {
  return notes.map((n) => ({
    ...n,
    step: Math.floor(n.step * factor),
    length: Math.max(1, Math.round(n.length * factor)),
  }));
}

/**
 * Notes the lane cannot store as drawn. A sample lane keeps one hit per step, so two notes on a step
 * collide; a poly lane (chords) only collides on the same pitch twice or on chord tones of unequal length.
 */
function hasStepCollision(notes: MelodicNote[], poly = false): boolean {
  if (!poly) return new Set(notes.map((n) => n.step)).size !== notes.length;
  const seen = new Map<number, { pitches: Set<number | string>; length: number }>();
  for (const n of notes) {
    const key = noteMidi(n.pitch) ?? n.pitch;
    const at = seen.get(n.step);
    if (!at) seen.set(n.step, { pitches: new Set([key]), length: n.length });
    else if (at.pitches.has(key) || at.length !== n.length) return true;
    else at.pitches.add(key);
  }
  return false;
}

/**
 * A chord has one length. After an edit, give every note on a step the length of whichever note was just
 * resized (compared by id with `prev`), else the longest, so stretching one tone stretches the chord.
 */
function syncChordLengths(prev: MelodicNote[], next: MelodicNote[]): MelodicNote[] {
  const before = new Map(prev.map((n) => [n.id, n.length]));
  const groups = new Map<number, MelodicNote[]>();
  for (const n of next) groups.set(n.step, [...(groups.get(n.step) ?? []), n]);
  const target = new Map<number, number>();
  for (const [step, group] of groups) {
    if (group.length < 2 || group.every((n) => n.length === group[0].length)) continue;
    const resized = group.find((n) => before.has(n.id) && before.get(n.id) !== n.length);
    target.set(step, resized ? resized.length : Math.max(...group.map((n) => n.length)));
  }
  return target.size ? next.map((n) => (target.has(n.step) ? { ...n, length: target.get(n.step)! } : n)) : next;
}
