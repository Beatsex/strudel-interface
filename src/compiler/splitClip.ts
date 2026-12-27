import type { AudioRegion, TimelineClip } from '../types/project';

const finite = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/**
 * A split Clip's `cut`, read safely (Project files are anyone's): it plays from bar `from` of content that moves on
 * `of` bars with every pass of the loop, as the whole Clip did.
 */
export function cutOf(clip: Pick<TimelineClip, 'cut' | 'lengthBars'>): { from: number; of: number } | null {
  if (!clip.cut) return null;
  const from = Math.max(0, finite(clip.cut.from, 0));
  // A half made longer than what was left of the whole plays on into it
  return { from, of: Math.max(finite(clip.cut.of, 0), from + clip.lengthBars) };
}

/**
 * A split audio Clip holds the Regions of the whole and plays its own stretch of them, so it loops just that in Live.
 * A recording instead starts partway into a loop of `cut.of` bars, like the Clip that was heard.
 */
export function audioRegions(clip: TimelineClip): AudioRegion[] {
  const regions = Array.isArray(clip.regions) ? clip.regions : [];
  const from = clip.offsetBars === undefined ? (cutOf(clip)?.from ?? 0) : 0;
  return from ? regions.map((r) => ({ ...r, at: finite(r?.at, 0) - from })) : regions;
}

export const audioBars = (clip: TimelineClip) => (clip.offsetBars === undefined ? clip.lengthBars : finite(clip.cut?.of, clip.lengthBars));

/**
 * A Clip in the form a recording of it, or what is left of it beside one, can take: with another start and length it
 * still has to read the same content, so the length it loops over is written down.
 */
export function pinContent(clip: TimelineClip): TimelineClip {
  if (clip.mode !== 'audio') return clip.cut ? { ...clip, cut: cutOf(clip)! } : clip;
  if (clip.offsetBars !== undefined) return clip;
  return { ...clip, regions: audioRegions(clip), cut: { from: 0, of: clip.lengthBars } };
}

type Span = Pick<TimelineClip, 'startBar' | 'lengthBars'>;

/** The bar line inside the Clip nearest to `bar`, where the pointer is; null for a Clip of one bar. */
export function splitBarAt(clip: Span, bar: number): number | null {
  if (clip.lengthBars < 2) return null;
  return Math.min(clip.startBar + clip.lengthBars - 1, Math.max(clip.startBar + 1, Math.round(bar)));
}

/** Where a split without a pointer lands: at the playhead, or in the middle when it is not inside the Clip. */
export function splitBarForPlayhead(clip: Span, playhead: number): number | null {
  const line = Math.round(playhead);
  const inside = line > clip.startBar && line < clip.startBar + clip.lengthBars;
  return splitBarAt(clip, inside ? line : clip.startBar + Math.floor(clip.lengthBars / 2));
}

/** A fade-in belongs to where a Clip begins and a fade-out to where it ends, so a cut takes neither along (#64). */
type Faded = TimelineClip & { fadeInBars?: number; fadeOutBars?: number };

/** Two Clips that together play what `clip` played, meeting at the bar line `atBar`; null if it is not inside. */
export function splitClip(clip: TimelineClip, atBar: number, newId: string): [TimelineClip, TimelineClip] | null {
  const first = atBar - clip.startBar;
  if (!Number.isInteger(first) || first < 1 || first > clip.lengthBars - 1) return null;
  const read = cutOf(clip) ?? { from: 0, of: clip.lengthBars };
  const { from } = read;
  // A recording of audio can be longer than the loop it repeats, and its halves have to keep repeating that loop
  const of = clip.mode === 'audio' && clip.offsetBars !== undefined && clip.cut ? audioBars(clip) : read.of;
  const left: Faded = { ...clip, lengthBars: first, cut: { from, of } };
  const right: Faded = { ...clip, id: newId, startBar: atBar, lengthBars: clip.lengthBars - first, cut: { from: from + first, of } };
  delete left.fadeOutBars;
  delete right.fadeInBars;
  return [left, right];
}

const content = (c: TimelineClip) => JSON.stringify([c.mode, c.patternOverride, c.rawCode, c.grid, c.regions, c.offsetBars]);

const continues = (a: TimelineClip, b: TimelineClip): boolean => {
  const left = cutOf(a);
  const right = cutOf(b);
  // A fade at the join was asked for, so the two stay apart
  if ((a as Faded).fadeOutBars || (b as Faded).fadeInBars) return false;
  return Boolean(left && right) && b.startBar === a.startBar + a.lengthBars && right!.from === left!.from + a.lengthBars
    && a.cut!.of === b.cut!.of && content(a) === content(b);
};

/**
 * Neighbouring halves nobody has changed, taken as one Clip again, so that a split alone leaves the code as it was,
 * also when the loop starts in the middle. `clips` are in Arrangement order; `ids` are the Clips each one stands for.
 */
export function rejoinClips(clips: TimelineClip[]): { clip: TimelineClip; ids: string[] }[] {
  const joined: { clip: TimelineClip; ids: string[]; last: TimelineClip }[] = [];
  for (const clip of clips) {
    const before = joined[joined.length - 1];
    if (before && continues(before.last, clip)) {
      const joinedClip: Faded = { ...before.clip, lengthBars: before.clip.lengthBars + clip.lengthBars };
      if ((clip as Faded).fadeOutBars) joinedClip.fadeOutBars = (clip as Faded).fadeOutBars;
      before.clip = joinedClip;
      before.ids.push(clip.id);
      before.last = clip;
    } else joined.push({ clip, ids: [clip.id], last: clip });
  }
  return joined.map(({ clip, ids }) => {
    const whole = ids.length > 1 && cutOf(clip)!.from === 0 && clip.lengthBars === clip.cut!.of;
    return { clip: whole ? { ...clip, cut: undefined } : clip, ids };
  });
}
