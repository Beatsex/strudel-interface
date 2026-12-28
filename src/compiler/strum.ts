import type { MelodicNote } from '../types/project';
import { noteMidi } from './clipPreview';

/** Asks the open Clip Editor to try out a strum. */
export const STRUM_EVENT = 'patchcycle:strum';

export interface Strum {
  direction: 'up' | 'down' | 'none';
  /** Steps between one string and the next. */
  gap: number;
  /** The selected notes; empty means every chord. */
  noteIds?: Set<string>;
}

/** The shortest note the editors offer, 1/64, which a strummed note keeps. */
const MIN_LENGTH = 0.25;

/**
 * Chords (notes starting on the same step) start one string after the other. Only `offset` changes, so the
 * chord stays one in the editors and `none` gives it back as it was.
 */
export function strumNotes(notes: MelodicNote[], { direction, gap, noteIds }: Strum): MelodicNote[] {
  const picked = notes.some((n) => noteIds?.has(n.id)) ? notes.filter((n) => noteIds!.has(n.id)) : notes;
  const offsets = new Map<MelodicNote, number>();
  const chords = new Map<number, MelodicNote[]>();
  for (const n of picked) chords.set(n.step, [...(chords.get(n.step) ?? []), n]);
  for (const chord of chords.values()) {
    const way = direction === 'down' ? -1 : 1;
    [...chord]
      .sort((a, b) => way * ((noteMidi(a.pitch) ?? 0) - (noteMidi(b.pitch) ?? 0)))
      .forEach((n, i) => offsets.set(n, direction === 'none' ? 0 : Math.max(0, Math.min(i * gap, n.length - MIN_LENGTH))));
  }
  return notes.map((n) => {
    const offset = offsets.get(n);
    if (offset === undefined || offset === (n.offset ?? 0)) return n;
    const { offset: _old, ...rest } = n;
    return offset ? { ...rest, offset } : rest;
  });
}
