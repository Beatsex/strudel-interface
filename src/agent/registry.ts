import { resolve } from 'node:path';
import type { NewTrackKind } from '../store/newTrack';
import type { GridKind, ProjectDocument } from '../types/project';
import {
  clipAdd,
  clipRemove,
  clipSet,
  laneAdd,
  laneSetPitch,
  laneSetStep,
  projectCompile,
  projectNew,
  projectSet,
  projectShow,
  trackAdd,
  trackList,
  trackRemove,
  trackSet,
} from './core/operations';
import type { Applied, OperationResult } from './core/result';

export interface Param {
  name: string;
  type: 'string' | 'number' | 'boolean';
  required?: boolean;
  /** Allowed values for a string. */
  oneOf?: readonly string[];
  description: string;
}

export type Args = Record<string, string | number | boolean | undefined>;

/**
 * One Operation as both adapters offer it. `run` gets the Project read from the file (none for
 * `creates`) and the checked arguments; a change returns `Applied`, a query an `OperationResult`.
 */
export interface OperationSpec {
  /** Two words, as typed on the command line: `lane set-step`. */
  name: string;
  description: string;
  params: Param[];
  /** Makes a new Project file instead of reading one. */
  creates?: boolean;
  /** Writes the Project back. */
  changes: boolean;
  run(project: ProjectDocument, args: Args, ctx: RunContext): Applied | OperationResult | Promise<Applied | OperationResult>;
}

/** Where an Operation runs: the project file and the folder relative paths in its options count from. */
export interface RunContext {
  path: string;
  cwd: string;
}

const clip: Param = { name: 'clip', type: 'string', required: true, description: 'Clip as Track@bar (bars from 1), clip name or id' };
const track: Param = { name: 'track', type: 'string', required: true, description: 'Track name or id' };
const lane: Param = { name: 'lane', type: 'string', required: true, description: 'Lane sound (sd, hh, supersaw) or id' };
const step: Param = { name: 'step', type: 'number', required: true, description: 'Step from 1 in the grid’s own steps; within the bar when --bar is given' };
const bar: Param = { name: 'bar', type: 'number', description: 'Bar of the grid, from 1 (for multi-bar grids)' };

const str = (a: Args, k: string) => a[k] as string;
const num = (a: Args, k: string) => a[k] as number;

export const OPERATIONS: OperationSpec[] = [
  {
    name: 'project new',
    description: 'Create a project file, blank or from a preset',
    params: [
      { name: 'preset', type: 'string', description: 'Preset id or name to start from' },
      { name: 'name', type: 'string', description: 'Project name' },
    ],
    creates: true,
    changes: true,
    run: (_p, a) => projectNew({ preset: a.preset as string | undefined, name: a.name as string | undefined }),
  },
  {
    name: 'project show',
    description: 'Tempo, loop, tracks and clips (the CLI adds the full JSON with --json)',
    params: [],
    changes: false,
    run: (p) => projectShow(p),
  },
  {
    name: 'project set',
    description: 'Change the project’s name, tempo, length or loop',
    params: [
      { name: 'name', type: 'string', description: 'New name' },
      { name: 'bpm', type: 'number', description: 'Tempo, 30-240' },
      { name: 'bars', type: 'number', description: 'Length in bars; must hold every clip and the loop' },
      { name: 'loop', type: 'string', description: 'Loop bars like 1-8 (switches the loop on), or on / off' },
    ],
    changes: true,
    run: (p, a) =>
      projectSet(p, {
        name: a.name as string | undefined,
        bpm: a.bpm as number | undefined,
        bars: a.bars as number | undefined,
        loop: a.loop as string | undefined,
      }),
  },
  {
    name: 'project compile',
    description: 'The whole project as Strudel code, checked by the parser',
    params: [],
    changes: false,
    run: (p) => projectCompile(p),
  },
  {
    name: 'track add',
    description: 'Add a track with the app’s starter patch',
    params: [
      { name: 'name', type: 'string', required: true, description: 'Unique track name' },
      { name: 'kind', type: 'string', oneOf: ['synth', 'drums', 'code'], description: 'Starter patch (default synth)' },
    ],
    changes: true,
    run: (p, a) => trackAdd(p, { name: str(a, 'name'), kind: a.kind as NewTrackKind | undefined }),
  },
  {
    name: 'track set',
    description: 'Rename a track or set its mixer strip: volume, pan, mute, solo',
    params: [
      track,
      { name: 'name', type: 'string', description: 'New unique name' },
      { name: 'volume', type: 'number', description: 'Fader in dB, -60 to 6; 0 is unity, new tracks start at -2.5' },
      { name: 'pan', type: 'number', description: '-100 (left) to 100 (right), 0 is the centre' },
      { name: 'mute', type: 'boolean', description: 'Mute, or false to unmute' },
      { name: 'solo', type: 'boolean', description: 'Solo, or false to unsolo' },
    ],
    changes: true,
    run: (p, a) =>
      trackSet(p, {
        track: str(a, 'track'),
        name: a.name as string | undefined,
        volume: a.volume as number | undefined,
        pan: a.pan as number | undefined,
        mute: a.mute as boolean | undefined,
        solo: a.solo as boolean | undefined,
      }),
  },
  {
    name: 'track remove',
    description: 'Remove a track with its patch and clips',
    params: [track],
    changes: true,
    run: (p, a) => trackRemove(p, { track: str(a, 'track') }),
  },
  {
    name: 'track list',
    description: 'Every track with its kind, orbit, mixer strip and clips',
    params: [],
    changes: false,
    run: (p) => trackList(p),
  },
  {
    name: 'render',
    description:
      'Render the loop to a WAV file and measure it (level, loudness, clipping, silence, frequency balance, hits against the tempo) with a spectrogram PNG; the way to check what you made. Takes about twice the length of the music; with tracks it renders every track alone too',
    params: [
      { name: 'out', type: 'string', description: 'Folder for the files (default: <project>-render next to the project file)' },
      { name: 'tracks', type: 'boolean', description: 'Also render each track alone and compare their levels (slow)' },
    ],
    changes: false,
    run: async (p, a, ctx) => {
      const { render } = await import('./render/renderOperation');
      return render(p, { projectPath: ctx.path, out: a.out ? resolve(ctx.cwd, String(a.out)) : undefined, tracks: a.tracks === true });
    },
  },
  {
    name: 'clip add',
    description: 'Add a grid, code or patch clip to a track',
    params: [
      track,
      { name: 'start', type: 'number', required: true, description: 'First bar, from 1' },
      { name: 'length', type: 'number', required: true, description: 'Length in bars' },
      { name: 'grid', type: 'string', oneOf: ['drums', 'melodic'], description: 'Make a step grid of this kind' },
      { name: 'code', type: 'string', description: 'Strudel code for a code clip' },
      { name: 'name', type: 'string', description: 'Clip name' },
    ],
    changes: true,
    run: (p, a) =>
      clipAdd(p, {
        track: str(a, 'track'),
        startBar: num(a, 'start'),
        lengthBars: num(a, 'length'),
        grid: a.grid as GridKind | undefined,
        code: a.code as string | undefined,
        name: a.name as string | undefined,
      }),
  },
  {
    name: 'clip set',
    description: 'Rename, move, resize or re-content a clip (new content replaces the old, except the same kind of grid)',
    params: [
      clip,
      { name: 'name', type: 'string', description: 'New name' },
      { name: 'start', type: 'number', description: 'New first bar, from 1' },
      { name: 'length', type: 'number', description: 'New length in bars' },
      { name: 'grid', type: 'string', oneOf: ['drums', 'melodic'], description: 'Make it an empty step grid of this kind' },
      { name: 'code', type: 'string', description: 'Make it a code clip with this Strudel code' },
      { name: 'patch', type: 'boolean', description: 'Make it play the track’s patch' },
    ],
    changes: true,
    run: (p, a) =>
      clipSet(p, {
        clip: str(a, 'clip'),
        name: a.name as string | undefined,
        startBar: a.start as number | undefined,
        lengthBars: a.length as number | undefined,
        grid: a.grid as GridKind | undefined,
        code: a.code as string | undefined,
        patch: a.patch === true ? true : undefined,
      }),
  },
  {
    name: 'clip remove',
    description: 'Remove a clip from its track',
    params: [clip],
    changes: true,
    run: (p, a) => clipRemove(p, { clip: str(a, 'clip') }),
  },
  {
    name: 'lane add',
    description: 'Add a lane with a sound to a drum grid',
    params: [clip, { name: 'sound', type: 'string', required: true, description: 'Sound, e.g. rim, hh|oh, supersaw' }],
    changes: true,
    run: (p, a) => laneAdd(p, { clip: str(a, 'clip'), sound: str(a, 'sound') }),
  },
  {
    name: 'lane set-step',
    description: 'Switch a hit of a lane on (default) or off',
    params: [clip, lane, step, bar, { name: 'off', type: 'boolean', description: 'Switch the hit off' }],
    changes: true,
    run: (p, a) =>
      laneSetStep(p, { clip: str(a, 'clip'), lane: str(a, 'lane'), step: num(a, 'step'), bar: a.bar as number | undefined, on: !a.off }),
  },
  {
    name: 'lane set-pitch',
    description: 'Tune a hit (note or chord) and optionally set its length; switches it on',
    params: [
      clip,
      lane,
      step,
      bar,
      { name: 'pitch', type: 'string', required: true, description: 'Note like eb2, or a chord c3,e3,g3 on a pitched lane; c2 is the sample itself' },
      { name: 'length', type: 'number', description: 'Length in steps' },
    ],
    changes: true,
    run: (p, a) =>
      laneSetPitch(p, {
        clip: str(a, 'clip'),
        lane: str(a, 'lane'),
        step: num(a, 'step'),
        bar: a.bar as number | undefined,
        pitch: str(a, 'pitch'),
        length: a.length as number | undefined,
      }),
  },
];

/** Check raw values against an Operation's params: required ones present, numbers numeric, strings allowed. */
export function checkArgs(spec: OperationSpec, raw: Record<string, unknown>): { args: Args } | { error: string } {
  const args: Args = {};
  for (const param of spec.params) {
    const value = raw[param.name];
    if (value === undefined || value === null || value === '') {
      if (param.required) return { error: `--${param.name} is required: ${param.description}` };
      continue;
    }
    if (param.type === 'number') {
      const n = typeof value === 'number' ? value : Number(value);
      if (!Number.isFinite(n)) return { error: `--${param.name} must be a number` };
      args[param.name] = n;
    } else if (param.type === 'boolean') {
      // Anything else (`--mute off`) must not quietly mean false
      if (![true, false, 'true', 'false'].includes(value as boolean | string)) return { error: `--${param.name} must be true or false` };
      args[param.name] = value === true || value === 'true';
    } else {
      const s = String(value);
      if (param.oneOf && !param.oneOf.includes(s)) return { error: `--${param.name} must be one of ${param.oneOf.join(', ')}` };
      args[param.name] = s;
    }
  }
  const known = new Set(spec.params.map((p) => p.name));
  const unknown = Object.keys(raw).filter((k) => !known.has(k));
  if (unknown.length) return { error: `Unknown option ${unknown.map((k) => `--${k}`).join(', ')} for "${spec.name}"` };
  return { args };
}
