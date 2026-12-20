import { transpiler } from '@strudel/transpiler';
import { compileProject } from '../../compiler/compileProject';
import { clonePreset, emptyProject, PRESET_PROJECTS } from '../../store/presets';
import { createTrack, type NewTrackKind } from '../../store/newTrack';
import { noteMidi } from '../../compiler/clipPreview';
import { DEFAULT_LENGTH, DEFAULT_PITCH, isPolyLane, setStep, updateLane } from '../../compiler/lane';
import {
  createDefaultGrid,
  type ClipGrid,
  type DrumLane,
  type GridKind,
  type ProjectDocument,
  type TimelineClip,
  type Track,
} from '../../types/project';
import { resolveClip, resolveLane, resolveTrack } from './resolve';
import { failResult, okResult, type Applied, type OperationResult } from './result';

let idCounter = 0;
/** Ids in the app's style (`trk_…`, `clip_…`), unique within a process. */
export function makeId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_a${idCounter}`;
}

/** Strudel code the parser rejects, as warnings. The transpiler also parses every mini-notation string. */
export function checkCode(code: string): string[] {
  try {
    (transpiler as (input: string, options: object) => unknown)(code, {});
    return [];
  } catch (err) {
    return [`Strudel code does not parse: ${err instanceof Error ? err.message : String(err)}`];
  }
}

/** The whole Project's export code, with the compiler's and the parser's warnings. */
function compiled(project: ProjectDocument): { code: string; warnings: string[] } {
  const out = compileProject(project);
  return { code: out.cleanCode, warnings: [...out.warnings, ...checkCode(out.cleanCode)] };
}

/** One Track's compiled expression, with its warnings and the parser's. */
export function trackCode(project: ProjectDocument, trackId: string): { code: string; warnings: string[] } {
  const track = compileProject(project).cleanTracks.find((t) => t.trackId === trackId);
  if (!track) return { code: '', warnings: [] };
  return { code: track.expression, warnings: [...track.warnings, ...checkCode(track.expression)] };
}

/** What a Track is, read from the source Module of its Patch. */
export function trackKind(track: Track): string {
  const types = new Set(track.nodes.map((n) => n.type));
  if (types.has('drumPattern')) return 'drums';
  if (types.has('rawCode')) return 'code';
  if (types.has('notePattern')) return 'synth';
  return 'custom';
}

const describeTrack = (t: Track) =>
  `${t.name} (${trackKind(t)}, orbit ${t.orbit}${t.mixer.muted ? ', muted' : ''}): ` +
  (t.clips.length
    ? t.clips.map((c) => `${c.name} bars ${c.startBar + 1}-${c.startBar + c.lengthBars} [${c.mode}]`).join(', ')
    : 'no clips');

/** A new Project, blank or copied from a preset, with a fresh id so it never overwrites the preset. */
export function projectNew(opts: { preset?: string; name?: string } = {}): Applied {
  let project: ProjectDocument;
  if (opts.preset) {
    const preset = PRESET_PROJECTS.find((p) => p.id === opts.preset || p.name.toLowerCase() === opts.preset!.toLowerCase());
    if (!preset) {
      return {
        project: emptyProject(),
        result: failResult(`No preset "${opts.preset}"`, PRESET_PROJECTS.map((p) => ({ id: p.id, name: p.name }))),
      };
    }
    project = { ...clonePreset(preset.id), id: makeId('prj') };
  } else {
    project = emptyProject();
  }
  if (opts.name) project = { ...project, name: opts.name };
  const { code, warnings } = compiled(project);
  return {
    project,
    result: okResult(`New project "${project.name}" with ${project.tracks.length} tracks at ${project.bpm} BPM`, { code, warnings }),
  };
}

/** An overview: tempo, loop and every Track with its Clips. Adapters add the full JSON. */
export function projectShow(project: ProjectDocument): OperationResult {
  const loop = project.loopEnabled ? `loop bars ${project.loopStart + 1}-${project.loopEnd}` : 'loop off';
  const lines = [
    `Project "${project.name}": ${project.bpm} BPM, ${project.beatsPerCycle} beats per bar, ${project.totalBars} bars, ${loop}`,
    ...project.tracks.map((t) => `- ${describeTrack(t)}`),
  ];
  return okResult(lines.join('\n'));
}

/** The Project compiled to Strudel code, as the app exports it. */
export function projectCompile(project: ProjectDocument): OperationResult {
  const { code, warnings } = compiled(project);
  return okResult(`Compiled "${project.name}" (${project.tracks.length} tracks)`, { code, warnings });
}

/** Add a Track with the app's starter Patch for its kind. Names must be unique. */
export function trackAdd(project: ProjectDocument, opts: { name: string; kind?: NewTrackKind }): Applied {
  const name = opts.name.trim();
  if (!name) return { project, result: failResult('A track needs a name') };
  const clash = project.tracks.find((t) => t.name.trim().toLowerCase() === name.toLowerCase());
  if (clash) return { project, result: failResult(`A track named "${clash.name}" already exists`, [{ id: clash.id, name: clash.name }]) };
  const track = { ...createTrack(project, opts.kind ?? 'synth', makeId), name };
  const next = { ...project, tracks: [...project.tracks, track] };
  const { code, warnings } = trackCode(next, track.id);
  return { project: next, result: okResult(`Added track ${describeTrack(track)}`, { code, warnings }) };
}

/** Every Track with its kind, orbit and Clips. */
export function trackList(project: ProjectDocument): OperationResult {
  if (!project.tracks.length) return okResult('No tracks');
  return okResult(project.tracks.map(describeTrack).join('\n'));
}


// ---------------------------------------------------------------------------------------------------
// Clips and Lanes

/** Replace one Clip of one Track, returning the new Project. */
function withClip(project: ProjectDocument, trackId: string, clip: TimelineClip): ProjectDocument {
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id === trackId ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? clip : c)) } : t,
    ),
  };
}

const gridBarsFor = (lengthBars: number): 1 | 2 | 4 => (lengthBars >= 4 ? 4 : lengthBars >= 2 ? 2 : 1);

/**
 * Add a Clip to a Track: a drum or melodic Grid, Strudel code, or (neither) one that plays the Track's
 * Patch. Bars count from 1. A Clip may not overlap another Clip on the same Track.
 */
export function clipAdd(
  project: ProjectDocument,
  opts: { track: string; startBar: number; lengthBars: number; name?: string; grid?: GridKind; code?: string },
): Applied {
  const track = resolveTrack(project, opts.track);
  if ('failed' in track) return { project, result: track.failed };
  if (!Number.isInteger(opts.startBar) || opts.startBar < 1) return { project, result: failResult('startBar counts from 1') };
  if (!Number.isInteger(opts.lengthBars) || opts.lengthBars < 1) return { project, result: failResult('lengthBars must be 1 or more') };
  if (opts.grid && opts.code !== undefined) return { project, result: failResult('Give a grid or code, not both') };
  const start = opts.startBar - 1;
  const end = start + opts.lengthBars;
  const overlap = track.found.clips.filter((c) => c.startBar < end && start < c.startBar + c.lengthBars);
  if (overlap.length) {
    return {
      project,
      result: failResult(
        `Bars ${opts.startBar}-${end} overlap a clip on ${track.found.name}`,
        overlap.map((c) => ({ id: c.id, name: `${track.found.name}@${c.startBar + 1} ${c.name}` })),
      ),
    };
  }
  const clip: TimelineClip = {
    id: makeId('clip'),
    name: opts.name?.trim() || `Clip ${track.found.clips.length + 1}`,
    startBar: start,
    lengthBars: opts.lengthBars,
    mode: opts.grid ? 'grid' : opts.code !== undefined ? 'code' : 'track',
    patternOverride: '',
    rawCode: opts.code ?? '',
    ...(opts.grid ? { grid: { ...createDefaultGrid(opts.grid), bars: gridBarsFor(opts.lengthBars) } } : {}),
  };
  const next: ProjectDocument = {
    ...project,
    totalBars: Math.max(project.totalBars, end),
    tracks: project.tracks.map((t) =>
      t.id === track.found.id ? { ...t, clips: [...t.clips, clip].sort((a, b) => a.startBar - b.startBar) } : t,
    ),
  };
  const { code, warnings } = trackCode(next, track.found.id);
  // Compiled code follows the loop window, so a clip outside it is silent while the loop is on
  if (next.loopEnabled && (end <= next.loopStart || start >= next.loopEnd)) {
    warnings.push(`Bars ${opts.startBar}-${end} are outside the loop (bars ${next.loopStart + 1}-${next.loopEnd}); the clip is silent while the loop is on`);
  }
  const what = opts.grid ? `${opts.grid} grid` : opts.code !== undefined ? 'code' : 'patch';
  const lanes = clip.grid?.kind === 'drums' ? `; lanes ${clip.grid.drumLanes.map((l) => l.sound).join(', ')}` : '';
  return {
    project: next,
    result: okResult(`Added ${what} clip ${track.found.name}@${opts.startBar} "${clip.name}", bars ${opts.startBar}-${end}${lanes}`, {
      code,
      warnings,
    }),
  };
}

interface DrumTarget {
  track: Track;
  clip: TimelineClip;
  grid: ClipGrid;
  lane: DrumLane;
}

/** The drum Grid and Lane an Operation edits, or why there is none. */
function drumTarget(project: ProjectDocument, clipRef: string, laneRef: string): DrumTarget | { failed: OperationResult } {
  const hit = resolveClip(project, clipRef);
  if ('failed' in hit) return hit;
  const { track, clip } = hit.found;
  if (clip.mode !== 'grid' || clip.grid?.kind !== 'drums') {
    return { failed: failResult(`Clip ${track.name}@${clip.startBar + 1} is not a drum grid (mode ${clip.mode})`) };
  }
  const lane = resolveLane(clip.grid, laneRef);
  if ('failed' in lane) return lane;
  return { track, clip, grid: clip.grid, lane: lane.found };
}

/**
 * A step counted from 1, either across the whole Grid or (with `bar`) within one bar, in the Grid's own
 * steps (8 or 16 per bar). Returns the 0-based absolute step or a failure.
 */
function gridStep(grid: ClipGrid, step: number, bar?: number): number | OperationResult {
  const total = grid.bars * grid.stepsPerBar;
  if (bar !== undefined) {
    if (!Number.isInteger(bar) || bar < 1 || bar > grid.bars) return failResult(`bar must be 1-${grid.bars} in this grid`);
    if (!Number.isInteger(step) || step < 1 || step > grid.stepsPerBar) return failResult(`step must be 1-${grid.stepsPerBar} within a bar`);
    return (bar - 1) * grid.stepsPerBar + step - 1;
  }
  if (!Number.isInteger(step) || step < 1 || step > total) return failResult(`step must be 1-${total} in this grid`);
  return step - 1;
}

/** "Lane sd in Beat@1 (16 steps/bar): bar 1: 5, 9:eb2@4, 13" */
function describeLane(t: DrumTarget, lane: DrumLane): string {
  const bars = Array.from({ length: t.grid.bars }, (_, b) => {
    const hits = lane.steps
      .filter((s) => Math.floor(s / t.grid.stepsPerBar) === b)
      .map((s) => {
        const local = (s % t.grid.stepsPerBar) + 1;
        const pitch = lane.pitch?.[s];
        const len = lane.length?.[s];
        return `${local}${pitch ? `:${pitch}` : ''}${len ? `@${len}` : ''}`;
      });
    return `bar ${b + 1}: ${hits.length ? hits.join(', ') : 'empty'}`;
  });
  return `Lane ${lane.sound} in ${t.track.name}@${t.clip.startBar + 1} (${t.grid.stepsPerBar} steps/bar): ${bars.join('; ')}`;
}

function applyLane(project: ProjectDocument, t: DrumTarget, lane: DrumLane): Applied {
  const next = withClip(project, t.track.id, { ...t.clip, grid: updateLane(t.grid, t.lane.id, () => lane) });
  const { code, warnings } = trackCode(next, t.track.id);
  return { project: next, result: okResult(describeLane(t, lane), { code, warnings }) };
}

/** Add a Lane with a sound to a drum Grid. A sound already there is refused. */
export function laneAdd(project: ProjectDocument, opts: { clip: string; sound: string }): Applied {
  const hit = resolveClip(project, opts.clip);
  if ('failed' in hit) return { project, result: hit.failed };
  const { track, clip } = hit.found;
  if (clip.mode !== 'grid' || clip.grid?.kind !== 'drums') {
    return { project, result: failResult(`Clip ${track.name}@${clip.startBar + 1} is not a drum grid (mode ${clip.mode})`) };
  }
  const sound = opts.sound.trim();
  if (!sound) return { project, result: failResult('A lane needs a sound') };
  const clash = clip.grid.drumLanes.find((l) => l.sound.trim().toLowerCase() === sound.toLowerCase());
  if (clash) return { project, result: failResult(`Lane "${clash.sound}" already exists`, [{ id: clash.id, name: clash.sound }]) };
  const lane: DrumLane = { id: makeId('lane'), sound, steps: [] };
  const grid = { ...clip.grid, drumLanes: [...clip.grid.drumLanes, lane] };
  return applyLane(withClip(project, track.id, { ...clip, grid }), { track, clip: { ...clip, grid }, grid, lane }, lane);
}

/** Switch one hit of a Lane on or off. */
export function laneSetStep(
  project: ProjectDocument,
  opts: { clip: string; lane: string; step: number; bar?: number; on?: boolean },
): Applied {
  const t = drumTarget(project, opts.clip, opts.lane);
  if ('failed' in t) return { project, result: t.failed };
  const step = gridStep(t.grid, opts.step, opts.bar);
  if (typeof step !== 'number') return { project, result: step };
  return applyLane(project, t, setStep(t.lane, step, opts.on ?? true));
}

/**
 * Tune one hit: its pitch (a note like `eb2`, or a chord `c3,e3,g3` on a pitched Lane) and optionally
 * its length in steps. Switches the hit on if needed. `c2` is the sample's own pitch.
 */
export function laneSetPitch(
  project: ProjectDocument,
  opts: { clip: string; lane: string; step: number; bar?: number; pitch: string; length?: number },
): Applied {
  const t = drumTarget(project, opts.clip, opts.lane);
  if ('failed' in t) return { project, result: t.failed };
  const step = gridStep(t.grid, opts.step, opts.bar);
  if (typeof step !== 'number') return { project, result: step };
  const tones = opts.pitch.split(',').map((p) => p.trim()).filter(Boolean);
  const bad = tones.filter((p) => noteMidi(p) === null);
  if (!tones.length || bad.length) return { project, result: failResult(`Not a note: "${bad.join(', ') || opts.pitch}" (write e.g. eb2 or c3,e3,g3)`) };
  if (tones.length > 1 && !isPolyLane(t.lane)) {
    return { project, result: failResult(`Lane ${t.lane.sound} plays samples, one pitch per hit; chords need a synth, soundfont or wavetable sound`) };
  }
  const barEnd = (Math.floor(step / t.grid.stepsPerBar) + 1) * t.grid.stepsPerBar;
  if (opts.length !== undefined && (!Number.isInteger(opts.length) || opts.length < 1 || step + opts.length > barEnd)) {
    return { project, result: failResult(`length must be 1-${barEnd - step} steps (to the end of the bar)`) };
  }
  let lane = setStep(t.lane, step, true);
  const isDefault = tones.length === 1 && noteMidi(tones[0]) === noteMidi(DEFAULT_PITCH);
  const pitch = { ...(lane.pitch ?? {}) };
  if (isDefault) delete pitch[step];
  else pitch[step] = tones.join(',');
  lane = { ...lane, pitch };
  if (opts.length !== undefined) {
    const length = { ...(lane.length ?? {}) };
    if (opts.length === DEFAULT_LENGTH) delete length[step];
    else length[step] = opts.length;
    lane = { ...lane, length };
  }
  return applyLane(project, t, lane);
}
