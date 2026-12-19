import type { DrumLane, MelodicNote } from '../types/project';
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

/** One note per hit so the piano roll can edit a lane. */
export function laneToNotes(lane: DrumLane): MelodicNote[] {
  return [...new Set(lane.steps)].sort((a, b) => a - b).map((step) => ({
    id: `${lane.id}:${step}`,
    pitch: lane.pitch?.[step] ?? BASE_PITCH,
    step,
    length: lane.length?.[step] ?? 1,
  }));
}

/** Inverse of laneToNotes: one hit per step (higher pitch wins); default pitch/length are not stored. */
export function notesToLane(lane: DrumLane, notes: MelodicNote[]): DrumLane {
  const byStep = new Map<number, MelodicNote>();
  for (const n of notes) {
    const cur = byStep.get(n.step);
    if (!cur || (noteMidi(n.pitch) ?? 0) > (noteMidi(cur.pitch) ?? 0)) byStep.set(n.step, n);
  }
  const steps = [...byStep.keys()].sort((a, b) => a - b);
  const pitch: Record<number, string> = {};
  const length: Record<number, number> = {};
  for (const s of steps) {
    const n = byStep.get(s)!;
    if (noteMidi(n.pitch) !== noteMidi(BASE_PITCH)) pitch[s] = n.pitch;
    if (n.length !== 1) length[s] = n.length;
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
      const p = lane.pitch?.[s] ?? BASE_PITCH;
      return [s, noteMidi(p) ?? p, lane.length?.[s] ?? 1, lane.chance?.[s] ?? 1];
    }),
  );
}

/** Two notes on one step: the lane stores only the higher, so the roll shows more than plays. */
export function hasStepCollision(notes: MelodicNote[]): boolean {
  return new Set(notes.map((n) => n.step)).size !== notes.length;
}

/**
 * True when the stored lane no longer matches the piano roll's local notes (undo, step-sequencer edits).
 * Must be false for laneToNotes(lane), or the resync in LanePianoRoll would loop.
 */
export function laneNeedsResync(lane: DrumLane, notes: MelodicNote[]): boolean {
  return laneShape(notesToLane(lane, notes)) !== laneShape(lane);
}
