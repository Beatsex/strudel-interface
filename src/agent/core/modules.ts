import { modTargets, targetOf } from '../../compiler/modulators';
import { carriesSound, isModulator, takesSeveralInputs, withConnection } from '../../store/patchGraph';
import { MODULE_PARAMS, type ModuleParam, type ParamName } from '../../types/moduleParams';
import {
  LFO_SHAPES,
  NODE_TEMPLATES,
  type LfoShape,
  type NodeParamValues,
  type PatchEdge,
  type PatchNode,
  type PatchNodeType,
  type ProjectDocument,
  type Track,
} from '../../types/project';
import { makeId, trackCode } from './operations';
import { resolveTrack, type Resolved } from './resolve';
import { failResult, okResult, type Applied, type Candidate, type OperationResult } from './result';

/** Parameter values as an agent gives them: `{ cutoff: 800 }`, or strings from the command line. */
export type ParamInput = Record<string, unknown>;

/** Module types an agent can add; every Track already has its one Track Out. */
export const MODULE_TYPES: PatchNodeType[] = (Object.keys(NODE_TEMPLATES) as PatchNodeType[]).filter((t) => t !== 'trackOut');

const COLUMN = 260;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const candidates = (nodes: PatchNode[]): Candidate[] => nodes.map((n) => ({ id: n.id, name: `${n.label} (${n.type})` }));
const isDefined = <T>(v: T | undefined): v is T => v !== undefined;

/** A Module by id, by its label, or by its type when the Patch has only one of that type. */
export function resolveModule(track: Track, ref: string): Resolved<PatchNode> {
  const byId = track.nodes.find((n) => n.id === ref);
  if (byId) return { found: byId };
  const byLabel = track.nodes.filter((n) => same(n.label, ref));
  const matches = byLabel.length ? byLabel : track.nodes.filter((n) => same(n.type, ref));
  if (matches.length === 1) return { found: matches[0] };
  if (matches.length > 1) return { failed: failResult(`Module "${ref}" is ambiguous on ${track.name}; use an id`, candidates(matches)) };
  return { failed: failResult(`No module "${ref}" on ${track.name}`, candidates(track.nodes)) };
}

function describeParam(name: string, spec: ModuleParam): string {
  const hint = spec.hint ? ` (${spec.hint})` : '';
  switch (spec.kind) {
    case 'number':
      return `${name} ${spec.min} to ${spec.max}${spec.int ? ' whole' : ''}${spec.lfo ? ' ~' : ''}${hint}`;
    case 'choice':
      return `${name} ${spec.options.join('|')}${hint}`;
    case 'switch':
      return `${name} true|false${hint}`;
    default:
      return `${name}${hint}`;
  }
}

const paramsOf = (type: PatchNodeType) => Object.entries(MODULE_PARAMS[type]) as [ParamName, ModuleParam][];

/** Every Module type with its parameters and their ranges, or one type. `~` marks what an LFO can move. */
export function moduleTypes(type?: PatchNodeType): OperationResult {
  const types = type ? [type] : MODULE_TYPES;
  const lines = types.map((t) => {
    const tpl = NODE_TEMPLATES[t];
    const params = paramsOf(t).map(([name, spec]) => describeParam(name, spec));
    return `${t} [${tpl.category}] ${tpl.shortDesc}${params.length ? `: ${params.join('; ')}` : ''}`;
  });
  return okResult(`${lines.join('\n')}\n~ can follow an LFO`);
}

/** Check one value against its parameter; numbers and switches may come as strings from the command line. */
function checkValue(project: ProjectDocument, name: string, spec: ModuleParam, raw: unknown): { value: string | number | boolean } | { failed: OperationResult } {
  const no = (what: string) => ({ failed: failResult(`${name} must be ${what}, not ${JSON.stringify(raw)}`) });
  const asNumber = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
  switch (spec.kind) {
    case 'number':
      if (!(asNumber >= spec.min && asNumber <= spec.max) || (spec.int && !Number.isInteger(asNumber))) {
        return no(`${spec.int ? 'a whole number' : 'a number'} from ${spec.min} to ${spec.max}`);
      }
      return { value: asNumber };
    case 'orbit': {
      if (Number.isInteger(asNumber) && asNumber >= 1) return { value: asNumber };
      if (typeof raw !== 'string') return no('a track name or an orbit number');
      const track = resolveTrack(project, raw);
      return 'failed' in track ? track : { value: track.found.orbit };
    }
    case 'choice': {
      const option = spec.options.find((o) => o === String(raw));
      return option === undefined ? no(`one of ${spec.options.join(', ')}`) : { value: option };
    }
    case 'switch':
      if (raw === true || raw === 'true') return { value: true };
      if (raw === false || raw === 'false') return { value: false };
      return no('true or false');
    case 'text':
      return typeof raw === 'string' || typeof raw === 'number' ? { value: String(raw) } : no('text');
  }
}

/** The Module's parameters with `input` applied, or why a name or value does not fit. */
function withParams(project: ProjectDocument, node: PatchNode, input: ParamInput): { params: NodeParamValues } | { failed: OperationResult } {
  const specs = MODULE_PARAMS[node.type];
  const params: Record<string, unknown> = { ...node.params };
  for (const [name, raw] of Object.entries(input)) {
    const spec = Object.hasOwn(specs, name) ? specs[name as ParamName] : undefined;
    if (!spec) {
      const known = paramsOf(node.type).map(([n, s]) => describeParam(n, s));
      return { failed: failResult(`${node.type} has no parameter "${name}"; it has ${known.join('; ') || 'none'}`) };
    }
    const checked = checkValue(project, name, spec, raw);
    if ('failed' in checked) return checked;
    params[name] = checked.value;
    // `ladder` is the older spelling of `ftype: 'ladder'`
    if (name === 'ftype') delete params.ladder;
  }
  const next = params as NodeParamValues;
  if (node.type === 'euclid' && (next.steps ?? 8) < (next.pulses ?? 5)) return { failed: failResult('steps must be at least pulses') };
  if (node.type === 'timeWindow' && (next.zoomEnd ?? 1) <= (next.zoomStart ?? 0)) return { failed: failResult('zoomEnd must be after zoomStart') };
  return { params: next };
}

/** "Filter (filter) cutoff=800, resonance=~sine 2-9/4 -> Track Out" */
function describeModule(track: Track, node: PatchNode): string {
  const values: Record<string, unknown> = { ...node.params };
  if (node.type === 'filter' && node.params.ladder && !node.params.ftype) values.ftype = 'ladder';
  const params = paramsOf(node.type)
    .map(([name, spec]) => {
      const mod = node.params.mods?.[name];
      if (mod) return `${name}=~${mod.shape} ${mod.min} to ${mod.max} over ${mod.rate} bars${mod.seg ? ` in ${mod.seg} steps/bar` : ''}`;
      const v = values[name];
      if (v === undefined || v === '') return '';
      return `${name}=${spec.kind === 'text' ? JSON.stringify(v) : v}`;
    })
    .filter(Boolean);
  const targets = track.edges.filter((e) => e.source === node.id).map((e) => {
    const target = track.nodes.find((n) => n.id === e.target);
    return target && (isModulator(node) ? `${target.label} ${targetOf(target, node.type, e.param) ?? ''}`.trim() : target.label);
  }).filter(isDefined);
  const out = node.type === 'trackOut' ? '' : ` -> ${targets.join(', ') || 'not connected'}`;
  return `${node.label} (${node.type}${node.bypassed ? ', bypassed' : ''})${params.length ? ` ${params.join(', ')}` : ''}${out}`;
}

/** The Track's Modules with their values and cables, left to right. */
export function moduleList(project: ProjectDocument, opts: { track: string }): OperationResult {
  const hit = resolveTrack(project, opts.track);
  if ('failed' in hit) return hit.failed;
  const track = hit.found;
  const nodes = [...track.nodes].sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
  const { code, warnings } = trackCode(project, track.id);
  return okResult([`Patch of ${track.name} (orbit ${track.orbit})`, ...nodes.map((n) => `- ${describeModule(track, n)}`)].join('\n'), {
    code,
    warnings,
    data: { modules: nodes.map(({ id, label, type }) => ({ id, label, type })) },
  });
}

/** Put a changed Patch back and report it with the Track's new code. */
function applyPatch(project: ProjectDocument, track: Track, patch: Partial<Pick<Track, 'nodes' | 'edges'>>, summary: (t: Track) => string, extra: string[] = []): Applied {
  const changed = { ...track, ...patch };
  const next = { ...project, tracks: project.tracks.map((t) => (t.id === track.id ? changed : t)) };
  const { code, warnings } = trackCode(next, track.id);
  return { project: next, result: okResult(summary(changed), { code, warnings: [...extra, ...warnings] }) };
}

/** "Filter", then "Filter 2": a label the Patch does not have yet, so names keep working as references. */
function freeLabel(track: Track, label: string): string {
  let out = label;
  for (let i = 2; track.nodes.some((n) => same(n.label, out)); i++) out = `${label} ${i}`;
  return out;
}

const labelClash = (track: Track, label: string, except?: string) => track.nodes.find((n) => n.id !== except && same(n.label, label));

/**
 * Add a Module and wire it in. A source plays alongside what is there, into Track Out. Anything else goes
 * behind `after`, or without it in front of Track Out; a Stack in front of Track Out gathers every input.
 */
export function moduleAdd(
  project: ProjectDocument,
  opts: { track: string; type: PatchNodeType; after?: string; label?: string; set?: ParamInput },
): Applied {
  const fail = (failed: OperationResult): Applied => ({ project, result: failed });
  const hit = resolveTrack(project, opts.track);
  if ('failed' in hit) return fail(hit.failed);
  const track = hit.found;
  if (!MODULE_TYPES.includes(opts.type)) return fail(failResult(`No module type "${opts.type}"`, MODULE_TYPES.map((t) => ({ id: t, name: NODE_TEMPLATES[t].label }))));
  const out = track.nodes.find((n) => n.type === 'trackOut');
  if (!out) return fail(failResult(`${track.name} has no Track Out`));
  const tpl = NODE_TEMPLATES[opts.type];
  const label = opts.label?.trim();
  const clash = label ? labelClash(track, label) : undefined;
  if (clash) return fail(failResult(`${track.name} already has a module "${clash.label}"`, candidates([clash])));

  const draft: PatchNode = {
    id: makeId('n'),
    type: opts.type,
    label: label || freeLabel(track, tpl.label),
    position: { x: 0, y: 0 },
    params: structuredClone(tpl.defaultParams),
  };
  const checked = withParams(project, draft, opts.set ?? {});
  if ('failed' in checked) return fail(checked.failed);
  const edge = (source: string, target: string): PatchEdge => ({ id: makeId('e'), source, target });
  const nodeAt = (id: string) => track.nodes.find((n) => n.id === id);

  let nodes = track.nodes;
  let edges: PatchEdge[];
  let position: PatchNode['position'];
  if (isModulator(draft)) {
    if (opts.after !== undefined) return fail(failResult(`${opts.type} carries no sound; add it without after, then use module connect to choose what it moves`));
    position = { x: 40, y: Math.min(150, ...nodes.map((n) => n.position.y)) - 360 };
    edges = track.edges;
  } else if (!tpl.hasInput) {
    if (opts.after !== undefined) return fail(failResult(`${opts.type} is a source and takes no input; leave out after`));
    position = { x: 40, y: Math.max(-150, ...nodes.map((n) => n.position.y)) + 190 };
    edges = [...track.edges, edge(draft.id, out.id)];
  } else {
    let inputs: PatchNode[];
    let replaced: PatchEdge[];
    if (opts.after !== undefined) {
      const after = resolveModule(track, opts.after);
      if ('failed' in after) return fail(after.failed);
      if (after.found.type === 'trackOut') return fail(failResult('Nothing can follow Track Out'));
      inputs = [after.found];
      replaced = track.edges.filter((e) => e.source === after.found.id);
    } else {
      replaced = track.edges.filter((e) => e.target === out.id && carriesSound(nodes, e));
      inputs = replaced.map((e) => nodeAt(e.source)).filter(isDefined);
      if (!inputs.length) return fail(failResult(`Nothing is wired into Track Out on ${track.name}; add a source first or give after`, candidates(nodes)));
      if (inputs.length > 1 && !tpl.multiInput) {
        return fail(failResult(`${inputs.length} modules feed Track Out; give after to pick one, or add a stack first`, candidates(inputs)));
      }
    }
    const targets = opts.after !== undefined ? [...new Set(replaced.map((e) => e.target))] : [out.id];
    edges = [
      ...track.edges.filter((e) => !replaced.includes(e)),
      ...inputs.map((n) => edge(n.id, draft.id)),
      ...targets.map((t) => edge(draft.id, t)),
    ];
    const x = Math.max(...inputs.map((n) => n.position.x));
    position = { x: x + COLUMN, y: inputs[0].position.y };
    nodes = nodes.map((n) => (n.position.x > x ? { ...n, position: { ...n.position, x: n.position.x + COLUMN } } : n));
  }
  const node = { ...draft, position, params: checked.params };
  return applyPatch(project, track, { nodes: [...nodes, node], edges }, (t) => `Added to ${t.name}: ${describeModule(t, node)}`);
}

/** Change a Module's parameters, rename it, or bypass it. */
export function moduleSet(
  project: ProjectDocument,
  opts: { track: string; module: string; set?: ParamInput; label?: string; bypass?: boolean },
): Applied {
  const fail = (failed: OperationResult): Applied => ({ project, result: failed });
  const hit = resolveTrack(project, opts.track);
  if ('failed' in hit) return fail(hit.failed);
  const track = hit.found;
  const target = resolveModule(track, opts.module);
  if ('failed' in target) return fail(target.failed);
  const node = target.found;
  const names = Object.keys(opts.set ?? {});
  if (!names.length && opts.label === undefined && opts.bypass === undefined) return fail(failResult('Nothing to change: give set, label or bypass'));
  if (node.type === 'trackOut' && opts.bypass !== undefined) return fail(failResult('Track Out cannot be bypassed; mute the track instead'));
  const label = opts.label?.trim() ?? node.label;
  if (!label) return fail(failResult('label must not be empty'));
  const clash = opts.label === undefined ? undefined : labelClash(track, label, node.id);
  if (clash) return fail(failResult(`${track.name} already has a module "${clash.label}"`, candidates([clash])));
  const checked = withParams(project, node, opts.set ?? {});
  if ('failed' in checked) return fail(checked.failed);

  const next: PatchNode = { ...node, label, params: checked.params, bypassed: opts.bypass ?? node.bypassed };
  const moved = names.filter((n) => next.params.mods?.[n]);
  return applyPatch(
    project,
    track,
    { nodes: track.nodes.map((n) => (n.id === node.id ? next : n)) },
    (t) => `${t.name}: ${describeModule(t, next)}`,
    moved.map((n) => `${n} follows an LFO, so the new value is not heard until the LFO is off`),
  );
}

/** Let an LFO move one parameter between two values, or take the LFO off again. */
export function moduleLfo(
  project: ProjectDocument,
  opts: { track: string; module: string; param: string; min?: number; max?: number; shape?: LfoShape; rate?: number; steps?: number; off?: boolean },
): Applied {
  const fail = (message: string, c?: Candidate[]): Applied => ({ project, result: failResult(message, c) });
  const hit = resolveTrack(project, opts.track);
  if ('failed' in hit) return { project, result: hit.failed };
  const track = hit.found;
  const target = resolveModule(track, opts.module);
  if ('failed' in target) return { project, result: target.failed };
  const node = target.found;
  const movable = paramsOf(node.type).filter(([, s]) => s.kind === 'number' && s.lfo);
  const spec = movable.find(([n]) => n === opts.param)?.[1];
  if (!spec || spec.kind !== 'number') {
    return fail(`An LFO cannot move "${opts.param}" of ${node.label}; it can move ${movable.map(([n]) => n).join(', ') || 'nothing here'}`);
  }
  const mods = { ...node.params.mods };
  const old = mods[opts.param];
  if (opts.off) {
    if (!old) return fail(`${opts.param} of ${node.label} has no LFO`);
    delete mods[opts.param];
  } else {
    const min = opts.min ?? old?.min;
    const max = opts.max ?? old?.max;
    if (min === undefined || max === undefined) return fail(`Give min and max (${opts.param} goes from ${spec.min} to ${spec.max})`);
    if (![min, max].every((v) => v >= spec.min && v <= spec.max)) return fail(`min and max must be within ${spec.min} to ${spec.max}`);
    const shape = opts.shape ?? old?.shape ?? 'sine';
    if (!LFO_SHAPES.includes(shape)) return fail(`shape must be one of ${LFO_SHAPES.join(', ')}`);
    const rate = opts.rate ?? old?.rate ?? 4;
    if (!(rate >= 0.0625 && rate <= 256)) return fail('rate is the length of one LFO period in bars, 0.0625 to 256');
    const seg = opts.steps ?? old?.seg ?? 0;
    if (!Number.isInteger(seg) || seg < 0 || seg > 64) return fail('steps must be 0 (smooth) to 64 per bar');
    mods[opts.param] = { shape, rate, min, max, ...(seg ? { seg } : {}) };
  }
  const { mods: _old, ...rest } = node.params;
  const next: PatchNode = { ...node, params: Object.keys(mods).length ? { ...rest, mods } : rest };
  return applyPatch(project, track, { nodes: track.nodes.map((n) => (n.id === node.id ? next : n)) }, (t) => `${t.name}: ${describeModule(t, next)}`);
}

/** Remove a Module and close the gap: what fed it now feeds what it fed. */
export function moduleRemove(project: ProjectDocument, opts: { track: string; module: string }): Applied {
  const hit = resolveTrack(project, opts.track);
  if ('failed' in hit) return { project, result: hit.failed };
  const track = hit.found;
  const target = resolveModule(track, opts.module);
  if ('failed' in target) return { project, result: target.failed };
  const node = target.found;
  if (node.type === 'trackOut') return { project, result: failResult('Track Out cannot be removed; remove the track instead') };
  const inputs = track.edges.filter((e) => e.target === node.id && carriesSound(track.nodes, e)).map((e) => e.source);
  const targets = track.edges.filter((e) => e.source === node.id).map((e) => e.target);
  const nodes = track.nodes.filter((n) => n.id !== node.id);
  let edges = track.edges.filter((e) => e.source !== node.id && e.target !== node.id);
  for (const t of targets) {
    const to = nodes.find((n) => n.id === t);
    if (to && inputs.length > 1 && !takesSeveralInputs(to)) {
      return { project, result: failResult(`${node.label} joins ${inputs.length} modules into ${to.label}, which takes one; disconnect or remove some first`) };
    }
    for (const s of inputs) edges = withConnection(nodes, edges, s, t, makeId) ?? edges;
  }
  return applyPatch(project, track, { nodes, edges }, (t) => `Removed ${node.label} (${node.type}) from ${t.name}; left: ${nodes.map((n) => n.label).join(', ')}`);
}

/** Both ends of a cable on one Track. */
function cableEnds(project: ProjectDocument, opts: { track: string; from: string; to: string }): { track: Track; from: PatchNode; to: PatchNode } | { failed: OperationResult } {
  const hit = resolveTrack(project, opts.track);
  if ('failed' in hit) return hit;
  const from = resolveModule(hit.found, opts.from);
  if ('failed' in from) return from;
  const to = resolveModule(hit.found, opts.to);
  if ('failed' in to) return to;
  return { track: hit.found, from: from.found, to: to.found };
}

/** Whether `to` can be reached from `from` along the cables. */
function reaches(edges: PatchEdge[], from: string, to: string, seen = new Set<string>()): boolean {
  if (from === to) return true;
  if (seen.has(from)) return false;
  seen.add(from);
  return edges.some((e) => e.source === from && reaches(edges, e.target, to, seen));
}

/** Run a cable between two Modules. One that takes a single input loses its old cable, as in the app. */
export function moduleConnect(project: ProjectDocument, opts: { track: string; from: string; to: string; param?: string }): Applied {
  const ends = cableEnds(project, opts);
  if ('failed' in ends) return { project, result: ends.failed };
  const { track, from, to } = ends;
  const fail = (message: string): Applied => ({ project, result: failResult(message) });
  if (!NODE_TEMPLATES[from.type].hasOutput) return fail(`${from.label} has no output`);
  if (!NODE_TEMPLATES[to.type].hasInput) return fail(`${to.label} is a source and takes no input`);
  if (track.edges.some((e) => e.source === from.id && e.target === to.id)) return fail(`${from.label} is already connected to ${to.label}`);
  if (reaches(track.edges, to.id, from.id)) return fail(`${from.label} -> ${to.label} would make a loop`);
  let moved: string | undefined;
  if (isModulator(from)) {
    const targets = modTargets(to, from.type);
    moved = targetOf(to, from.type, opts.param);
    if (!moved) return fail(`${from.label} can move nothing on ${to.label}`);
    if (opts.param !== undefined && opts.param !== moved) return fail(`${from.label} cannot move "${opts.param}" of ${to.label}; it can move ${targets.join(', ')}`);
  } else if (opts.param !== undefined) return fail('param is only for a cable from an lfo or modEnv');
  const wired = withConnection(track.nodes, track.edges, from.id, to.id, makeId);
  const edges = wired?.map((e) => (moved && e.source === from.id && e.target === to.id ? { ...e, param: moved } : e));
  if (!edges) return fail(`Cannot connect ${from.label} to ${to.label}`);
  const lost = track.edges.filter((e) => !edges.includes(e)).map((e) => track.nodes.find((n) => n.id === e.source)?.label);
  return applyPatch(project, track, { edges }, (t) => `${t.name}: connected ${from.label} -> ${to.label}${moved ? ` ${moved}` : ''}${lost.length ? `, instead of ${lost.join(', ')}` : ''}`);
}

/** Pull the cable between two Modules. */
export function moduleDisconnect(project: ProjectDocument, opts: { track: string; from: string; to: string }): Applied {
  const ends = cableEnds(project, opts);
  if ('failed' in ends) return { project, result: ends.failed };
  const { track, from, to } = ends;
  const edges = track.edges.filter((e) => !(e.source === from.id && e.target === to.id));
  if (edges.length === track.edges.length) return { project, result: failResult(`${from.label} is not connected to ${to.label}`) };
  return applyPatch(project, track, { edges }, (t) => `${t.name}: disconnected ${from.label} from ${to.label}`);
}
