import { MODULE_PARAMS, PARAM_REST, type ParamName } from '../types/moduleParams';
import { AUTOMATION_TARGETS, MAX_BARS, NODE_TEMPLATES, type AutomationPoint, type AutomationTarget, type LaneTarget, type ModuleTarget, type PatchNode, type Track } from '../types/project';

/** More than a lane can usefully hold; a file with more is cut here. */
export const MAX_POINTS = 500;

/** Where a new lane starts: the value that changes nothing, or near it. */
export const AUTOMATION_START: Record<AutomationTarget, number> = { volume: 1, pan: 0.5, lpf: 1, hpf: 0, room: 0, delay: 0 };

/** Frequencies of the filter lanes at 0 and at 1; the way between them is exponential, like a filter knob. */
export const FILTER_RANGE = { lpf: [100, 20000], hpf: [20, 8000] } as const;

const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : null);

/** The points of a lane as they play: from a file they can be anything, and only finite numbers may reach the code. */
export function cleanPoints(raw: unknown): AutomationPoint[] {
  if (!Array.isArray(raw)) return [];
  const points = raw.slice(0, MAX_POINTS).flatMap((p): AutomationPoint[] => {
    if (!Array.isArray(p)) return [];
    // An imported song may be longer than the interface makes one
    const bar = num(p[0], MAX_BARS * 16);
    const value = num(p[1], 1);
    return bar === null || value === null ? [] : [[bar, value]];
  });
  // Stable: of two points on one bar line, the first is where the line arrives and the second where it goes on
  return points.sort((a, b) => a[0] - b[0]);
}

export const moduleTarget = (nodeId: string, param: string): ModuleTarget => `module:${nodeId}:${param}`;
export const isModuleTarget = (target: string): target is ModuleTarget => target.startsWith('module:');

/** A knob a lane can move: the ones an LFO can, as both go into the code the same way. */
export interface ModuleKnob {
  node: PatchNode;
  param: ParamName;
  min: number;
  max: number;
  /** A range of many octaves travels by ratio, like the knob of a frequency. */
  log: boolean;
}

const knobOf = (node: PatchNode, param: string): ModuleKnob | null => {
  const spec = MODULE_PARAMS[node.type]?.[param as ParamName];
  if (spec?.kind !== 'number' || !spec.lfo) return null;
  return { node, param: param as ParamName, min: spec.min, max: spec.max, log: spec.min > 0 && spec.max / spec.min >= 50 };
};

/** The knob behind a lane; null once its Module is gone. */
export function moduleKnob(track: Pick<Track, 'nodes'>, target: string): ModuleKnob | null {
  if (!isModuleTarget(target)) return null;
  const cut = target.lastIndexOf(':');
  const node = track.nodes.find((n) => n.id === target.slice('module:'.length, cut));
  return node ? knobOf(node, target.slice(cut + 1)) : null;
}

/** The knobs to offer: those of a waveform the Module does not play move nothing. */
export const moduleKnobs = (node: PatchNode): ModuleKnob[] => {
  const wave = node.params.waveform ?? 'sawtooth';
  return Object.keys(MODULE_PARAMS[node.type] ?? {})
    .filter((param) => (wave === 'pulse' || !param.startsWith('pw')) && (wave === 'supersaw' || param !== 'spread'))
    .flatMap((param) => knobOf(node, param) ?? []);
};

export const knobValue = ({ min, max, log }: ModuleKnob, value: number) => (log ? min * (max / min) ** value : min + (max - min) * value);

/** The value of a lane that changes nothing, as near as one can say. */
export function restValue(track: Pick<Track, 'nodes' | 'mixer'>, target: LaneTarget): number {
  if (target === 'pan') return track.mixer.pan;
  if (!isModuleTarget(target)) return AUTOMATION_START[target];
  const knob = moduleKnob(track, target);
  if (!knob) return 0;
  const { node, param, min, max, log } = knob;
  const set = Number(node.params[param] ?? NODE_TEMPLATES[node.type]?.defaultParams[param] ?? PARAM_REST[param] ?? min);
  const at = log ? Math.log(set / min) / Math.log(max / min) : (set - min) / (max - min);
  return Number.isFinite(at) ? Math.min(1, Math.max(0, at)) : 0;
}

/** The lanes of a Track that have points: its own settings in a fixed order, then its knobs. */
export function lanesOf(track: Pick<Track, 'automation'>): [LaneTarget, AutomationPoint[]][] {
  const knobs = Object.keys(track.automation ?? {}).filter(isModuleTarget).sort();
  return [...AUTOMATION_TARGETS, ...knobs].flatMap((target): [LaneTarget, AutomationPoint[]][] => {
    const points = cleanPoints(track.automation?.[target]);
    return points.length ? [[target, points]] : [];
  });
}

/** The line's value at a bar; `before` takes the value the line arrives with where it jumps. */
export function valueAt(points: AutomationPoint[], bar: number, before = false): number {
  const i = points.findIndex(([b]) => (before ? b >= bar : b > bar));
  if (i === 0) return points[0][1];
  if (i < 0) return points[points.length - 1][1];
  const [[a, x], [b, y]] = [points[i - 1], points[i]];
  return x + ((y - x) * (bar - a)) / (b - a);
}

/** Drops points that say nothing: a repeat, or the middle of a flat stretch. */
const tidy = (points: AutomationPoint[]) =>
  points
    .filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1])
    .filter((p, i, all) => !(all[i - 1]?.[1] === p[1] && all[i + 1]?.[1] === p[1]));

/** The line after bars were inserted before `from`, deleted or duplicated: what stays keeps sounding as it did. */
export function editPoints(points: AutomationPoint[], edit: 'insert' | 'delete' | 'duplicate', from: number, to: number): AutomationPoint[] {
  const length = to - from;
  const shifted = (list: AutomationPoint[], by: number) => list.map(([b, v]): AutomationPoint => [b + by, v]);
  const left = (bar: number): AutomationPoint => [bar, valueAt(points, bar, true)];
  const at = (bar: number, place = bar): AutomationPoint => [place, valueAt(points, bar)];
  const before = (bar: number) => points.filter(([b]) => b < bar);
  const after = (bar: number) => points.filter(([b]) => b > bar);
  if (edit === 'insert') return tidy([...before(from), left(from), [from + length, valueAt(points, from, true)], at(from, from + length), ...shifted(after(from), length)]);
  if (edit === 'delete') return tidy([...before(from), left(from), at(to, from), ...shifted(after(to), -length)]);
  const inner = points.filter(([b]) => b > from && b < to);
  return tidy([...before(to), left(to), at(from, to), ...shifted(inner, length), [to + length, valueAt(points, to, true)], at(to, to + length), ...shifted(after(to), length)]);
}

/**
 * `dest` with the stretch of `src` from bar `from` over `length` bars laid in at bar `to`; null if the line
 * has no point there, so there is nothing of its own to take along. `rest` is what an empty `dest` holds.
 */
export function carryPoints(src: AutomationPoint[], dest: AutomationPoint[], from: number, length: number, to: number, rest: number): AutomationPoint[] | null {
  const end = from + length;
  if (!src.some(([b]) => b >= from && b <= end)) return null;
  const base: AutomationPoint[] = dest.length ? dest : [[0, rest]];
  return tidy([
    ...base.filter(([b]) => b < to),
    [to, valueAt(base, to, true)],
    [to, valueAt(src, from)],
    ...src.filter(([b]) => b > from && b < end).map(([b, v]): AutomationPoint => [b - from + to, v]),
    [to + length, valueAt(src, end, true)],
    [to + length, valueAt(base, to + length)],
    ...base.filter(([b]) => b > to + length),
  ]);
}

/** The line without the points of a stretch that moved away. Where two share a bar line, the neighbour's stays. */
export function liftPoints(points: AutomationPoint[], from: number, length: number): AutomationPoint[] {
  const end = from + length;
  return points.filter(([b], i) => b < from || b > end || (b === from && points[i + 1]?.[0] === from) || (b === end && points[i - 1]?.[0] === end));
}

/**
 * A Track after a Clip arrived at bar `to`: what the lanes did over the Clip where it was (`src`) they now do
 * there. A knob's lane only goes along to a Track that has that Module.
 */
export function carryAutomation(track: Track, src: Pick<Track, 'automation'>, from: number, length: number, to: number): Track {
  let automation = track.automation;
  for (const [target, points] of lanesOf(src)) {
    if (isModuleTarget(target) && !moduleKnob(track, target)) continue;
    const next = carryPoints(points, cleanPoints(automation?.[target]), from, length, to, restValue(track, target));
    if (next) automation = { ...automation, [target]: cleanPoints(next) };
  }
  return automation === track.automation ? track : { ...track, automation };
}

/** A Track whose Clip left: the points that went with it are gone from here. */
export function liftAutomation(track: Track, from: number, length: number): Track {
  const lanes = lanesOf(track);
  if (!lanes.some(([, points]) => liftPoints(points, from, length).length < points.length)) return track;
  const left = lanes.flatMap(([target, points]) => {
    const kept = liftPoints(points, from, length);
    return kept.length ? [[target, kept] as const] : [];
  });
  return { ...track, automation: left.length ? Object.fromEntries(left) : undefined };
}

/** Written into the program of a Project that uses automation, so the code also runs on strudel.cc. */
export const AUTOMATION_HELPER = `// points: [bar, value] pairs, straight from one to the next. from and length: the bars that play, over and over
const autoAt = (points, bar) => {
  const i = points.findIndex((p) => p[0] > bar)
  if (i === 0) return points[0][1]
  if (i < 0) return points[points.length - 1][1]
  const [a, x] = points[i - 1], [b, y] = points[i]
  return x + ((y - x) * (bar - a)) / (b - a)
}
const autoBar = (time, from, length) => from + ((Number(time) % length) + length) % length
// Read once at each note's start
const autoLine = (points, from, length) => signal((t) => autoAt(points, autoBar(t, from, length)))
// The volume also ramps while a note is held
const autoVolume = (pattern, points, from, length, barSeconds, control) =>
  pattern.withHap((hap) => {
    if (!hap.whole || typeof hap.value !== 'object') return hap
    const at = autoBar(hap.whole.begin.valueOf(), from, length)
    // A point just before each one keeps a jump a jump
    const bends = points.flatMap((p) => [p[0] - at - 0.005, p[0] - at])
    return rampNote(hap, control, (t) => autoAt(points, at + t), bends, barSeconds, 'auto')
  });`;
