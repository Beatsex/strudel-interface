import { transpiler } from '@strudel/transpiler';
import { FADE_HELPER } from '../../compiler/fades';
import { compileProject } from '../../compiler/compileProject';
import { clonePreset, emptyProject, PRESET_PROJECTS } from '../../store/presets';
import { createTrack, type NewTrackKind } from '../../store/newTrack';
import { formatDb } from '../../engine/units';
import { noteMidi } from '../../compiler/clipPreview';
import { DEFAULT_LENGTH, DEFAULT_PITCH, isPolyLane, setStep, updateLane } from '../../compiler/lane';
import { describeResolution } from '../../compiler/resolution';
import { signatureLabel } from '../../compiler/timeSignature';
import {
  createDefaultGrid,
  isTrackAudible,
  type ClipGrid,
  type DrumLane,
  type GridKind,
  type ProjectDocument,
  type TimelineClip,
  type Track,
  sectionsOf,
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
  // The fade helper is defined at the top of the Project's program, which a single Track's code has to bring along
  const code = track.expression.includes('fadeClip(') ? `${FADE_HELPER}\n${track.expression}` : track.expression;
  return { code, warnings: [...track.warnings, ...checkCode(code)] };
}

/** What a Track is, read from the source Module of its Patch. */
export function trackKind(track: Track): string {
  const types = new Set(track.nodes.map((n) => n.type));
  if (types.has('drumPattern')) return 'drums';
  if (types.has('rawCode')) return 'code';
  if (types.has('notePattern')) return 'synth';
  return 'custom';
}

/** Pan as the app's mixer counts it: -100 (left) to 100 (right). */
const panPercent = (pan: number) => Math.round((pan - 0.5) * 200);

/** "volume -2.5 dB, pan L30, muted"; a centred pan is left out. */
function describeMixer({ mixer }: Track): string {
  const pan = panPercent(mixer.pan);
  return [
    `volume ${formatDb(mixer.gain).replace('−', '-')}`,
    pan ? `pan ${pan < 0 ? 'L' : 'R'}${Math.abs(pan)}` : '',
    mixer.muted ? 'muted' : '',
    mixer.solo ? 'solo' : '',
  ]
    .filter(Boolean)
    .join(', ');
}

const describeTrack = (t: Track) =>
  `${t.name} (${trackKind(t)}, orbit ${t.orbit}, ${describeMixer(t)}): ` +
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

/** `1-8`, `on` or `off` as loop fields, or null when it is none of these. */
function parseLoop(text: string): Partial<Pick<ProjectDocument, 'loopStart' | 'loopEnd' | 'loopEnabled'>> | null {
  const key = text.trim().toLowerCase();
  if (key === 'on' || key === 'off') return { loopEnabled: key === 'on' };
  const range = /^(\d+)\s*-\s*(\d+)$/.exec(key);
  if (!range) return null;
  const [first, last] = [Number(range[1]), Number(range[2])];
  return first >= 1 && last >= first ? { loopStart: first - 1, loopEnd: last, loopEnabled: true } : null;
}

/**
 * Change the Project itself: name, tempo, length in bars, and the loop (`1-8` sets and switches it on,
 * `on`/`off` keep its bars). It never cuts Clips or the loop: a length that would is refused.
 */
export function projectSet(project: ProjectDocument, opts: { name?: string; bpm?: number; bars?: number; loop?: string }): Applied {
  const fail = (...args: Parameters<typeof failResult>): Applied => ({ project, result: failResult(...args) });
  if ([opts.name, opts.bpm, opts.bars, opts.loop].every((v) => v === undefined)) return fail('Nothing to change: give name, bpm, bars or loop');
  if (opts.name !== undefined && !opts.name.trim()) return fail('name must not be empty');
  if (opts.bpm !== undefined && (!Number.isInteger(opts.bpm) || opts.bpm < 30 || opts.bpm > 240)) return fail('bpm must be a whole number from 30 to 240');
  if (opts.bars !== undefined && (!Number.isInteger(opts.bars) || opts.bars < 1)) return fail('bars must be 1 or more');
  const loop = opts.loop === undefined ? {} : parseLoop(opts.loop);
  if (!loop) return fail(`loop must be bars like 1-8, on or off, not "${opts.loop}"`);

  const next: ProjectDocument = {
    ...project,
    ...loop,
    name: opts.name?.trim() ?? project.name,
    bpm: opts.bpm ?? project.bpm,
    totalBars: opts.bars ?? project.totalBars,
  };
  const cut = next.tracks.flatMap((t) =>
    t.clips
      .filter((c) => c.startBar + c.lengthBars > next.totalBars)
      .map((c) => ({ id: c.id, name: `${t.name}@${c.startBar + 1} ${c.name}` })),
  );
  if (opts.bars !== undefined && cut.length) return fail(`${opts.bars} bars would cut clips; move, shorten or remove them first`, cut);
  const lost = sectionsOf(project).filter((s) => s.startBar >= next.totalBars);
  if (opts.bars !== undefined && lost.length) {
    return fail(`${opts.bars} bars would drop the sections ${lost.map((s) => `"${s.name}" at bar ${s.startBar + 1}`).join(', ')}; keep them in the length`);
  }
  if ((opts.bars !== undefined || opts.loop !== undefined) && next.loopEnd > next.totalBars) {
    return fail(`The loop ends at bar ${next.loopEnd} but the project has ${next.totalBars} bars; give a loop and bars that fit`);
  }
  const { code, warnings } = compiled(next);
  return { project: next, result: okResult(describeProject(next), { code, warnings }) };
}

function describeProject(project: ProjectDocument): string {
  const loop = project.loopEnabled ? `loop bars ${project.loopStart + 1}-${project.loopEnd}` : 'loop off';
  return `Project "${project.name}": ${project.bpm} BPM, ${signatureLabel(project)} time, ${project.totalBars} bars, ${loop}`;
}

/** An overview: tempo, loop and every Track with its Clips. Adapters add the full JSON. */
export function projectShow(project: ProjectDocument): OperationResult {
  const lines = [
    describeProject(project),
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

/** Fader range an Operation accepts: the app's fader tops out at +6 dB; below -60 dB mute is meant. */
const VOLUME_DB = { min: -60, max: 6 };

/** Change a Track: its name and its mixer strip (volume in dB, pan -100 to 100, mute, solo). */
export function trackSet(
  project: ProjectDocument,
  opts: { track: string; name?: string; volume?: number; pan?: number; mute?: boolean; solo?: boolean },
): Applied {
  const hit = resolveTrack(project, opts.track);
  if ('failed' in hit) return { project, result: hit.failed };
  const track = hit.found;
  const fail = (...args: Parameters<typeof failResult>): Applied => ({ project, result: failResult(...args) });
  const { volume, pan } = opts;
  if ([opts.name, volume, pan, opts.mute, opts.solo].every((v) => v === undefined)) return fail('Nothing to change: give name, volume, pan, mute or solo');
  if (volume !== undefined && !(volume >= VOLUME_DB.min && volume <= VOLUME_DB.max)) {
    return fail(`volume must be ${VOLUME_DB.min} to ${VOLUME_DB.max} dB (0 is unity); use mute for silence`);
  }
  if (pan !== undefined && !(pan >= -100 && pan <= 100)) return fail('pan must be -100 (left) to 100 (right), 0 is the centre');
  const name = opts.name?.trim() ?? track.name;
  if (!name) return fail('name must not be empty');
  const clash = opts.name === undefined ? undefined : project.tracks.find((t) => t.id !== track.id && t.name.trim().toLowerCase() === name.toLowerCase());
  if (clash) return fail(`A track named "${clash.name}" already exists`, [{ id: clash.id, name: clash.name }]);

  const changed: Track = {
    ...track,
    name,
    mixer: {
      ...track.mixer,
      gain: volume === undefined ? track.mixer.gain : 10 ** (volume / 20),
      pan: pan === undefined ? track.mixer.pan : 0.5 + pan / 200,
      muted: opts.mute ?? track.mixer.muted,
      solo: opts.solo ?? track.mixer.solo,
    },
  };
  const next = { ...project, tracks: project.tracks.map((t) => (t.id === track.id ? changed : t)) };
  const { code, warnings } = trackCode(next, track.id);
  if (!changed.mixer.muted && !isTrackAudible(next.tracks, changed)) {
    const soloed = next.tracks.filter((t) => t.mixer.solo).map((t) => t.name);
    warnings.push(`${name} is silent while ${soloed.join(', ')} ${soloed.length === 1 ? 'is' : 'are'} soloed`);
  }
  const renamed = name === track.name ? '' : ` (was "${track.name}")`;
  return { project: next, result: okResult(`Track ${name}${renamed}: ${describeMixer(changed)}`, { code, warnings }) };
}

/** Remove a Track with its Patch and Clips. Returns the whole Project's code, since other Tracks may have ducked it. */
export function trackRemove(project: ProjectDocument, opts: { track: string }): Applied {
  const hit = resolveTrack(project, opts.track);
  if ('failed' in hit) return { project, result: hit.failed };
  const { found } = hit;
  const next = { ...project, tracks: project.tracks.filter((t) => t.id !== found.id) };
  const { code, warnings } = compiled(next);
  const left = next.tracks.map((t) => t.name).join(', ') || 'none';
  return {
    project: next,
    result: okResult(`Removed track ${found.name} with ${found.clips.length} clip${found.clips.length === 1 ? '' : 's'}; tracks left: ${left}`, { code, warnings }),
  };
}

/** Every Track with its kind, orbit, mixer strip and Clips. */
export function trackList(project: ProjectDocument): OperationResult {
  if (!project.tracks.length) return okResult('No tracks');
  return okResult(project.tracks.map(describeTrack).join('\n'));
}


// ---------------------------------------------------------------------------------------------------
// Clips and Lanes

/** Replace one Clip of one Track, returning the new Project. */
export function withClip(project: ProjectDocument, trackId: string, clip: TimelineClip): ProjectDocument {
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
  const overlap = overlapping(track.found, start, end);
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

/** Clips of a Track that bars `start`..`end` (0-based, end exclusive) would overlap, leaving out one Clip. */
function overlapping(track: Track, start: number, end: number, except?: string) {
  return track.clips.filter((c) => c.id !== except && c.startBar < end && start < c.startBar + c.lengthBars);
}

/**
 * Change a Clip: rename it, move it (`startBar`), resize it (`lengthBars`), or give it other content
 * (a `grid` of a kind, `code`, or `patch` to play the Track's Patch), or set how many bars its Grid has before it repeats. New content replaces the old,
 * except that asking for the kind of grid the Clip already has keeps it.
 */
export function clipSet(
  project: ProjectDocument,
  opts: { clip: string; name?: string; startBar?: number; lengthBars?: number; grid?: GridKind; gridBars?: number; code?: string; patch?: boolean },
): Applied {
  const hit = resolveClip(project, opts.clip);
  if ('failed' in hit) return { project, result: hit.failed };
  const { track, clip } = hit.found;
  const contents = [opts.grid !== undefined, opts.code !== undefined, opts.patch === true].filter(Boolean).length;
  if (contents > 1) return { project, result: failResult('Give one of grid, code or patch, not several') };
  const changes = [opts.name, opts.startBar, opts.lengthBars, opts.gridBars].filter((v) => v !== undefined).length + contents;
  if (!changes) return { project, result: failResult('Nothing to change: give name, start, length, grid, grid-bars, code or patch') };
  if (opts.startBar !== undefined && (!Number.isInteger(opts.startBar) || opts.startBar < 1)) return { project, result: failResult('start counts from 1') };
  if (opts.lengthBars !== undefined && (!Number.isInteger(opts.lengthBars) || opts.lengthBars < 1)) return { project, result: failResult('length must be 1 or more') };
  if (opts.name !== undefined && !opts.name.trim()) return { project, result: failResult('name must not be empty') };

  const start = opts.startBar !== undefined ? opts.startBar - 1 : clip.startBar;
  const length = opts.lengthBars ?? clip.lengthBars;
  const end = start + length;
  const clash = overlapping(track, start, end, clip.id);
  if (clash.length) {
    return {
      project,
      result: failResult(
        `Bars ${start + 1}-${end} overlap a clip on ${track.name}`,
        clash.map((c) => ({ id: c.id, name: `${track.name}@${c.startBar + 1} ${c.name}` })),
      ),
    };
  }

  const said: string[] = [];
  const next: TimelineClip = { ...clip, startBar: start, lengthBars: length };
  if (opts.name !== undefined) {
    next.name = opts.name.trim();
    said.push(`renamed to "${next.name}"`);
  }
  if (start !== clip.startBar) said.push(`moved to bar ${start + 1}`);
  if (length !== clip.lengthBars) said.push(`${length} bar${length === 1 ? '' : 's'} long`);
  if (opts.grid !== undefined) {
    if (!(clip.mode === 'grid' && clip.grid?.kind === opts.grid)) {
      next.grid = { ...createDefaultGrid(opts.grid), bars: gridBarsFor(length) };
      said.push(`now an empty ${opts.grid} grid`);
    } else said.push(`still a ${opts.grid} grid`);
    next.mode = 'grid';
  } else if (opts.code !== undefined) {
    next.mode = 'code';
    next.rawCode = opts.code;
    said.push('now code');
  } else if (opts.patch) {
    next.mode = 'track';
    said.push("now plays the track's patch");
  }
  // New content starts on its own first bar, also in a recorded Clip
  if (next.mode !== clip.mode || next.grid !== clip.grid || next.rawCode !== clip.rawCode) {
    next.offsetBars = undefined;
    next.cut = undefined;
  }
  if (opts.gridBars !== undefined) {
    const bars = ([1, 2, 4] as const).find((b) => b === opts.gridBars);
    if (!bars) return { project, result: failResult('grid-bars must be 1, 2 or 4') };
    if (next.mode !== 'grid' || !next.grid) return { project, result: failResult('grid-bars needs a grid clip; give grid too') };
    next.grid = { ...next.grid, bars };
    said.push(`grid of ${bars} bar${bars === 1 ? '' : 's'}`);
  }

  const moved: ProjectDocument = {
    ...project,
    totalBars: Math.max(project.totalBars, end),
    tracks: project.tracks.map((t) =>
      t.id === track.id
        ? { ...t, clips: t.clips.map((c) => (c.id === clip.id ? next : c)).sort((a, b) => a.startBar - b.startBar) }
        : t,
    ),
  };
  const { code, warnings } = trackCode(moved, track.id);
  if (moved.loopEnabled && (end <= moved.loopStart || start >= moved.loopEnd)) {
    warnings.push(`Bars ${start + 1}-${end} are outside the loop (bars ${moved.loopStart + 1}-${moved.loopEnd}); the clip is silent while the loop is on`);
  }
  return {
    project: moved,
    result: okResult(`Clip ${track.name}@${start + 1} "${next.name}": ${said.join(', ')}`, { code, warnings }),
  };
}

/** Remove a Clip from its Track. The project keeps its length. */
export function clipRemove(project: ProjectDocument, opts: { clip: string }): Applied {
  const hit = resolveClip(project, opts.clip);
  if ('failed' in hit) return { project, result: hit.failed };
  const { track, clip } = hit.found;
  const next: ProjectDocument = {
    ...project,
    tracks: project.tracks.map((t) => (t.id === track.id ? { ...t, clips: t.clips.filter((c) => c.id !== clip.id) } : t)),
  };
  const { code, warnings } = trackCode(next, track.id);
  const left = track.clips.length - 1;
  return {
    project: next,
    result: okResult(
      `Removed clip ${track.name}@${clip.startBar + 1} "${clip.name}" (bars ${clip.startBar + 1}-${clip.startBar + clip.lengthBars}); ${track.name} has ${left} clip${left === 1 ? '' : 's'} left`,
      { code, warnings },
    ),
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
 * steps. Returns the 0-based absolute step or a failure.
 */
export function gridStep(grid: ClipGrid, step: number, bar?: number): number | OperationResult {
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
  return `Lane ${lane.sound} in ${t.track.name}@${t.clip.startBar + 1} (${t.grid.stepsPerBar} steps/bar${t.grid.dotted ? `, ${describeResolution(t.grid).label} notes` : ''}): ${bars.join('; ')}`;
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
