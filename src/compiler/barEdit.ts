import { MAX_BARS, sectionsOf, type ProjectDocument, type Section, type TimelineClip, type Track } from '../types/project';
import { editPoints, lanesOf } from './automation';
import { splitClip } from './splitClip';

/** Insert empty bars before the range, take the range out, or play it a second time right after itself. */
export type BarEdit = 'insert' | 'delete' | 'duplicate';

/** The bars from bar line `from` up to bar line `to`, counted from 0. */
export interface BarRange {
  from: number;
  to: number;
}

type MakeId = (prefix: string) => string;

/**
 * A Track's Clips as they are heard from bar `after` on: where Clips overlap (a drag allows it), the later one only starts once the
 * earlier one ends, and still from its own first bar. Cutting them as drawn would change that.
 */
function heard(clips: TimelineClip[], after: number): TimelineClip[] {
  const trimmed = new Map<TimelineClip, TimelineClip | null>();
  let cursor = 0;
  for (const clip of [...clips].sort((a, b) => a.startBar - b.startBar)) {
    const end = clip.startBar + clip.lengthBars;
    // Overlaps that are over by then are not touched: the Live view still launches those Clips whole
    if (clip.startBar < cursor && end > after) trimmed.set(clip, end > cursor ? { ...clip, startBar: cursor, lengthBars: end - cursor } : null);
    cursor = Math.max(cursor, end);
  }
  return clips.flatMap((c) => (trimmed.has(c) ? (trimmed.get(c) ?? []) : [c]));
}

/** Cuts every Clip that runs across the bar line, so that each piece is on one side of it. */
function cutAt(clips: TimelineClip[], bar: number, makeId: MakeId): TimelineClip[] {
  return clips.flatMap((c) => (c.startBar < bar && c.startBar + c.lengthBars > bar ? (splitClip(c, bar, makeId('clip')) ?? [c]) : [c]));
}

const shift = <T extends { startBar: number }>(c: T, from: number, by: number): T => (c.startBar >= from ? { ...c, startBar: c.startBar + by } : c);

/** Automation belongs to the bars, so it moves with them. */
function editAutomation(track: Track, edit: BarEdit, { from, to }: BarRange): Track {
  const lanes = lanesOf(track);
  if (!lanes.length) return track;
  return { ...track, automation: Object.fromEntries(lanes.map(([target, points]) => [target, editPoints(points, edit, from, to)])) };
}

function editTrack(track: Track, edit: BarEdit, { from, to }: BarRange, makeId: MakeId): Track {
  const length = to - from;
  // A Track with nothing from the first touched bar line on stays as it is
  if (!track.clips.some((c) => c.startBar + c.lengthBars > from)) return track;
  let clips = heard(track.clips, from);
  if (edit === 'insert') clips = cutAt(clips, from, makeId).map((c) => shift(c, from, length));
  else {
    clips = cutAt(cutAt(clips, from, makeId), to, makeId);
    const inside = (c: TimelineClip) => c.startBar >= from && c.startBar < to;
    if (edit === 'delete') clips = clips.filter((c) => !inside(c)).map((c) => shift(c, to, -length));
    else {
      const copies = clips.filter(inside).map((c) => ({ ...structuredClone(c), id: makeId('clip'), startBar: c.startBar + length }));
      clips = [...clips.map((c) => shift(c, to, length)), ...copies];
    }
  }
  return { ...track, clips };
}

/** Where the loop lands. It moves with the music it was around, and one around the whole song stays so. */
function moveLoop(project: ProjectDocument, edit: BarEdit, { from, to }: BarRange, totalBars: number) {
  const { loopStart, loopEnd } = project;
  if (loopStart <= 0 && loopEnd >= project.totalBars) return { loopStart: 0, loopEnd: totalBars };
  const length = to - from;
  let start = loopStart;
  let end = loopEnd;
  if (edit === 'delete') {
    const move = (bar: number) => (bar <= from ? bar : bar >= to ? bar - length : from);
    start = move(loopStart);
    end = move(loopEnd);
    // A loop inside the deleted bars lands on what follows them
    if (end <= start) end = start + (loopEnd - loopStart);
  } else {
    const at = edit === 'insert' ? from : to;
    if (loopStart >= at) start += length;
    if (loopEnd > at) end += length;
  }
  end = Math.max(1, Math.min(end, totalBars));
  return { loopStart: Math.max(0, Math.min(start, end - 1)), loopEnd: end };
}

/**
 * Where the Sections land, staying with their music: inserted bars lengthen the Section they are put into, a deleted
 * Section whose end survives moves up to the cut, and duplicated bars bring their Section names with them.
 */
function moveSections(sections: Section[], edit: BarEdit, { from, to }: BarRange, totalBars: number, makeId: MakeId): Section[] {
  const length = to - from;
  if (edit === 'insert') return sections.map((s) => shift(s, from, length));
  const inside = sections.filter((s) => s.startBar >= from && s.startBar < to);
  if (edit === 'delete') {
    const kept = sections.filter((s) => s.startBar < from || s.startBar >= to).map((s) => shift(s, to, -length));
    const last = inside.at(-1);
    // Without a Section of its own, the bar behind the cut belongs to the last one that started inside it
    if (last && to < totalBars && !sections.some((s) => s.startBar === to)) kept.push({ ...last, startBar: from });
    return kept.sort((a, b) => a.startBar - b.startBar);
  }
  const copies = inside.map((s) => ({ ...s, id: makeId('section'), startBar: s.startBar + length }));
  // Where the range begins in the middle of a Section and runs into another, the copy has to say which it begins with
  const running = sections.filter((s) => s.startBar <= from).at(-1);
  if (running && running.startBar < from && inside.length) copies.unshift({ ...running, id: makeId('section'), startBar: to });
  return [...sections.map((s) => shift(s, to, length)), ...copies].sort((a, b) => a.startBar - b.startBar);
}

/**
 * The Project with the edit done on all Tracks, or null when there is nothing to do or the song would get too long.
 * Clips that cross an edge are split, and every piece keeps sounding as it did.
 */
export function editBars(project: ProjectDocument, edit: BarEdit, range: BarRange, makeId: MakeId): ProjectDocument | null {
  const { from, to } = range;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > project.totalBars) return null;
  const length = to - from;
  const totalBars = edit === 'delete' ? Math.max(1, project.totalBars - length) : project.totalBars + length;
  // An imported Project may already be longer than the interface makes one
  if (totalBars > Math.max(MAX_BARS, project.totalBars)) return null;
  return {
    ...project,
    totalBars,
    ...moveLoop(project, edit, range, totalBars),
    tracks: project.tracks.map((t) => editAutomation(editTrack(t, edit, range, makeId), edit, range)),
    ...(project.sections && { sections: moveSections(sectionsOf(project), edit, range, project.totalBars, makeId) }),
  };
}
