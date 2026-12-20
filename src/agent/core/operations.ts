import { transpiler } from '@strudel/transpiler';
import { compileProject } from '../../compiler/compileProject';
import { clonePreset, emptyProject, PRESET_PROJECTS } from '../../store/presets';
import { createTrack, type NewTrackKind } from '../../store/newTrack';
import type { ProjectDocument, Track } from '../../types/project';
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
  const track = compileProject(project).tracks.find((t) => t.trackId === trackId);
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

