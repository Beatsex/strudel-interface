import type { MelodicNote } from '../types/project';
import { noteMidi } from './clipPreview';
import { roundStep } from './resolution';

export const NOTE_TOOLS = [
  { id: 'reverse', label: 'Reverse' },
  { id: 'flip', label: 'Flip upside down' },
  { id: 'double', label: 'Double speed' },
  { id: 'half', label: 'Half speed' },
  { id: 'legato', label: 'Legato' },
  { id: 'scale', label: 'Fit to scale' },
] as const;
export type NoteTool = (typeof NOTE_TOOLS)[number]['id'];

/** Asks the open piano roll to run a tool; `detail` is the tool. */
export const NOTE_TOOL_EVENT = 'patchcycle:note-tool';

export interface NoteToolGrid {
  barSteps: number;
  bars: number;
  /** Whole steps only, with nothing shorter than one (a drum lane). */
  wholeSteps?: boolean;
  /** Pitch classes of the highlighted scale, for `scale`. */
  scale?: Set<number>;
}

export type NoteToolResult =
  | { notes: MelodicNote[]; shortened: number; merged: number }
  | { error: 'too-long' | 'too-fine' | 'overlap' | 'no-scale' };

const NAMES = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'];
export const pitchName = (midi: number) => `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
/** The shortest note the editors offer, 1/64. */
const MIN_LENGTH = 0.25;
const EPS = 1e-6;

/** Changes the notes named in `ids`, or all of them when it is empty. Refuses rather than losing a note. */
export function applyNoteTool(notes: MelodicNote[], ids: Set<string>, tool: NoteTool, grid: NoteToolGrid): NoteToolResult {
  const total = grid.barSteps * grid.bars;
  const inside = notes.filter((n) => n.step < total);
  const picked = inside.filter((n) => ids.has(n.id));
  const targets = picked.length ? picked : inside;
  if (targets.length === 0) return { notes, shortened: 0, merged: 0 };
  // Time is counted within the whole bars the targets lie in, so that they keep their place against the beat
  const from = Math.floor(Math.min(...targets.map((n) => n.step)) / grid.barSteps) * grid.barSteps;
  const to = Math.ceil(Math.max(...targets.map((n) => n.step + n.length)) / grid.barSteps - EPS) * grid.barSteps;
  const barEnd = (step: number) => (Math.floor(step / grid.barSteps + EPS) + 1) * grid.barSteps;
  const midis = targets.map((n) => noteMidi(n.pitch)).filter((m): m is number => m !== null);
  const mirror = Math.min(...midis) + Math.max(...midis);
  let shortened = 0;

  const change = (n: MelodicNote): MelodicNote => {
    const midi = noteMidi(n.pitch);
    switch (tool) {
      case 'reverse':
        return { ...n, step: roundStep(from + to - n.step - n.length) };
      case 'flip':
        return midi === null ? n : { ...n, pitch: pitchName(mirror - midi) };
      case 'double':
        return { ...n, step: roundStep(from + (n.step - from) / 2), length: roundStep(n.length / 2) };
      case 'half': {
        const step = roundStep(from + (n.step - from) * 2);
        const length = roundStep(Math.min(n.length * 2, barEnd(step) - step));
        if (length < n.length * 2 - EPS) shortened++;
        return { ...n, step, length };
      }
      case 'legato': {
        // Up to the next note of those changed, or of the same pitch, and never over the bar line
        const next = inside
          .filter((o) => o.step > n.step + EPS && (targets.includes(o) || o.pitch === n.pitch))
          .map((o) => o.step);
        return { ...n, length: roundStep(Math.min(barEnd(n.step), ...next) - n.step) };
      }
      case 'scale': {
        if (midi === null) return n;
        // The nearest scale note, the lower one when two are as near
        const fit = [0, -1, 1, -2, 2, -3, 3].map((d) => midi + d).find((m) => grid.scale!.has(((m % 12) + 12) % 12));
        return fit === undefined || fit === midi ? n : { ...n, pitch: pitchName(fit) };
      }
    }
  };

  if (tool === 'scale' && !grid.scale) return { error: 'no-scale' };
  const changed = new Map(targets.map((n) => [n.id, change(n)]));
  const after = [...changed.values()];
  if (after.some((n) => n.step + n.length > total + EPS)) return { error: 'too-long' };
  const whole = (v: number) => Math.abs(v - Math.round(v)) < EPS;
  if (after.some((n) => n.length < (grid.wholeSteps ? 1 : MIN_LENGTH) - EPS || (grid.wholeSteps && !(whole(n.step) && whole(n.length))))) {
    return { error: 'too-fine' };
  }

  // Two notes that became the same pitch at the same time are one note
  const seen = new Set<string>();
  const out: MelodicNote[] = [];
  for (const n of notes.map((n) => changed.get(n.id) ?? n)) {
    const key = `${n.pitch}@${n.step}`;
    if (tool === 'scale' && seen.has(key)) continue;
    seen.add(key);
    out.push(n);
  }
  const overlaps = (a: MelodicNote, b: MelodicNote) =>
    a.pitch === b.pitch && a.step < b.step + b.length - EPS && b.step < a.step + a.length - EPS;
  if (after.some((a) => out.includes(a) && out.some((b) => b !== a && overlaps(a, b)))) return { error: 'overlap' };
  return { notes: out, shortened, merged: notes.length - out.length };
}
