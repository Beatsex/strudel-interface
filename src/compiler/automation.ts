import { AUTOMATION_TARGETS, MAX_BARS, type AutomationPoint, type AutomationTarget, type Track } from '../types/project';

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

/** The lanes of a Track that have points, in a fixed order. */
export function lanesOf(track: Pick<Track, 'automation'>): [AutomationTarget, AutomationPoint[]][] {
  return AUTOMATION_TARGETS.flatMap((target): [AutomationTarget, AutomationPoint[]][] => {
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
