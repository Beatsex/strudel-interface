import type { ClipGrid } from '../types/project';
import { MIN_STEP_VELOCITY, setStepValue, stepVelocity } from './lane';

/** Asks the open Clip Editor to try out a loudness change. */
export const HUMANIZE_EVENT = 'patchcycle:humanize';

export interface Humanize {
  /** How far single hits move up or down, 0..0.5. */
  vary: number;
  /** How far all of them move together, -0.5..0.5. */
  level: number;
  /** Fixes the dice, so that moving a slider does not roll them again. */
  seed: number;
  /** The selected notes of a melodic Grid; empty means all of them. */
  noteIds?: Set<string>;
  /** One drum Lane; missing means all of them. */
  laneId?: string;
}

/** A number from 0 to 1 that depends only on the text. */
function dice(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967295;
}

/** The Grid with its notes' or hits' loudness changed, stored as ordinary velocities. */
export function humanizeGrid(grid: ClipGrid, { vary, level, seed, noteIds, laneId }: Humanize): ClipGrid {
  const moved = (from: number, key: string) => {
    const v = from + level + (dice(`${seed}:${key}`) * 2 - 1) * vary;
    return Math.round(Math.max(MIN_STEP_VELOCITY, Math.min(1, v)) * 100) / 100;
  };
  if (grid.kind === 'melodic') {
    // A selection from another Clip names none of these notes
    const picked = grid.notes.some((n) => noteIds?.has(n.id)) ? noteIds : undefined;
    return {
      ...grid,
      notes: grid.notes.map((n) => {
        if (picked && !picked.has(n.id)) return n;
        const v = moved(n.velocity ?? 1, n.id);
        const { velocity: _old, ...rest } = n;
        return v < 1 ? { ...rest, velocity: v } : rest;
      }),
    };
  }
  return {
    ...grid,
    drumLanes: grid.drumLanes.map((lane) => {
      if (laneId && lane.id !== laneId) return lane;
      return lane.steps.reduce((out, step) => {
        const v = moved(stepVelocity(lane, step), `${lane.id}:${step}`);
        return setStepValue(out, 'velocity', step, v < 1 ? v : undefined);
      }, lane);
    }),
  };
}
