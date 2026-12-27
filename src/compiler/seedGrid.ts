import { m } from '@strudel/mini';
import { pluggedIn, SOURCE_TYPES } from './compileGraph';
import { compileGridToMini } from './compileGrid';
import { NOTE_UNITS, roundStep } from './resolution';
import {
  createDefaultGrid,
  detectTrackGridKind,
  type ClipGrid,
  type GridKind,
  type TimelineClip,
  type Track,
} from '../types/project';

interface MiniHapLike {
  value?: unknown;
  whole?: {
    begin?: { valueOf: () => number };
    end?: { valueOf: () => number };
  };
}

const ENHARMONIC_MAP: Record<string, string> = {
  db: 'c#',
  'd#': 'eb',
  gb: 'f#',
  'g#': 'ab',
  'a#': 'bb',
};

function normalizePitch(raw: string): string | null {
  const match = raw.trim().toLowerCase().match(/^([a-g])(#|b)?([0-7])$/);
  if (!match) return null;
  const base = `${match[1]}${match[2] ?? ''}`;
  const canonical = ENHARMONIC_MAP[base] ?? base;
  return `${canonical}${match[3]}`;
}

/**
 * Extract the best-effort source mini-notation string from an existing non-Grid Clip
 * so "Convert to Grid" can pre-populate steps/notes via @strudel/mini.
 */
export function extractClipSourcePattern(
  track: Pick<Track, 'nodes' | 'edges'>,
  clip: Pick<TimelineClip, 'mode' | 'patternOverride' | 'rawCode'>,
  kind: GridKind,
): string {
  if (clip.mode === 'pattern' && clip.patternOverride.trim()) {
    return clip.patternOverride.trim();
  }

  if (clip.mode === 'code' && clip.rawCode.trim()) {
    const match = clip.rawCode.match(/(?:note|s)\(\s*["'`]([^"'`]+)["'`]\s*\)/);
    return match?.[1]?.trim() ?? '';
  }

  const reached = pluggedIn(track);
  const nodes = track.nodes.filter((n) => reached.has(n.id));
  if (kind === 'drums') {
    const drumPatterns = nodes
      .filter((n) => n.type === 'drumPattern' && !n.bypassed && n.params.pattern?.trim())
      .map((n) => n.params.pattern!.trim());
    return drumPatterns.join(', ');
  }

  const noteNode = nodes.find((n) => n.type === 'notePattern' && !n.bypassed);
  if (noteNode?.params.pattern?.trim()) {
    return noteNode.params.pattern.trim();
  }

  const rawNode = nodes.find((n) => n.type === 'rawCode' && !n.bypassed);
  if (rawNode?.params.code) {
    const match = rawNode.params.code.match(/(?:note|s)\(\s*["'`]([^"'`]+)["'`]\s*\)/);
    return match?.[1]?.trim() ?? '';
  }

  return '';
}

/**
 * Bars a grid needs to hold the pattern for a clip of `clipBars`: the shortest of 1, 2 or 4 after
 * which it repeats, or 4 when it never does.
 */
function barsNeeded(pattern: string, kind: GridKind, clipBars: number): 1 | 2 | 4 {
  const bar = Array.from({ length: Math.max(1, Math.ceil(clipBars)) }, (_, i) => onsets(pattern, kind, i, i + 1).join());
  return ([1, 2, 4] as const).find((n) => bar.every((events, i) => events === bar[i % n])) ?? 4;
}

/**
 * Seed a structured ClipGrid from a Strudel mini-notation string by quantizing what
 * `@strudel/mini` plays (zero custom parser), over as many bars as a clip of `clipBars` needs.
 */
export function seedGridFromPattern(
  pattern: string,
  kind: GridKind,
  stepsPerBar: number = 16,
  clipBars: number = 1,
  /** Use this grid's bars and steps instead of picking them, so several patterns share one grid. */
  like?: Pick<ClipGrid, 'bars' | 'stepsPerBar'>,
): ClipGrid {
  const grid = createDefaultGrid(kind);
  grid.stepsPerBar = kind === 'melodic' ? 16 : stepsPerBar;

  const trimmed = pattern.trim();
  if (!trimmed) return grid;

  let haps: MiniHapLike[] = [];
  try {
    const pat = m(trimmed) as { queryArc?: (b: number, e: number) => MiniHapLike[] };
    if (typeof pat?.queryArc === 'function') {
      grid.bars = like?.bars ?? barsNeeded(trimmed, kind, clipBars);
      haps = pat.queryArc(0, grid.bars);
    }
  } catch {
    // Gracefully fall back to an empty grid if pattern cannot be parsed
    return grid;
  }

  if (kind === 'drums') {
    // The coarsest grid that holds every hit exactly (triplets, 32nds, …); otherwise round to the asked one
    const begins = haps.map((h) => h.whole?.begin?.valueOf() ?? 0);
    const fits = (n: number) => begins.every((b) => Math.abs(b * n - Math.round(b * n)) < 1e-6);
    const effectiveSteps = like?.stepsPerBar ?? [stepsPerBar, 12, 24, 32, 48, 64, 96].find(fits) ?? stepsPerBar;
    grid.stepsPerBar = effectiveSteps;
    const laneBySound = new Map(grid.drumLanes.map((l) => [l.sound.toLowerCase(), l]));
    for (const hap of haps) {
      // Mini-notation gives `bd:3` as ['bd', 3]
      const value = Array.isArray(hap.value) ? hap.value.join(':') : hap.value;
      if (!hap.whole || typeof value !== 'string') continue;
      const sound = value.trim();
      if (!sound || sound === '~') continue;

      const begin = hap.whole.begin?.valueOf() ?? 0;
      if (begin < 0 || begin >= grid.bars) continue;
      const step = Math.min(grid.bars * effectiveSteps - 1, Math.round(begin * effectiveSteps));

      let lane = laneBySound.get(sound.toLowerCase());
      if (!lane) {
        lane = {
          id: `lane_seed_${grid.drumLanes.length}_${sound}`,
          sound,
          steps: [],
        };
        grid.drumLanes.push(lane);
        laneBySound.set(sound.toLowerCase(), lane);
      }
      if (!lane.steps.includes(step)) {
        lane.steps.push(step);
      }
    }
    for (const lane of grid.drumLanes) {
      lane.steps.sort((a, b) => a - b);
    }
    return grid;
  }

  // Melodic seeding: exact where the finest step holds every note, else quantized to 16ths; clamped to the bar
  const edges = haps.flatMap((h) => [h.whole?.begin?.valueOf() ?? 0, h.whole?.end?.valueOf() ?? 0]);
  const exact = edges.every((e) => Math.abs(e * 16 * NOTE_UNITS - Math.round(e * 16 * NOTE_UNITS)) < 1e-6);
  const snap = exact ? roundStep : Math.round;
  const shortest = exact ? 1 / NOTE_UNITS : 1;
  const seen = new Set<string>();
  let idx = 0;
  for (const hap of haps) {
    if (!hap.whole || typeof hap.value !== 'string') continue;
    const pitch = normalizePitch(hap.value);
    if (!pitch) continue;

    const begin = hap.whole.begin?.valueOf() ?? 0;
    const end = hap.whole.end?.valueOf() ?? begin + 1 / 16;
    if (begin < 0 || begin >= grid.bars) continue;

    const barEnd = (Math.floor(begin + 1e-6) + 1) * 16;
    const step = Math.min(barEnd - shortest, snap(begin * 16));
    const key = `${pitch}@${step}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const rawLen = snap((end - begin) * 16);
    const length = Math.max(shortest, Math.min(barEnd - step, rawLen));
    idx += 1;
    grid.notes.push({
      id: `nt_seed_${idx}_${pitch}_${step}`,
      pitch,
      step,
      length,
    });
  }

  return grid;
}

/** What `src` starts between two bars, with times counted from the first. */
function onsets(src: string, kind: GridKind, from: number, to: number): string[] {
  const time = (t: unknown) => Math.round((Number(t) - from) * 1e6) / 1e6;
  const haps = (m(src) as { queryArc: (b: number, e: number) => any[] }).queryArc(from, to);
  return haps
    .filter((h) => h.whole && Number(h.whole.begin) === Number(h.part.begin))
    .map((h) =>
      JSON.stringify([
        time(h.whole.begin),
        kind === 'melodic' ? time(h.whole.end) : 0,
        // Db and C# are the same key
        (kind === 'melodic' && normalizePitch(String(h.value))) || h.value,
      ]),
    )
    .sort();
}

/** True if the grid plays exactly the same onsets (and note ends if melodic) as `source` over `bars`. */
export function isLosslessGrid(source: string, kind: GridKind, grid: ClipGrid, bars: number): boolean {
  try {
    const a = onsets(source, kind, 0, bars);
    const b = onsets(compileGridToMini(grid), kind, 0, bars);
    return a.length > 0 && a.length === b.length && a.every((x, i) => x === b[i]);
  } catch {
    return false;
  }
}

/**
 * The grid for what a clip plays now, and whether it plays exactly the same. Each drum source of a
 * Patch keeps its own lanes, so they still go through that source's bank and modules.
 */
export function gridFromClip(
  track: Pick<Track, 'nodes' | 'edges'>,
  clip: Pick<TimelineClip, 'mode' | 'patternOverride' | 'rawCode' | 'lengthBars' | 'cut'>,
): { grid: ClipGrid; source: string; lossless: boolean } {
  const kind = detectTrackGridKind(track);
  const source = extractClipSourcePattern(track, clip, kind);
  // The pattern goes on where it stopped each time the song loops, so one pass of the clip does not show all of it
  // A split half reads on from where it was cut, so the grid has to reach that far
  const bars = Math.max(8, 2 * (clip.lengthBars + (clip.cut?.from ?? 0)));
  const grid = seedGridFromPattern(source, kind, 16, bars);
  if (!source) return { grid, source, lossless: false };

  const usesPatch = clip.mode === 'track' || (clip.mode === 'pattern' && !clip.patternOverride.trim());
  const reached = pluggedIn(track);
  const sources = usesPatch ? track.nodes.filter((n) => SOURCE_TYPES.has(n.type) && !n.bypassed && reached.has(n.id)) : [];
  const drums = sources.filter((n) => n.type === 'drumPattern' && n.params.pattern?.trim());
  if (kind === 'melodic' || drums.length < 2) {
    // A source the grid has no place for (a second melody, chords, code) would go missing
    return { grid, source, lossless: sources.length <= 1 && isLosslessGrid(source, kind, grid, bars) };
  }

  const parts = drums.map((node) => {
    const pattern = node.params.pattern!.trim();
    const part = seedGridFromPattern(pattern, kind, 16, bars, grid);
    const drumLanes = part.drumLanes.filter((l) => l.steps.length > 0).map((l) => ({ ...l, id: `${l.id}_${node.id}`, source: node.id }));
    return { drumLanes, exact: isLosslessGrid(pattern, kind, { ...part, drumLanes }, bars) };
  });
  const used = parts.flatMap((p) => p.drumLanes);
  const spare = createDefaultGrid(kind).drumLanes.filter((l) => !used.some((u) => u.sound === l.sound));
  return {
    grid: { ...grid, drumLanes: [...used, ...spare] },
    source,
    lossless: sources.length === drums.length && parts.every((p) => p.exact),
  };
}
