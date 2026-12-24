import type { ProjectDocument } from '../types/project';

/** What the transport offers. A Project can hold others, from a MIDI file for example. */
export const TIME_SIGNATURES = ['2/4', '3/4', '4/4', '5/4', '6/8', '7/8'] as const;
export type TimeSignature = (typeof TIME_SIGNATURES)[number];

type Bar = Pick<ProjectDocument, 'beatsPerCycle' | 'beatUnit'>;

/** Bar length in quarter notes; a file may hold a length no bar can have. */
export const barQuarters = (beatsPerCycle: number): number => (beatsPerCycle > 0 ? beatsPerCycle : 1);

/** The saved unit when it fits the bar, else the coarsest that does; older Projects saved only the bar length. */
export function timeSignature({ beatsPerCycle, beatUnit }: Bar): { beats: number; unit: number } {
  const quarters = barQuarters(beatsPerCycle);
  const fits = (unit: number) => Number.isInteger((quarters * unit) / 4);
  const saved = [1, 2, 4, 8, 16, 32, 64].find((unit) => unit === beatUnit && fits(unit));
  const unit = saved ?? [4, 8, 16, 32, 64].find(fits) ?? 4;
  return { beats: (quarters * unit) / 4, unit };
}

export function signatureLabel(bar: Bar): string {
  const { beats, unit } = timeSignature(bar);
  return `${beats}/${unit}`;
}

/** The beat, from 0, that sounds at a position in the bar, 0..1. */
export const beatAt = (position: number, beats: number): number => Math.floor(position * beats + 1e-6);

/** Bar:beat:sixteenth, counted from 1, for a position in bars. */
export function formatPosition(position: number, signature: Bar): string {
  const { beats, unit } = timeSignature(signature);
  // A beat such as 5/7 of a bar is not exact, so a hair before a line counts as on it
  const at = position + 1e-6;
  const inBeats = (at % 1) * beats;
  const sixteenth = Math.floor((inBeats % 1) * (16 / unit));
  return `${String(Math.floor(at) + 1).padStart(2, '0')}:${Math.floor(inBeats) + 1}:${sixteenth + 1}`;
}
