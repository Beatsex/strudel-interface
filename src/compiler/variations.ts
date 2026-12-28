import type { ClipGrid, DrumLane } from '../types/project';
import { gridResolution, roundStep } from './resolution';

export const VARIATIONS = ['busier', 'sparser', 'half-time', 'shifted', 'reversed'] as const;
export type Variation = (typeof VARIATIONS)[number];

/** A drum hit or a note; the rest of it travels along. */
interface Hit<T> {
  step: number;
  length: number;
  data: T;
}

const byStep = <T,>(hits: Hit<T>[]) => {
  const groups = new Map<number, Hit<T>[]>();
  for (const h of hits) groups.set(h.step, [...(groups.get(h.step) ?? []), h]);
  return [...groups.entries()].sort(([a], [b]) => a - b);
};

/** `hits` all start inside the Grid. The result does too, and no hit rings over its bar line, as in the editors. */
function vary<T>(hits: Hit<T>[], kind: Variation, perBar: number, bars: number): Hit<T>[] {
  const total = perBar * bars;
  const roomAt = (step: number) => perBar - (step % perBar);
  const cut = (h: Hit<T>): Hit<T> => ({ ...h, length: Math.min(h.length, roomAt(h.step)) });
  switch (kind) {
    case 'half-time':
      return hits.map((h) => ({ ...h, step: h.step * 2, length: h.length * 2 })).filter((h) => h.step < total).map(cut);
    case 'shifted': {
      const by = Math.max(1, Math.round(perBar / 8));
      return hits.map((h) => cut({ ...h, step: (h.step + by) % total }));
    }
    case 'reversed':
      return hits.map(cut).map((h) => ({ ...h, step: total - h.step - h.length }));
  }
  // Busier and sparser go bar by bar; notes that start together count as one
  return Array.from({ length: bars }, (_, bar) => {
    const onsets = byStep(hits.filter((h) => Math.floor(h.step / perBar) === bar));
    if (kind === 'sparser') return onsets.filter((_, i) => i % 2 === 0).flatMap(([, group]) => group);
    return onsets.flatMap(([step, group], i) => {
      const next = onsets[i + 1]?.[0] ?? (bar + 1) * perBar;
      const half = Math.floor((next - step) / 2);
      // Counted from the end, so that the bar leads into the next one
      if (half < 1 || (onsets.length - 1 - i) % 2 === 1) return group;
      // A note held under the next ones stays: cut short, it would leave a hole
      return group.flatMap((h) => h.length > next - step ? [h] : [
        { ...h, length: Math.min(h.length, half) },
        { ...h, step: step + half, length: Math.min(h.length, next - step - half) },
      ]);
    });
  }).flat();
}

function varyLane(lane: DrumLane, kind: Variation, perBar: number, bars: number): DrumLane {
  const all = [...new Set(lane.steps)].sort((a, b) => a - b);
  const hits = all.map((step, i): Hit<{ chance?: number; pitch?: string; velocity?: number; roll?: number; tuned: boolean }> => ({
    step,
    // One sound at a time: the next hit of the Lane ends this one
    length: Math.min(lane.length?.[step] ?? 1, (all[i + 1] ?? Infinity) - step),
    data: { chance: lane.chance?.[step], pitch: lane.pitch?.[step], velocity: lane.velocity?.[step], roll: lane.roll?.[step], tuned: lane.length?.[step] !== undefined },
  }));
  const inside = (h: { step: number }) => h.step < perBar * bars;
  const next = [...vary(hits.filter(inside), kind, perBar, bars), ...hits.filter((h) => !inside(h))].sort((a, b) => a.step - b.step);
  const map = <V,>(pick: (h: (typeof next)[number]) => V | undefined) =>
    Object.fromEntries(next.flatMap((h) => (pick(h) === undefined ? [] : [[h.step, pick(h) as V]])));
  return {
    ...lane,
    steps: next.map((h) => h.step),
    ...(lane.chance && { chance: map((h) => h.data.chance) }),
    ...(lane.pitch && { pitch: map((h) => h.data.pitch) }),
    ...(lane.velocity && { velocity: map((h) => h.data.velocity) }),
    ...(lane.roll && { roll: map((h) => h.data.roll) }),
    // Only a stored length counts: a plain hit must not turn its Lane into a tuned one
    ...(lane.length && { length: map((h) => (h.data.tuned && h.length !== 1 ? h.length : undefined)) }),
  };
}

/** The Grid's drum hits or notes as a variation. Bars, resolution and Lane settings stay, and so do hits after the last bar. */
export function varyGrid(grid: ClipGrid, kind: Variation, makeId: (prefix: string) => string): ClipGrid {
  const { stepsPerBar } = gridResolution(grid);
  if (grid.kind === 'drums') return { ...grid, drumLanes: grid.drumLanes.map((l) => varyLane(l, kind, stepsPerBar, grid.bars)) };
  const inside = (n: { step: number }) => n.step < stepsPerBar * grid.bars;
  const used = new Set<string>();
  const varied = vary(grid.notes.filter(inside).map((n) => ({ step: n.step, length: n.length, data: n })), kind, stepsPerBar, grid.bars);
  const notes = varied.map(({ step, length, data }) => {
    const id = used.has(data.id) ? makeId('note') : data.id;
    used.add(id);
    return { ...data, id, step: roundStep(step), length: roundStep(length) };
  });
  return { ...grid, notes: [...notes, ...grid.notes.filter((n) => !inside(n))] };
}
