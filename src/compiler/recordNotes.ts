import { createDefaultGrid, detectTrackGridKind, patternBar, type ClipGrid, type ProjectDocument, type TimelineClip, type Track } from '../types/project';
import { noteMidi } from './clipPreview';
import { DRUMS } from './exportMidi';
import { gridResolution, roundStep, stepStart } from './resolution';

/** A played key: `start` and `end` are bars of the Arrangement, such as 2.5 for the middle of the third bar. */
export interface PlayedKey {
  start: number;
  end: number;
  /** A MIDI note, or for a drum Track the drum's sound name. */
  note: number | string;
  velocity?: number;
}

export type RecordRefusal =
  /** The Clip there is not a Grid. */
  | 'clip'
  /** The position is outside the Arrangement. */
  | 'range';

const NAMES = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'];
export const pitchName = (midi: number) => `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

/** The drum sound of a General MIDI key, as the Step Sequencer names it; null for a key without one. */
export const drumSound = (key: number): string | null => Object.entries(DRUMS).find(([, k]) => k === key)?.[0] ?? null;

/** The name a Track already gives that drum ("sbd" is a kick too), so that a key is heard as it will be written. */
export const trackDrum = (track: Track, sound: string): string =>
  track.clips.flatMap((c) => c.grid?.drumLanes ?? []).find((l) => DRUMS[l.sound.split(':')[0].toLowerCase()] === DRUMS[sound])?.sound ?? sound;

/** The bar line a new Clip starts on and its length: up to 4 bars, inside the loop and clear of other Clips. */
function freeStretch(project: ProjectDocument, track: Track, bar: number): { startBar: number; lengthBars: 1 | 2 | 4 } {
  const [from, to] = project.loopEnabled ? [project.loopStart, project.loopEnd] : [0, project.totalBars];
  const before = track.clips.map((c) => c.startBar + c.lengthBars).filter((end) => end <= bar);
  const after = track.clips.map((c) => c.startBar).filter((start) => start > bar);
  const aligned = from + Math.floor((bar - from) / 4) * 4;
  const startBar = Math.max(aligned, from, ...before);
  const room = Math.min(startBar + 4, to, ...after) - startBar;
  const lengthBars = room >= 4 ? 4 : room >= 2 && bar < startBar + 2 ? 2 : 1;
  return { startBar: lengthBars === 1 ? bar : startBar, lengthBars };
}

/** Where in the Grid a position falls: the nearest step, which may be the first one of the next bar. */
function snap(grid: ClipGrid, position: number): { bar: number; step: number; steps: number } {
  const res = gridResolution(grid);
  let bar = Math.floor(position);
  const starts = Array.from({ length: res.stepsPerBar + 1 }, (_, i) => (i === res.stepsPerBar ? 1 : stepStart(res, i)));
  let step = starts.reduce((best, s, i) => (Math.abs(s - (position - bar)) < Math.abs(starts[best] - (position - bar)) ? i : best), 0);
  if (step === res.stepsPerBar) {
    step = 0;
    bar++;
  }
  return { bar, step, steps: res.stepsPerBar };
}

/**
 * Writes a played key into the Grid Clip that sounds there, snapped to its steps; where the Track has no
 * Clip, a new Grid Clip is made. Other kinds of Clips are never changed.
 */
export function recordNote(project: ProjectDocument, trackId: string, key: PlayedKey, makeId: (prefix: string) => string): { project: ProjectDocument } | { refused: RecordRefusal } {
  const track = project.tracks.find((t) => t.id === trackId);
  if (!track) return { refused: 'range' };
  const covering = (bar: number) => track.clips.find((c) => bar >= c.startBar && bar < c.startBar + c.lengthBars);
  const kind = typeof key.note === 'string' ? 'drums' : 'melodic';

  const here = covering(Math.floor(key.start));
  let at = snap(here?.grid ?? createDefaultGrid(kind), key.start);
  // Rounded up past the loop's end: that is its beginning
  if (project.loopEnabled && at.bar >= project.loopEnd) at = { ...at, bar: project.loopStart };
  if (at.bar < 0 || at.bar >= project.totalBars) return { refused: 'range' };

  let clip: TimelineClip | undefined = covering(at.bar);
  if (!clip) {
    const { startBar, lengthBars } = freeStretch(project, track, at.bar);
    const empty = createDefaultGrid(detectTrackGridKind(track));
    clip = { id: makeId('clip'), name: `Clip @${startBar + 1}`, startBar, lengthBars, mode: 'grid', patternOverride: '', rawCode: '', grid: { ...empty, kind, bars: lengthBars, drumLanes: kind === 'drums' ? empty.drumLanes : [] } };
  }
  if (clip.mode !== 'grid' || !clip.grid || clip.grid.kind !== kind) return { refused: 'clip' };

  const grid = clip.grid;
  const bar = ((patternBar(clip, at.bar) % grid.bars) + grid.bars) % grid.bars;
  const step = bar * at.steps + at.step;
  let next: ClipGrid;
  if (typeof key.note === 'string') {
    const wanted = DRUMS[key.note];
    // The first Lane that plays this drum, whatever it calls it ("sbd" is a kick too)
    const lane = grid.drumLanes.find((l) => DRUMS[l.sound.split(':')[0].toLowerCase()] === wanted);
    const hit = lane ?? { id: makeId('lane'), sound: key.note, steps: [] as number[] };
    if (hit.steps.includes(step)) return { project };
    const changed = { ...hit, steps: [...hit.steps, step].sort((a, b) => a - b) };
    next = { ...grid, drumLanes: lane ? grid.drumLanes.map((l) => (l === lane ? changed : l)) : [...grid.drumLanes, changed] };
  } else {
    const pitch = pitchName(key.note);
    const length = roundStep(Math.max(1, Math.min(at.steps - at.step, Math.round((key.end - key.start) * at.steps))));
    // The newest take of a pitch wins over what it covers
    const kept = grid.notes.filter((n) => !(noteMidi(n.pitch) === key.note && n.step < step + length && step < n.step + n.length));
    next = { ...grid, notes: [...kept, { id: makeId('note'), pitch, step, length, ...(key.velocity !== undefined && key.velocity < 1 && { velocity: key.velocity }) }] };
  }

  const written = { ...clip, grid: next };
  const clips = track.clips.some((c) => c.id === written.id) ? track.clips.map((c) => (c.id === written.id ? written : c)) : [...track.clips, written];
  return { project: { ...project, tracks: project.tracks.map((t) => (t === track ? { ...track, clips } : t)) } };
}

/** The Project that plays just one key on one Track, through its Patch, for hearing it as it is played. */
export function voiceProject(project: ProjectDocument, track: Track, note: number | string): ProjectDocument | null {
  const bare: ProjectDocument = {
    ...project,
    loopEnabled: false,
    totalBars: 1,
    tracks: [{ ...track, automation: undefined, clips: [], mixer: { ...track.mixer, muted: false, solo: false } }],
  };
  const result = recordNote(bare, track.id, { start: 0, end: 0.25, note }, (prefix) => `voice_${prefix}`);
  return 'project' in result ? result.project : null;
}
