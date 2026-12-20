import type { DrumLane, MelodicNote } from '../types/project';
import {
  hasStepCollision,
  isPolyLane,
  laneToNotes,
  notesToLane,
  playsSame,
  scaleNotes,
  syncChordLengths,
} from './lane';

/**
 * Editing one drum Lane as piano-roll notes.
 *
 * The roll is always 16 steps per bar; `notes` are in roll steps, the lane in grid steps (8 or 16 per bar).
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
  adopt(lane: DrumLane, stepsPerBar: 8 | 16): boolean;
  /** A grid step (the transport's playhead) in roll steps. */
  toRollStep(gridStep: number | null): number | null;
}

export function createLaneSession(initial: DrumLane, initialStepsPerBar: 8 | 16): LaneSession {
  let lane = initial;
  let factor = 16 / initialStepsPerBar;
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
      // On 8-step grids a gesture can leave a note between grid steps; snap it to what the lane plays
      const offGrid = notes.some((n) => n.step % factor !== 0 || n.length % factor !== 0);
      if (!offGrid && !hasStepCollision(toGrid(notes), isPolyLane(lane))) return false;
      notes = toRoll(lane);
      return true;
    },

    adopt(next, stepsPerBar) {
      const nextFactor = 16 / stepsPerBar;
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
