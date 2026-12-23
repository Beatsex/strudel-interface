import { noteMidi } from '../../compiler/clipPreview';
import { clearBar } from '../../compiler/melody';
import type { ClipGrid, MelodicNote, ProjectDocument, TimelineClip, Track } from '../../types/project';
import { gridStep, makeId, trackCode, withClip } from './operations';
import { resolveClip } from './resolve';
import { failResult, okResult, type Applied, type OperationResult } from './result';

/** Melodic Grids always compile in 16ths. */
const STEPS = 16;
/** The Piano Roll's own spellings and the octaves it can show; anything else would be invisible in the app. */
const NAMES = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'];
const LOWEST = 24; // c1
const HIGHEST = 95; // b6

interface NoteTarget {
  track: Track;
  clip: TimelineClip;
  grid: ClipGrid;
}

function noteTarget(project: ProjectDocument, ref: string): NoteTarget | { failed: OperationResult } {
  const hit = resolveClip(project, ref);
  if ('failed' in hit) return hit;
  const { track, clip } = hit.found;
  if (clip.mode !== 'grid' || clip.grid?.kind !== 'melodic') {
    const now = clip.mode === 'grid' ? 'a drum grid' : `mode ${clip.mode}`;
    return { failed: failResult(`Clip ${track.name}@${clip.startBar + 1} is not a melodic grid (${now}); "clip set" with grid melodic makes it one`) };
  }
  return { track, clip, grid: { ...clip.grid, stepsPerBar: STEPS } };
}

/** A note name in the Piano Roll's spelling (`db2` → `c#2`), or null when it is no note from c1 to b6. */
function rollPitch(name: string): string | null {
  const midi = /\d$/.test(name) ? noteMidi(name) : null;
  if (midi === null || midi < LOWEST || midi > HIGHEST) return null;
  return `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

const NOTATION = 'step:pitch@length^velocity, e.g. 1:c2@4 5:eb2 9:c3,eb3,g3@8^0.6';

/** Read `1:c2@4 5:eb2^0.6 9:c3,eb3,g3@8`: 16th steps from 1, length in steps (default 1), velocity 0..1 (default 1). */
function parseNotes(text: string, grid: ClipGrid, bar?: number): MelodicNote[] | OperationResult {
  const notes: MelodicNote[] = [];
  for (const token of text.trim().split(/\s+/).filter(Boolean)) {
    const m = /^(\d+):([^@^:]+)(?:@(\d+))?(?:\^(\d*\.?\d+))?$/.exec(token);
    if (!m) return failResult(`Cannot read "${token}"; write ${NOTATION}`);
    const step = gridStep(grid, Number(m[1]), bar);
    if (typeof step !== 'number') return failResult(`${token}: ${step.summary}`);
    const length = m[3] === undefined ? 1 : Number(m[3]);
    const room = STEPS - (step % STEPS);
    if (length < 1 || length > room) return failResult(`${token}: length must be 1-${room} steps (to the end of the bar); repeat the note in the next bar to hold it`);
    const velocity = m[4] === undefined ? 1 : Number(m[4]);
    if (!(velocity >= 0.05 && velocity <= 1)) return failResult(`${token}: velocity must be 0.05 to 1`);
    for (const name of m[2].split(',')) {
      const pitch = rollPitch(name);
      if (!pitch) return failResult(`${token}: "${name}" is not a note from c1 to b6`);
      if (notes.some((n) => n.step === step && n.pitch === pitch)) return failResult(`${token}: ${pitch} is there twice on this step`);
      notes.push({ id: makeId('nt'), pitch, step, length, ...(velocity < 1 ? { velocity } : {}) });
    }
  }
  return notes.length ? notes : failResult(`No notes given; write ${NOTATION}`);
}

/** The notes as `parseNotes` reads them, bar by bar; notes sharing step, length and velocity are one chord. */
function describeNotes({ track, clip, grid }: NoteTarget): string {
  const bars = Array.from({ length: grid.bars }, (_, b) => {
    const chords = new Map<string, { step: number; pitches: string[]; tail: string }>();
    for (const n of grid.notes.filter((x) => Math.floor(x.step / STEPS) === b)) {
      const tail = `${n.length === 1 ? '' : `@${+n.length.toFixed(3)}`}${n.velocity === undefined || n.velocity === 1 ? '' : `^${n.velocity}`}`;
      const key = `${n.step}${tail}`;
      const chord = chords.get(key) ?? { step: n.step, pitches: [], tail };
      chord.pitches.push(n.pitch);
      chords.set(key, chord);
    }
    const text = [...chords.values()]
      .sort((x, y) => x.step - y.step)
      .map((c) => `${+((c.step % STEPS) + 1).toFixed(3)}:${c.pitches.sort((x, y) => (noteMidi(x) ?? 0) - (noteMidi(y) ?? 0)).join(',')}${c.tail}`);
    return `bar ${b + 1}: ${text.join(' ') || 'empty'}`;
  });
  const loop = grid.bars < clip.lengthBars ? `, repeated over ${clip.lengthBars} bars` : '';
  return `Notes in ${track.name}@${clip.startBar + 1} (16 steps/bar${loop}): ${bars.join('; ')}`;
}

function applyNotes(project: ProjectDocument, t: NoteTarget, notes: MelodicNote[]): Applied {
  const grid = { ...t.grid, notes: [...notes].sort((a, b) => a.step - b.step) };
  const next = withClip(project, t.track.id, { ...t.clip, grid });
  const { code, warnings } = trackCode(next, t.track.id);
  return { project: next, result: okResult(describeNotes({ ...t, grid }), { code, warnings }) };
}

/** The notes of a melodic Grid, in the notation `note add` takes. */
export function noteList(project: ProjectDocument, opts: { clip: string }): OperationResult {
  const t = noteTarget(project, opts.clip);
  if ('failed' in t) return t.failed;
  const { code, warnings } = trackCode(project, t.track.id);
  return okResult(describeNotes(t), { code, warnings });
}

/**
 * Write notes into a melodic Grid. A pitch already on that step is replaced (that is how to change its length
 * or velocity), and a note is cut short where the same pitch is struck again. `replace` empties the bar, or
 * the whole Grid without `bar`, first.
 */
export function noteAdd(project: ProjectDocument, opts: { clip: string; notes: string; bar?: number; replace?: boolean }): Applied {
  const t = noteTarget(project, opts.clip);
  if ('failed' in t) return { project, result: t.failed };
  const added = parseNotes(opts.notes, t.grid, opts.bar);
  if (!Array.isArray(added)) return { project, result: added };
  const kept = !opts.replace ? t.grid.notes : opts.bar === undefined ? [] : clearBar(t.grid.notes, (opts.bar - 1) * STEPS, STEPS);
  const midi = (n: MelodicNote) => noteMidi(n.pitch);
  const touched = new Set(added.map(midi));
  const all = [...kept.filter((n) => !added.some((a) => a.step === n.step && midi(a) === midi(n))), ...added];
  const cut = all.map((n) => {
    if (!touched.has(midi(n))) return n;
    const again = Math.min(...all.filter((o) => o.step > n.step && midi(o) === midi(n)).map((o) => o.step));
    return n.step + n.length > again ? { ...n, length: again - n.step } : n;
  });
  return applyNotes(project, t, cut);
}

/** Remove the notes that start on a step, in a bar, or have a pitch (all given must match), or `all`. */
export function noteRemove(
  project: ProjectDocument,
  opts: { clip: string; bar?: number; step?: number; pitch?: string; all?: boolean },
): Applied {
  const t = noteTarget(project, opts.clip);
  if ('failed' in t) return { project, result: t.failed };
  const fail = (message: string): Applied => ({ project, result: failResult(message) });
  const narrowed = opts.bar !== undefined || opts.step !== undefined || opts.pitch !== undefined;
  if (narrowed === Boolean(opts.all)) return fail('Say which notes: bar, step or pitch, or all for every note');
  const at = gridStep(t.grid, opts.step ?? 1, opts.bar);
  if (typeof at !== 'number') return { project, result: at };
  const pitch = opts.pitch === undefined ? undefined : rollPitch(opts.pitch);
  if (pitch === null) return fail(`"${opts.pitch}" is not a note from c1 to b6`);
  const goes = (n: MelodicNote) =>
    (opts.step === undefined || n.step === at) &&
    (opts.bar === undefined || Math.floor(n.step / STEPS) === opts.bar - 1) &&
    (pitch === undefined || noteMidi(n.pitch) === noteMidi(pitch));
  const left = t.grid.notes.filter((n) => !goes(n));
  if (left.length === t.grid.notes.length) return fail(`No such note. ${describeNotes(t)}`);
  return applyNotes(project, t, left);
}
