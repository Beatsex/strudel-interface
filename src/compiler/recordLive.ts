import { pinContent } from './splitClip';
import { type ProjectDocument, type TimelineClip, type Track } from '../types/project';
import type { LiveSlot } from './compileProject';

/** A Clip (or silence) heard from bar line `at` on; its first bar was at `from`. Both are absolute cycles. */
interface TakeEntry {
  at: number;
  /** As it was when launched, so deleting it later loses nothing that was heard. */
  clip: TimelineClip | null;
  from: number;
}

/** A Live performance being recorded: what each Track plays, launch by launch. */
export interface LiveTake {
  start: number;
  tracks: Record<string, TakeEntry[]>;
}

/** Notes the launches in `slots` that the take does not have yet. Call it at the start and after every launch. */
export function recordSlots(take: LiveTake, slots: Record<string, LiveSlot>, project: ProjectDocument): LiveTake {
  const tracks = { ...take.tracks };
  for (const [trackId, { clipId, from, queued }] of Object.entries(slots)) {
    const find = (id: string | null) => project.tracks.find((t) => t.id === trackId)?.clips.find((c) => c.id === id) ?? null;
    const landed = queued && queued.at <= take.start;
    const entries = tracks[trackId] ?? [landed ? { at: take.start, clip: find(queued.clipId), from: queued.at } : { at: take.start, clip: find(clipId), from }];
    const known = entries.at(-1);
    // Already noted, by a launch on another Track
    if (!queued || landed || (known?.at === queued.at && known.clip?.id === (queued.clipId ?? undefined))) tracks[trackId] = entries;
    // A launch replaces the one still waiting for the same bar
    else tracks[trackId] = [...entries.filter((e) => e.at < queued.at), { at: queued.at, clip: find(queued.clipId), from: queued.at }];
  }
  return { ...take, tracks };
}

/** The take up to cycle `end` as new Clips per Track, with its first bar on bar `at` of the Arrangement. */
function takeClips(project: ProjectDocument, take: LiveTake, end: number, at: number, makeId: (prefix: string) => string): Record<string, TimelineClip[]> {
  const shift = at - take.start;
  return Object.fromEntries(
    project.tracks.map((track) => {
      const entries = (take.tracks[track.id] ?? []).filter((e) => e.at < end);
      const clips = entries.flatMap((entry, i): TimelineClip[] => {
        if (!entry.clip) return [];
        const offsetBars = (entry.clip.offsetBars ?? 0) + entry.at - entry.from;
        return [{ ...pinContent(entry.clip), fadeInBars: undefined, fadeOutBars: undefined, id: makeId('clip'), startBar: entry.at + shift, lengthBars: (entries[i + 1]?.at ?? end) - entry.at, offsetBars }];
      });
      return [track.id, clips];
    }),
  );
}

/** Makes room from bar `from` to `to`: Clips inside go, Clips that reach in keep the part outside. */
function clearBars(track: Track, from: number, to: number, makeId: (prefix: string) => string): TimelineClip[] {
  return track.clips.flatMap((clip) => {
    const end = clip.startBar + clip.lengthBars;
    if (end <= from || clip.startBar >= to) return [clip];
    const whole = pinContent(clip);
    const before = clip.startBar < from ? [{ ...whole, lengthBars: from - clip.startBar, fadeOutBars: undefined }] : [];
    const offsetBars = (clip.offsetBars ?? 0) + to - clip.startBar;
    const after = end > to ? [{ ...whole, id: before.length ? makeId('clip') : clip.id, startBar: to, lengthBars: end - to, offsetBars, fadeInBars: undefined }] : [];
    return [...before, ...after];
  });
}

export interface PlacedTake {
  project: ProjectDocument;
  /** The bars it fills, first inclusive, last exclusive. */
  bars: [number, number];
}

/**
 * Writes the take up to cycle `end` into the Arrangement and loops it. It goes to bar `at`, where it was heard. If any
 * Clip is in those bars it goes behind the last Clip instead, unless `replace` clears them. Null when nothing was heard.
 */
export function placeTake(
  project: ProjectDocument,
  take: LiveTake,
  { end, at, replace, makeId }: { end: number; at: number; replace: boolean; makeId: (prefix: string) => string },
): PlacedTake | null {
  const length = end - take.start;
  const clips = project.tracks.flatMap((t) => t.clips);
  const free = !clips.some((c) => c.startBar < at + length && c.startBar + c.lengthBars > at);
  const first = replace || free ? at : Math.max(...clips.map((c) => c.startBar + c.lengthBars));
  const last = first + length;
  const recorded = takeClips(project, take, end, first, makeId);
  if (Object.values(recorded).every((list) => list.length === 0)) return null;
  return {
    bars: [first, last],
    project: {
      ...project,
      totalBars: Math.max(project.totalBars, last),
      loopStart: first,
      loopEnd: last,
      loopEnabled: true,
      tracks: project.tracks.map((t) => ({ ...t, clips: [...clearBars(t, first, last, makeId), ...recorded[t.id]] })),
    },
  };
}
