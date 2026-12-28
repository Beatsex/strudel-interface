import { LANE_SYNTHS, type ClipGrid, type DrumLane, type MelodicNote } from '../types/project';
import { noteMidi } from './clipPreview';
import { stepAt, stepStart, type Resolution } from './resolution';

/** The sample root: a step with no stored pitch plays this, and a step with no stored length lasts DEFAULT_LENGTH. */
export const DEFAULT_PITCH = 'c2';
export const DEFAULT_LENGTH = 1;

type StepMap<T> = Record<number, T> | undefined;

const without = <T>(m: StepMap<T>, step: number): Record<number, T> => {
  const { [step]: _drop, ...rest } = m ?? {};
  return rest;
};

/** Asks the open Step Sequencer to edit loudness or rolls; `detail` is which. */
export const STEP_EDIT_EVENT = 'patchcycle:step-edit';

export const MIN_STEP_VELOCITY = 0.05;

/** How often a step's hit plays: 2 to 4, anything else is once. A Project file can hold any value. */
export function stepRoll(lane: DrumLane, step: number): 1 | 2 | 3 | 4 {
  const n = lane.roll?.[step];
  return n === 2 || n === 3 || n === 4 ? n : 1;
}

/** A step's own loudness, 1 when none is stored. */
export function stepVelocity(lane: DrumLane, step: number): number {
  const v = lane.velocity?.[step];
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
}

/** Sets one value of a per-step map; `undefined` removes it, and an empty map goes with it. */
export function setStepValue(lane: DrumLane, key: 'velocity' | 'roll', step: number, value: number | undefined): DrumLane {
  if (!lane.steps.includes(step) || lane[key]?.[step] === value) return lane;
  const map = value === undefined ? without(lane[key], step) : { ...lane[key], [step]: value };
  const out = { ...lane, [key]: map };
  if (!Object.keys(map).length) delete out[key];
  return out;
}

/** True when the lane carries any per-step pitch or length. */
export function isTunedLane(lane: DrumLane): boolean {
  return Object.keys(lane.pitch ?? {}).length > 0 || Object.keys(lane.length ?? {}).length > 0;
}

const POLY_SOUND = /^(?:gm|wt)_/;

/** A random-choice sound (`hh|oh`) auditions, previews and classifies by its first alternative. */
export function firstSound(sound: string): string {
  return sound.split('|')[0].trim();
}

/**
 * Whether the track's drum bank applies: it completes short names like `bd`. Full sample names
 * (`9000_cr`), oscillators and sounds dropped from the browser play as they are.
 */
export function laneUsesBank(lane: Pick<DrumLane, 'sound' | 'ownSound'>): boolean {
  const first = firstSound(lane.sound);
  return !lane.ownSound && !first.includes('_') && !(LANE_SYNTHS as readonly string[]).includes(first);
}

/**
 * Put a sample from the browser on a lane. `step` also gets a hit; without one, a lane that has no
 * hits gets one on `fallbackStep`, so the sample is heard on Play.
 */
export function dropSampleOnLane(lane: DrumLane, sound: string, step: number | null, fallbackStep: number): DrumLane {
  const next = { ...lane, sound, ownSound: true };
  const hit = step ?? (lane.steps.length === 0 ? fallbackStep : null);
  return hit === null ? next : setStep(next, hit, true);
}

/**
 * Lanes on a pitched instrument (oscillator, soundfont or wavetable) can hold chords: one step stores
 * several pitches as `"c3,e3,g3"`. Sample lanes stay at one hit per step, the higher pitch winning.
 */
export function isPolyLane(lane: DrumLane): boolean {
  const first = firstSound(lane.sound);
  return (LANE_SYNTHS as readonly string[]).includes(first) || POLY_SOUND.test(first);
}

/** The pitch string stored for a step (a chord is `"c3,e3,g3"`), or the sample root when none is stored. */
export function stepPitch(lane: DrumLane, step: number): string {
  return lane.pitch?.[step] ?? DEFAULT_PITCH;
}

/** The length in steps stored for a step, or the default of one step. */
export function stepLength(lane: DrumLane, step: number): number {
  return lane.length?.[step] ?? DEFAULT_LENGTH;
}

/** The pitches stored for a step, lowest first. */
function stepPitches(lane: DrumLane, step: number): string[] {
  return stepPitch(lane, step).split(',').map((p) => p.trim()).filter(Boolean);
}

/** Distinct pitches (by MIDI number, first spelling wins) as one stored string, lowest first. */
function joinPitches(pitches: string[]): string {
  const seen = new Map<number | string, string>();
  for (const p of pitches) {
    const key = noteMidi(p) ?? p;
    if (!seen.has(key)) seen.set(key, p);
  }
  return [...seen.entries()]
    .sort(([a], [b]) => (typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b))))
    .map(([, p]) => p)
    .join(',');
}

/** Remove a step together with its chance, pitch and length so a re-set step starts fresh. Absent maps stay absent. */
export function withoutStep(lane: DrumLane, step: number): DrumLane {
  const out: DrumLane = { ...lane, steps: lane.steps.filter((s) => s !== step) };
  if (lane.chance) out.chance = without(lane.chance, step);
  if (lane.pitch) out.pitch = without(lane.pitch, step);
  if (lane.length) out.length = without(lane.length, step);
  if (lane.velocity) out.velocity = without(lane.velocity, step);
  if (lane.roll) out.roll = without(lane.roll, step);
  return out;
}

/** Switch one hit on or off. Switching on keeps the steps sorted; a step already in the wanted state returns the lane itself. */
export function setStep(lane: DrumLane, step: number, on: boolean): DrumLane {
  const has = lane.steps.includes(step);
  if (on) return has ? lane : { ...lane, steps: [...lane.steps, step].sort((a, b) => a - b) };
  return has ? withoutStep(lane, step) : lane;
}

/** Remove every hit of one bar, with its chance, pitch and length. */
export function clearBar(lane: DrumLane, bar: number, stepsPerBar: number): DrumLane {
  const start = bar * stepsPerBar;
  return lane.steps.filter((s) => s >= start && s < start + stepsPerBar).reduce(withoutStep, lane);
}

/** Apply `fn` to one lane of a drum grid. An unknown lane id returns the grid itself. */
export function updateLane(grid: ClipGrid, laneId: string, fn: (lane: DrumLane) => DrumLane): ClipGrid {
  if (!grid.drumLanes.some((l) => l.id === laneId)) return grid;
  return { ...grid, drumLanes: grid.drumLanes.map((l) => (l.id === laneId ? fn(l) : l)) };
}

/** Copy one bar onto another: the destination's hits and their pitch/length/chance are replaced, not merged. */
export function duplicateLaneBar(lane: DrumLane, fromBar: number, toBar: number, stepsPerBar: number): DrumLane {
  const src = fromBar * stepsPerBar;
  const dst = toBar * stepsPerBar;
  const inBar = (s: number, start: number) => s >= start && s < start + stepsPerBar;
  const out = lane.steps.filter((s) => inBar(s, dst)).reduce(withoutStep, { ...lane });
  const steps = [...out.steps];
  for (const s of lane.steps) {
    if (!inBar(s, src)) continue;
    const t = s - src + dst;
    steps.push(t);
    if (lane.pitch?.[s] !== undefined) out.pitch = { ...out.pitch, [t]: lane.pitch[s] };
    if (lane.length?.[s] !== undefined) out.length = { ...out.length, [t]: lane.length[s] };
    if (lane.chance?.[s] !== undefined) out.chance = { ...out.chance, [t]: lane.chance[s] };
    if (lane.velocity?.[s] !== undefined) out.velocity = { ...out.velocity, [t]: lane.velocity[s] };
    if (lane.roll?.[s] !== undefined) out.roll = { ...out.roll, [t]: lane.roll[s] };
  }
  out.steps = steps.sort((a, b) => a - b);
  return out;
}

/** Switch grid resolution: hits keep their pitch, explicit lengths scale; chance is dropped as before. */
export function remapLaneSteps(lane: DrumLane, from: Resolution, to: Resolution): DrumLane {
  if (from.stepsPerBar === to.stepsPerBar && Boolean(from.dotted) === Boolean(to.dotted)) return lane;
  const perBar = (s: number) =>
    Math.floor(s / from.stepsPerBar) * to.stepsPerBar + stepAt(to, stepStart(from, s % from.stepsPerBar));
  const scale = stepStart(from, 1) / stepStart(to, 1);
  const out: DrumLane = { ...lane, steps: [], chance: undefined, pitch: undefined, length: undefined };
  const pitch: Record<number, string> = {};
  const length: Record<number, number> = {};
  const velocity: Record<number, number> = {};
  const roll: Record<number, number> = {};
  const seen = new Set<number>();
  // Iterating in order makes the later step win on a collision
  for (const s of [...lane.steps].sort((a, b) => a - b)) {
    const t = perBar(s);
    seen.add(t);
    delete pitch[t];
    delete length[t];
    delete velocity[t];
    delete roll[t];
    if (lane.velocity?.[s] !== undefined) velocity[t] = lane.velocity[s];
    if (lane.roll?.[s] !== undefined) roll[t] = lane.roll[s];
    if (lane.pitch?.[s] !== undefined) pitch[t] = lane.pitch[s];
    // Only explicit lengths scale: a default hit must not turn into a stored length (and a tuned lane)
    const stored = lane.length?.[s];
    if (stored !== undefined) {
      const len = Math.max(1, Math.round(stored * scale));
      if (len !== 1) length[t] = len;
    }
  }
  out.steps = [...seen].sort((a, b) => a - b);
  if (lane.pitch) out.pitch = pitch;
  if (lane.length) out.length = length;
  if (lane.velocity) out.velocity = velocity;
  if (lane.roll) out.roll = roll;
  return out;
}

/** One note per hit (one per chord tone in a poly lane) so the piano roll can edit a lane. */
export function laneToNotes(lane: DrumLane): MelodicNote[] {
  const poly = isPolyLane(lane);
  return [...new Set(lane.steps)]
    .sort((a, b) => a - b)
    .flatMap((step) => {
      const length = stepLength(lane, step);
      // A chord left over from a synth lane whose sound was changed shows as its highest tone, like a collision
      if (!poly) return [{ id: `${lane.id}:${step}`, pitch: stepPitches(lane, step).at(-1) ?? DEFAULT_PITCH, step, length }];
      return stepPitches(lane, step).map((pitch) => ({ id: `${lane.id}:${step}:${pitch}`, pitch, step, length }));
    });
}

/**
 * Inverse of laneToNotes: default pitch/length are not stored. A sample lane keeps one hit per step
 * (higher pitch wins); a poly lane keeps every distinct pitch as a chord with the longest length.
 */
export function notesToLane(lane: DrumLane, notes: MelodicNote[]): DrumLane {
  const poly = isPolyLane(lane);
  const byStep = new Map<number, MelodicNote[]>();
  for (const n of notes) {
    const group = byStep.get(n.step) ?? [];
    group.push(n);
    byStep.set(n.step, group);
  }
  const steps = [...byStep.keys()].sort((a, b) => a - b);
  const pitch: Record<number, string> = {};
  const length: Record<number, number> = {};
  for (const step of steps) {
    const group = byStep.get(step)!;
    const chosen = poly
      ? group
      : [group.reduce((best, n) => ((noteMidi(n.pitch) ?? 0) > (noteMidi(best.pitch) ?? 0) ? n : best))];
    const joined = joinPitches(chosen.map((n) => n.pitch));
    if (joined.includes(',') || noteMidi(joined) !== noteMidi(DEFAULT_PITCH)) pitch[step] = joined;
    const len = Math.max(...chosen.map((n) => n.length));
    if (len !== DEFAULT_LENGTH) length[step] = len;
  }
  const { pitch: _p, length: _l, chance, velocity, roll, ...rest } = lane;
  const out: DrumLane = { ...rest, steps };
  const kept = (m: Record<number, number>) => Object.fromEntries(Object.entries(m).filter(([k]) => byStep.has(Number(k))));
  if (velocity) out.velocity = kept(velocity);
  if (roll) out.roll = kept(roll);
  if (Object.keys(pitch).length) out.pitch = pitch;
  if (Object.keys(length).length) out.length = length;
  if (chance) out.chance = kept(chance);
  return out;
}

/** Occupied steps only, defaults spelled out: lanes that play the same compare equal. */
function laneShape(lane: DrumLane): string {
  const steps = [...new Set(lane.steps)].sort((a, b) => a - b);
  return JSON.stringify(
    steps.map((s) => {
      const all = joinPitches(stepPitches(lane, s)).split(',');
      // Only a poly lane plays (and shows) every chord tone
      const pitches = (isPolyLane(lane) ? all : all.slice(-1)).map((p) => noteMidi(p) ?? p);
      return [s, pitches, stepLength(lane, s), lane.chance?.[s] ?? 1, stepVelocity(lane, s), stepRoll(lane, s)];
    }),
  );
}

/** True when both lanes play the same: occupied steps only, defaults spelled out, a chord compared by its tones. */
export function playsSame(a: DrumLane, b: DrumLane): boolean {
  return laneShape(a) === laneShape(b);
}
