import type { ClipGrid } from '../types/project';

/** The step length of a drum Grid. */
export type Resolution = Pick<ClipGrid, 'stepsPerBar' | 'dotted'>;

export type StepFeel = 'straight' | 'dotted' | 'triplet';

/** Note values the step sequencer offers: how many straight steps fill a bar. */
export const NOTE_VALUES = [1, 2, 4, 8, 16, 32, 64] as const;
export type NoteValue = (typeof NOTE_VALUES)[number];

export const noteValueLabel = (value: number): string => (value === 1 ? '1 bar' : `1/${value}`);

/**
 * A dotted note is three units of half its value. Three does not divide a bar, so the last step of the
 * bar is cut short and the count starts again on the next downbeat.
 */
const dottedSteps = (value: number): number => Math.ceil((value * 2) / 3);

/** Steps per bar for a note value; a whole bar has no dotted or triplet version. */
export function resolutionOf(value: NoteValue, feel: StepFeel): Resolution {
  if (value === 1 || feel === 'straight') return { stepsPerBar: value };
  return feel === 'triplet' ? { stepsPerBar: (value * 3) / 2 } : { stepsPerBar: dottedSteps(value), dotted: true };
}

/** The note value and feel behind a Grid's step count. */
export function describeResolution(res: Resolution): { value: NoteValue; feel: StepFeel; label: string } {
  for (const feel of ['straight', 'triplet', 'dotted'] as const) {
    for (const value of NOTE_VALUES) {
      if (value === 1 && feel !== 'straight') continue;
      const r = resolutionOf(value, feel);
      if (r.stepsPerBar === res.stepsPerBar && Boolean(r.dotted) === Boolean(res.dotted)) {
        return { value, feel, label: `${noteValueLabel(value)}${feel === 'triplet' ? 'T' : feel === 'dotted' ? '.' : ''}` };
      }
    }
  }
  return { value: 16, feel: 'straight', label: `${res.stepsPerBar} steps` };
}

/** The Grid's resolution as it compiles: melodic Grids count in 16ths, and so is a count no editor offers. */
export function gridResolution(grid: Pick<ClipGrid, 'kind' | 'stepsPerBar' | 'dotted'>): Resolution {
  const res: Resolution = grid.dotted ? { stepsPerBar: grid.stepsPerBar, dotted: true } : { stepsPerBar: grid.stepsPerBar };
  const known = describeResolution(res).label !== `${res.stepsPerBar} steps`;
  return grid.kind === 'melodic' || !known ? { stepsPerBar: 16 } : res;
}

const barUnits = (res: Resolution): number => (res.dotted ? describeResolution(res).value * 2 : res.stepsPerBar);

/** Relative length of one step of the bar: all equal, except the cut-off last step of a dotted Grid. */
export function stepWeight(res: Resolution, step: number): number {
  if (!res.dotted) return 1;
  return step < res.stepsPerBar - 1 ? 3 : barUnits(res) - 3 * (res.stepsPerBar - 1);
}

/**
 * Melodic notes are placed in 16ths, with fractions for finer or triplet positions. The finest one offered
 * (dotted and triplet 1/64) is a multiple of 1/24 of a 16th; rounding to that keeps sums exact.
 */
export const NOTE_UNITS = 24;
export const roundStep = (step: number): number => Math.round(step * NOTE_UNITS) / NOTE_UNITS;

/** Where a step of the bar starts, 0..1. */
export const stepStart = (res: Resolution, step: number): number => (step * (res.dotted ? 3 : 1)) / barUnits(res);

/** The step sounding at a position in the bar, 0..1. */
export const stepAt = (res: Resolution, position: number): number =>
  Math.max(0, Math.min(res.stepsPerBar - 1, Math.floor((position * barUnits(res)) / (res.dotted ? 3 : 1) + 1e-6)));
