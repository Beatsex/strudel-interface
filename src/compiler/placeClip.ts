import { detectTrackGridKind, NODE_TEMPLATES, type GridKind, type TimelineClip, type Track } from '../types/project';
import { pluggedIn, SOURCE_TYPES } from './compileGraph';
import { gridFromClip } from './seedGrid';

export type ClipOrigin = Pick<Track, 'id' | 'nodes' | 'edges'>;

export type PlaceRefusal =
  /** The Clip would reach past the last bar. */
  | 'range'
  /** Another Clip already holds some of those bars. */
  | 'taken'
  /** The target's Patch has no source for the Clip to play through. */
  | 'noSource'
  | 'needsDrums'
  | 'needsNotes'
  /** A Patch Clip whose notes a Grid cannot hold exactly. */
  | 'patch';

export type Placement = { ok: true; clip: TimelineClip; converted: boolean } | { ok: false; reason: PlaceRefusal };

const has = (track: Pick<Track, 'nodes'>, ...types: string[]) => track.nodes.some((n) => types.includes(n.type));
const playsDrums = (t: Pick<Track, 'nodes'>) => has(t, 'drumPattern') || !has(t, 'notePattern', 'synthVoice', 'chordPattern');
const playsNotes = (t: Pick<Track, 'nodes'>) => has(t, 'notePattern', 'synthVoice', 'chordPattern') || !has(t, 'drumPattern');

function hasSource(track: Pick<Track, 'nodes' | 'edges'>): boolean {
  const reached = pluggedIn(track);
  return track.nodes.some((n) => SOURCE_TYPES.has(n.type) && !n.bypassed && reached.has(n.id));
}

/** Modules that change which notes or hits play; a Clip that leaves its Track would leave them behind. */
function changesEvents(track: Pick<Track, 'nodes' | 'edges'>): boolean {
  const reached = pluggedIn(track);
  return track.nodes.some(
    (n) => !n.bypassed && reached.has(n.id) && (NODE_TEMPLATES[n.type]?.category === 'transform'),
  );
}

/** The Clip as `to` can play it, or why it cannot. Its content stays: only a Patch Clip turns into a Grid. */
function adapt(clip: TimelineClip, from: ClipOrigin, to: Track): Placement {
  const keep: Placement = { ok: true, clip, converted: false };
  if (from.id === to.id || clip.mode === 'code') return keep;
  if (!hasSource(to)) return { ok: false, reason: 'noSource' };
  if (clip.mode === 'audio') return keep;

  const needs = (kind: GridKind): PlaceRefusal => (kind === 'drums' ? 'needsDrums' : 'needsNotes');

  if (clip.mode === 'pattern' && clip.patternOverride.trim()) {
    // The override compiles as the target's kind of pattern, so both have to agree
    const kind = detectTrackGridKind(from);
    return detectTrackGridKind(to) === kind ? keep : { ok: false, reason: needs(kind) };
  }

  let next = clip;
  if (clip.mode !== 'grid') {
    const { grid, lossless } = gridFromClip(from, { ...clip, lengthBars: clip.lengthBars + (clip.offsetBars ?? 0) });
    if (!lossless || changesEvents(from)) return { ok: false, reason: 'patch' };
    next = { ...clip, mode: 'grid', grid };
  }
  const grid = next.grid;
  if (!grid) return keep;
  if (!(grid.kind === 'drums' ? playsDrums(to) : playsNotes(to))) return { ok: false, reason: needs(grid.kind) };
  // A lane bound to a drum source of the old Patch plays through the new one's first
  const drumLanes = grid.drumLanes.map((lane) => {
    if (!lane.source || to.nodes.some((n) => n.id === lane.source)) return lane;
    const { source: _old, ...rest } = lane;
    return rest;
  });
  return { ok: true, clip: { ...next, grid: { ...grid, drumLanes } }, converted: next !== clip };
}

/**
 * Where `clip` from Track `from` would land on Track `to` at `startBar`. `moving` is the Clip's own id when it
 * leaves its old place; a move along its own Track may overlap, as dragging always could.
 */
export function placeClip(
  clip: TimelineClip,
  from: ClipOrigin,
  to: Track,
  startBar: number,
  totalBars: number,
  moving?: string,
): Placement {
  if (startBar < 0 || startBar + clip.lengthBars > totalBars) return { ok: false, reason: 'range' };
  const sameTrackMove = moving !== undefined && from.id === to.id;
  const end = startBar + clip.lengthBars;
  if (!sameTrackMove && to.clips.some((c) => c.id !== moving && c.startBar < end && c.startBar + c.lengthBars > startBar)) {
    return { ok: false, reason: 'taken' };
  }
  const result = adapt(clip, from, to);
  return result.ok ? { ...result, clip: { ...result.clip, startBar } } : result;
}
