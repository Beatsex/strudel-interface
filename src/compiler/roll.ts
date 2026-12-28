import type { ClipGrid, DrumLane, MelodicNote } from '../types/project';
import { DRUMS } from './exportMidi';
import { pitchName } from './noteTools';
import { gridResolution } from './resolution';

export const ROLLS = { drums: ['beat'], melodic: ['melody', 'bassline'] } as const;
export type Roll = (typeof ROLLS)[keyof typeof ROLLS][number];
/** Asks the open Clip Editor to roll; `detail` is the Roll. */
export const ROLL_EVENT = 'patchcycle:roll';
export const ROLL_LABELS: Record<Roll, string> = { beat: 'New drum beat', melody: 'New melody', bassline: 'New bassline' };

export const isRoll = (kind: string): kind is Roll => kind === 'beat' || kind === 'melody' || kind === 'bassline';

/** C minor, the pitch classes from the root up: what a roll uses while no scale is chosen. */
export const DEFAULT_SCALE = [0, 2, 3, 5, 7, 8, 10];

type Random = () => number;

/** Positions in a bar as fractions of it, so that any time signature and resolution works. */
const every = (parts: number, from = 0) => Array.from({ length: parts }, (_, i) => (i + from) / parts);

function drumBeat(random: Random, bars: number): Record<'bd' | 'sd' | 'hh', number[][]> {
  const sometimes = (positions: number[], chance: number) => positions.filter(() => random() < chance);
  const floor = random() < 0.4;
  const kick = floor ? every(4) : [0, ...sometimes([3 / 8, 1 / 2, 5 / 8], 0.45), ...sometimes([3 / 16, 7 / 16, 11 / 16, 15 / 16], 0.12)];
  const snare = [1 / 4, 3 / 4];
  const hats = random() < 0.3 ? every(16) : random() < 0.6 ? every(8) : every(8).map((p) => p + 1 / 16);
  const bar = { bd: kick, sd: snare, hh: hats.filter(() => random() < 0.93) };
  const repeat = (hits: number[]) => Array.from({ length: bars }, () => hits);
  const beat = { bd: repeat(bar.bd), sd: repeat(bar.sd), hh: repeat(bar.hh) };
  // The last bar leads back to the first
  if (bars > 1) beat.sd[bars - 1] = [...snare, ...sometimes([7 / 8, 15 / 16], 0.5)];
  return beat;
}

/** Which of the rolled drums a Lane plays, by its General MIDI key: "sbd" is a kick, a clap stands in for a snare. */
const partOf = (sound: string): 'bd' | 'sd' | 'hh' | undefined => {
  const key = DRUMS[sound.split(':')[0].toLowerCase()];
  return key === DRUMS.bd ? 'bd' : key === DRUMS.sd || key === DRUMS.cp ? 'sd' : key === DRUMS.hh ? 'hh' : undefined;
};

function rollDrums(grid: ClipGrid, random: Random, makeId: (prefix: string) => string): DrumLane[] {
  const { stepsPerBar } = gridResolution(grid);
  const beat = drumBeat(random, grid.bars);
  const steps = (part: number[][]) => [...new Set(part.flatMap((bar, i) => bar.map((p) => i * stepsPerBar + Math.min(stepsPerBar - 1, Math.round(p * stepsPerBar)))))].sort((a, b) => a - b);
  const done = new Set<string>();
  const lanes = grid.drumLanes.map((lane) => {
    const part = partOf(lane.sound);
    if (!part) return lane;
    // One Lane per drum plays it; a second one of the same drum falls silent
    const hits = done.has(part) ? [] : steps(beat[part]);
    done.add(part);
    return { id: lane.id, sound: lane.sound, steps: hits };
  });
  const missing = (['bd', 'sd', 'hh'] as const).filter((part) => !done.has(part));
  return [...lanes, ...missing.map((sound) => ({ id: makeId('lane'), sound, steps: steps(beat[sound]) }))];
}

function rollNotes(grid: ClipGrid, kind: 'melody' | 'bassline', scale: number[], random: Random, makeId: (prefix: string) => string): MelodicNote[] {
  // Melodic notes are counted in 16ths
  const barSteps = gridResolution(grid).stepsPerBar;
  const pick = <T,>(from: T[]) => from[Math.floor(random() * from.length)];
  const bass = kind === 'bassline';
  const base = bass ? 36 : 48;
  /** The MIDI note of a scale degree, counted from the root of the base octave. */
  const midi = (degree: number) => {
    const n = scale.length;
    const pc = scale[((degree % n) + n) % n];
    return base + scale[0] + ((pc - scale[0] + 12) % 12) + 12 * Math.floor(degree / n);
  };

  // One bar's rhythm, which every bar repeats
  const rhythm: { step: number; length: number }[] = [];
  for (let step = 0; step < barSteps; ) {
    const length = Math.min(pick(bass ? [2, 2, 3, 4] : [2, 2, 2, 4]), barSteps - step);
    if (step === 0 || random() < (bass ? 0.7 : 0.75)) rhythm.push({ step, length });
    step += length;
  }
  let degree = bass ? 0 : pick([0, 2, 4]);
  const motif = rhythm.map((_, i) => {
    if (bass) return i === 0 ? 0 : pick([0, 0, 0, 4, scale.length, 2]);
    if (i > 0) degree = Math.max(-2, Math.min(scale.length, degree + pick([-2, -1, -1, 1, 1, 2, 0])));
    return degree;
  });

  return Array.from({ length: grid.bars }, (_, bar) =>
    rhythm.map(({ step, length }, i) => {
      // Every second bar ends another way
      const turn = bar % 2 === 1 && i >= rhythm.length - 2 && i > 0;
      const d = turn ? (bass ? pick([4, 2, scale.length]) : motif[i] + pick([-2, -1, 1, 2])) : motif[i];
      return { id: makeId('note'), pitch: pitchName(midi(d)), step: bar * barSteps + step, length };
    }),
  ).flat();
}

/** A new idea in the Grid's place: its bars, resolution and Lanes stay. `scale` is the chosen scale's pitch classes from the root up. */
export function rollGrid(grid: ClipGrid, kind: Roll, scale: number[] | undefined, makeId: (prefix: string) => string, random: Random = Math.random): ClipGrid {
  if (kind === 'beat') return { ...grid, drumLanes: rollDrums(grid, random, makeId) };
  const end = gridResolution(grid).stepsPerBar * grid.bars;
  return { ...grid, notes: [...rollNotes(grid, kind, scale ?? DEFAULT_SCALE, random, makeId), ...grid.notes.filter((n) => n.step >= end)] };
}
