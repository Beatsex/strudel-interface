import type { ClipGrid, DrumLane, ProjectDocument, TimelineClip, Track } from '../../types/project';
import { failResult, type Candidate, type OperationResult } from './result';

export type Resolved<T> = { found: T } | { failed: OperationResult };

const named = (items: { id: string; name: string }[]): Candidate[] => items.map(({ id, name }) => ({ id, name }));

/** An exact id wins; otherwise a case-insensitive name. None or several is a failure listing the candidates. */
function pick<T extends { id: string; name: string }>(items: T[], ref: string, what: string): Resolved<T> {
  const byId = items.find((i) => i.id === ref);
  if (byId) return { found: byId };
  const key = ref.trim().toLowerCase();
  const matches = items.filter((i) => i.name.trim().toLowerCase() === key);
  if (matches.length === 1) return { found: matches[0] };
  if (matches.length > 1) return { failed: failResult(`${what} "${ref}" is ambiguous`, named(matches)) };
  return { failed: failResult(`No ${what.toLowerCase()} "${ref}"`, named(items)) };
}

export function resolveTrack(project: ProjectDocument, ref: string): Resolved<Track> {
  return pick(project.tracks, ref, 'Track');
}

/**
 * A Clip by id, by name, or as `Track@bar` with the bar counted from 1 as the app shows it
 * (a Clip starting there).
 */
export function resolveClip(project: ProjectDocument, ref: string): Resolved<{ track: Track; clip: TimelineClip }> {
  const at = /^(.+)@(\d+)$/.exec(ref.trim());
  if (at) {
    const track = resolveTrack(project, at[1]);
    if ('failed' in track) return track;
    const bar = Number(at[2]) - 1;
    const clip = track.found.clips.find((c) => c.startBar === bar);
    if (clip) return { found: { track: track.found, clip } };
    return {
      failed: failResult(
        `Track "${track.found.name}" has no clip starting at bar ${at[2]}`,
        track.found.clips.map((c) => ({ id: c.id, name: `${track.found.name}@${c.startBar + 1} ${c.name}` })),
      ),
    };
  }
  const all = project.tracks.flatMap((track) => track.clips.map((clip) => ({ id: clip.id, name: clip.name, track, clip })));
  const hit = pick(all, ref, 'Clip');
  if ('failed' in hit) {
    const label = new Map(all.map((c) => [c.id, `${c.track.name}@${c.clip.startBar + 1} ${c.clip.name}`]));
    const error = hit.failed.error!;
    const candidates = error.candidates?.map((c) => ({ id: c.id, name: label.get(c.id) ?? c.name }));
    return { failed: { ...hit.failed, error: { ...error, candidates } } };
  }
  return { found: { track: hit.found.track, clip: hit.found.clip } };
}

/** A Lane of a drum Grid by id or by its sound (`sd`, `hh|oh`). */
export function resolveLane(grid: ClipGrid, ref: string): Resolved<DrumLane> {
  const byId = grid.drumLanes.find((l) => l.id === ref);
  if (byId) return { found: byId };
  const key = ref.trim().toLowerCase();
  const matches = grid.drumLanes.filter((l) => l.sound.trim().toLowerCase() === key);
  const candidates = (lanes: DrumLane[]) => lanes.map((l) => ({ id: l.id, name: l.sound }));
  if (matches.length === 1) return { found: matches[0] };
  if (matches.length > 1) return { failed: failResult(`Lane "${ref}" is ambiguous`, candidates(matches)) };
  return { failed: failResult(`No lane "${ref}"`, candidates(grid.drumLanes)) };
}
