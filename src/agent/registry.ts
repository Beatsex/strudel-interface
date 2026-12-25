import { resolve } from 'node:path';
import type { NewTrackKind } from '../store/newTrack';
import { LFO_SHAPES, type GridKind, type LfoShape, type PatchNodeType, type ProjectDocument } from '../types/project';
import {
  MODULE_TYPES,
  moduleAdd,
  moduleConnect,
  moduleDisconnect,
  moduleLfo,
  moduleList,
  moduleRemove,
  moduleSet,
  moduleTypes,
  type ParamInput,
} from './core/modules';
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
import { noteAdd, noteList, noteRemove } from './core/notes';
import type { Applied, OperationResult } from './core/result';

export interface Param {
  name: string;
  /** `values` is a set of named values: an object, JSON text, or `a=1,b=2`. */
  type: 'string' | 'number' | 'boolean' | 'values';
  required?: boolean;
  /** Allowed values for a string. */
  oneOf?: readonly string[];
  description: string;
}

export type Args = Record<string, string | number | boolean | ParamInput | undefined>;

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
const moduleRef: Param = { name: 'module', type: 'string', required: true, description: 'Module label, type (when there is one of it) or id' };
const values: Param = { name: 'set', type: 'values', description: 'Parameter values, e.g. {"cutoff": 800} (on the command line also cutoff=800,resonance=5); see module types' };
const lane: Param = { name: 'lane', type: 'string', required: true, description: 'Lane sound (sd, hh, supersaw) or id' };
const step: Param = { name: 'step', type: 'number', required: true, description: 'Step from 1 in the grid’s own steps; within the bar when --bar is given' };
const bar: Param = { name: 'bar', type: 'number', description: 'Bar of the grid, from 1 (for multi-bar grids)' };

const from: Param = { name: 'from', type: 'string', required: true, description: 'Module the sound comes from' };
const to: Param = { name: 'to', type: 'string', required: true, description: 'Module it goes into, e.g. "Track Out"' };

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
    name: 'module types',
    description: 'Every module type with its parameters and ranges; look here before module add or module set',
    params: [{ name: 'type', type: 'string', oneOf: MODULE_TYPES, description: 'Only this type' }],
    changes: false,
    run: (_p, a) => moduleTypes(a.type as PatchNodeType | undefined),
  },
  {
    name: 'module list',
    description: 'The modules of a track’s patch with their values and cables',
    params: [track],
    changes: false,
    run: (p, a) => moduleList(p, { track: str(a, 'track') }),
  },
  {
    name: 'module add',
    description:
      'Add a module and wire it in: a source plays alongside the others, anything else goes behind --after, or in front of Track Out; an lfo or modEnv waits for module connect',
    params: [
      track,
      { name: 'type', type: 'string', required: true, oneOf: MODULE_TYPES, description: 'Module type' },
      { name: 'after', type: 'string', description: 'Module it goes behind' },
      { name: 'label', type: 'string', description: 'Unique label (default: the type’s name)' },
      values,
    ],
    changes: true,
    run: (p, a) =>
      moduleAdd(p, {
        track: str(a, 'track'),
        type: a.type as PatchNodeType,
        after: a.after as string | undefined,
        label: a.label as string | undefined,
        set: a.set as ParamInput | undefined,
      }),
  },
  {
    name: 'module set',
    description: 'Change a module’s parameters, rename it or bypass it',
    params: [
      track,
      moduleRef,
      values,
      { name: 'label', type: 'string', description: 'New unique label' },
      { name: 'bypass', type: 'boolean', description: 'Bypass, or false to switch it back in' },
    ],
    changes: true,
    run: (p, a) =>
      moduleSet(p, {
        track: str(a, 'track'),
        module: str(a, 'module'),
        set: a.set as ParamInput | undefined,
        label: a.label as string | undefined,
        bypass: a.bypass as boolean | undefined,
      }),
  },
  {
    name: 'module lfo',
    description: 'Let an LFO move a parameter between two values, or take it off',
    params: [
      track,
      moduleRef,
      { name: 'param', type: 'string', required: true, description: 'Parameter, marked ~ in module types' },
      { name: 'min', type: 'number', description: 'Lowest value' },
      { name: 'max', type: 'number', description: 'Highest value' },
      { name: 'shape', type: 'string', oneOf: LFO_SHAPES, description: 'Default sine' },
      { name: 'rate', type: 'number', description: 'Length of one period in bars (default 4)' },
      { name: 'steps', type: 'number', description: 'Steps per bar; 0 (default) reads it once per note' },
      { name: 'off', type: 'boolean', description: 'Remove the LFO' },
    ],
    changes: true,
    run: (p, a) =>
      moduleLfo(p, {
        track: str(a, 'track'),
        module: str(a, 'module'),
        param: str(a, 'param'),
        min: a.min as number | undefined,
        max: a.max as number | undefined,
        shape: a.shape as LfoShape | undefined,
        rate: a.rate as number | undefined,
        steps: a.steps as number | undefined,
        off: a.off === true,
      }),
  },
  {
    name: 'module remove',
    description: 'Remove a module and join up what was on either side',
    params: [track, moduleRef],
    changes: true,
    run: (p, a) => moduleRemove(p, { track: str(a, 'track'), module: str(a, 'module') }),
  },
  {
    name: 'module connect',
    description: 'Run a cable between two modules; a module with one input loses its old cable. From an lfo or modEnv the cable moves a parameter',
    params: [track, from, to, { name: 'param', type: 'string', description: 'What an lfo or modEnv moves on it, marked ~ in module types; pan or volume on Track Out' }],
    changes: true,
    run: (p, a) => moduleConnect(p, { track: str(a, 'track'), from: str(a, 'from'), to: str(a, 'to'), param: a.param as string | undefined }),
  },
  {
    name: 'module disconnect',
    description: 'Pull the cable between two modules',
    params: [track, from, to],
    changes: true,
    run: (p, a) => moduleDisconnect(p, { track: str(a, 'track'), from: str(a, 'from'), to: str(a, 'to') }),
  },
  {
    name: 'render',
    description:
      'Render the loop to a WAV file and measure it (level, loudness, clipping, silence, frequency balance, hits against the tempo) with a spectrogram PNG; the way to check what you made. Takes about twice the length of the music; with tracks it renders every track alone too. Rendering runs the code a project carries (code modules and clips) with full access to this computer',
    params: [
      { name: 'out', type: 'string', description: 'Folder for the files (default: <project>-render next to the project file)' },
      { name: 'tracks', type: 'boolean', description: 'Also render each track alone and compare their levels (slow)' },
      { name: 'allow-code', type: 'boolean', description: 'Run the code the project carries; only for a project whose code you wrote or have read' },
    ],
    changes: false,
    run: async (p, a, ctx) => {
      const { render } = await import('./render/renderOperation');
      return render(p, { projectPath: ctx.path, out: a.out ? resolve(ctx.cwd, String(a.out)) : undefined, tracks: a.tracks === true, allowCode: a['allow-code'] === true });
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
      { name: 'grid-bars', type: 'number', description: 'Bars in the grid before it repeats: 1, 2 or 4' },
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
        gridBars: a['grid-bars'] as number | undefined,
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
    name: 'note add',
    description:
      'Write notes and chords into a melodic grid clip. A pitch already on that step is replaced, which is how to change its length or velocity',
    params: [
      clip,
      {
        name: 'notes',
        type: 'string',
        required: true,
        description:
          'step:pitch@length^velocity separated by spaces, e.g. "1:c2@4 5:eb2 9:c3,eb3,g3@8^0.6"; steps are 16ths from 1, length (default 1) and velocity (default 1) are optional',
      },
      bar,
      { name: 'replace', type: 'boolean', description: 'Empty the bar first, or the whole grid without --bar' },
    ],
    changes: true,
    run: (p, a) => noteAdd(p, { clip: str(a, 'clip'), notes: str(a, 'notes'), bar: a.bar as number | undefined, replace: a.replace === true }),
  },
  {
    name: 'note remove',
    description: 'Remove notes from a melodic grid clip: those matching the bar, step and pitch given, or all',
    params: [
      clip,
      bar,
      { name: 'step', type: 'number', description: 'Step the note starts on; within the bar when --bar is given' },
      { name: 'pitch', type: 'string', description: 'Only this pitch' },
      { name: 'all', type: 'boolean', description: 'Every note' },
    ],
    changes: true,
    run: (p, a) =>
      noteRemove(p, {
        clip: str(a, 'clip'),
        bar: a.bar as number | undefined,
        step: a.step as number | undefined,
        pitch: a.pitch as string | undefined,
        all: a.all === true,
      }),
  },
  {
    name: 'note list',
    description: 'The notes of a melodic grid clip, in the notation note add takes',
    params: [clip],
    changes: false,
    run: (p, a) => noteList(p, { clip: str(a, 'clip') }),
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

/** Named values from an object, JSON text, or `a=1,b=2` (a comma only separates in front of another `name=`). */
function parseValues(value: unknown): ParamInput | null {
  if (typeof value === 'string' && !value.trim().startsWith('{')) {
    const pairs = value.split(/,\s*(?=[A-Za-z]+=(?!>))/).map((pair) => /^\s*([A-Za-z]+)=(.*)$/s.exec(pair));
    return pairs.every((m) => m !== null) ? Object.fromEntries(pairs.map((m) => [m![1], m![2]])) : null;
  }
  let parsed = value;
  if (typeof value === 'string') {
    try {
      parsed = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as ParamInput) : null;
}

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
    } else if (param.type === 'values') {
      const parsed = parseValues(value);
      if (!parsed) return { error: `--${param.name} must be name=value pairs or a JSON object` };
      args[param.name] = parsed;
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
