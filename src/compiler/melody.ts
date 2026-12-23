import type { MelodicNote } from '../types/project';

/**
 * Empties one bar: notes starting inside it are dropped, and a note that starts earlier but runs
 * into it is shortened to end where the bar begins, so the stretch before the bar keeps sounding.
 */
export function clearBar(notes: MelodicNote[], barStart: number, steps: number): MelodicNote[] {
  const barEnd = barStart + steps;
  return notes.flatMap((n) => {
    if (n.step >= barStart && n.step < barEnd) return [];
    if (n.step < barStart && n.step + n.length > barStart) return [{ ...n, length: barStart - n.step }];
    return [n];
  });
}
