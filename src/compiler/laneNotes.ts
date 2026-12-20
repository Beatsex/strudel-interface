import { LANE_SYNTHS, type DrumLane, type MelodicNote } from '../types/project';
import { noteMidi } from './clipPreview';

const BASE_PITCH = 'c2';

type StepMap<T> = Record<number, T> | undefined;

const without = <T>(m: StepMap<T>, step: number): Record<number, T> => {
  const { [step]: _drop, ...rest } = m ?? {};
  return rest;
};

/** True when the lane carries any per-step pitch or length. */
export function isTunedLane(lane: DrumLane): boolean {
  return Object.keys(lane.pitch ?? {}).length > 0 || Object.keys(lane.length ?? {}).length > 0;
}

const POLY_SOUND = /^(?:gm|wt)_/;

/**
 * Lanes on a pitched instrument (oscillator, soundfont or wavetable) can hold chords: one step stores
 * several pitches as `"c3,e3,g3"`. Sample lanes stay at one hit per step, the higher pitch winning.
 */
export function isPolyLane(lane: DrumLane): boolean {
  const first = lane.sound.split('|')[0].trim();
  return (LANE_SYNTHS as readonly string[]).includes(first) || POLY_SOUND.test(first);
}

/** The pitches stored for a step, lowest first. */
export function stepPitches(lane: DrumLane, step: number): string[] {
  return (lane.pitch?.[step] ?? BASE_PITCH).split(',').map((p) => p.trim()).filter(Boolean);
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
  return out;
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
  }
  out.steps = steps.sort((a, b) => a - b);
  return out;
}

/** Rescale note positions and lengths, e.g. ×2 to show an 8-step lane in the 16-step roll, ×0.5 back. */
export function scaleNotes(notes: MelodicNote[], factor: number): MelodicNote[] {
  return notes.map((n) => ({
    ...n,
    step: Math.floor(n.step * factor),
    length: Math.max(1, Math.round(n.length * factor)),
  }));
}

/** Switch grid resolution: hits keep their pitch, explicit lengths scale; chance is dropped as before. */
export function remapLaneSteps(lane: DrumLane, from: 8 | 16, to: 8 | 16): DrumLane {
  if (from === to) return lane;
  const perBar = (s: number) => Math.floor(s / from) * to + Math.floor(((s % from) * to) / from);
  const out: DrumLane = { ...lane, steps: [], chance: undefined, pitch: undefined, length: undefined };
  const pitch: Record<number, string> = {};
  const length: Record<number, number> = {};
  const seen = new Set<number>();
  // Iterating in order makes the later step win on a collision
  for (const s of [...lane.steps].sort((a, b) => a - b)) {
    const t = perBar(s);
    seen.add(t);
    delete pitch[t];
    delete length[t];
    if (lane.pitch?.[s] !== undefined) pitch[t] = lane.pitch[s];
    // Only explicit lengths scale: a default hit must not turn into a stored length (and a tuned lane)
    const stored = lane.length?.[s];
    if (stored !== undefined) {
      const len = Math.max(1, Math.round((stored * to) / from));
      if (len !== 1) length[t] = len;
    }
  }
  out.steps = [...seen].sort((a, b) => a - b);
  if (lane.pitch) out.pitch = pitch;
  if (lane.length) out.length = length;
  return out;
}

/** One note per hit (one per chord tone in a poly lane) so the piano roll can edit a lane. */
export function laneToNotes(lane: DrumLane): MelodicNote[] {
  const poly = isPolyLane(lane);
  return [...new Set(lane.steps)]
    .sort((a, b) => a - b)
    .flatMap((step) => {
      const length = lane.length?.[step] ?? 1;
      // A chord left over from a synth lane whose sound was changed shows as its highest tone, like a collision
      if (!poly) return [{ id: `${lane.id}:${step}`, pitch: stepPitches(lane, step).at(-1) ?? BASE_PITCH, step, length }];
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
    if (joined.includes(',') || noteMidi(joined) !== noteMidi(BASE_PITCH)) pitch[step] = joined;
    const len = Math.max(...chosen.map((n) => n.length));
    if (len !== 1) length[step] = len;
  }
  const { pitch: _p, length: _l, chance, ...rest } = lane;
  const out: DrumLane = { ...rest, steps };
  if (Object.keys(pitch).length) out.pitch = pitch;
  if (Object.keys(length).length) out.length = length;
  if (chance) out.chance = Object.fromEntries(Object.entries(chance).filter(([k]) => byStep.has(Number(k))));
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
      return [s, pitches, lane.length?.[s] ?? 1, lane.chance?.[s] ?? 1];
    }),
  );
}

/**
 * Notes the lane cannot store as drawn. A sample lane keeps one hit per step, so two notes on a step
 * collide; a poly lane (chords) only collides on the same pitch twice or on chord tones of unequal length.
 */
export function hasStepCollision(notes: MelodicNote[], poly = false): boolean {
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
export function syncChordLengths(prev: MelodicNote[], next: MelodicNote[]): MelodicNote[] {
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

/**
 * True when the stored lane no longer matches the piano roll's local notes (undo, step-sequencer edits).
 * Must be false for laneToNotes(lane), or the resync in LanePianoRoll would loop.
 */
export function laneNeedsResync(lane: DrumLane, notes: MelodicNote[]): boolean {
  return laneShape(notesToLane(lane, notes)) !== laneShape(lane);
}
