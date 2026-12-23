import { m } from '@strudel/mini';
import { compileGridToMini } from './compileGrid';
import { NOTE_UNITS, roundStep } from './resolution';
import {
  createDefaultGrid,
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
  track: Pick<Track, 'nodes'>,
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

  if (kind === 'drums') {
    const drumPatterns = track.nodes
      .filter((n) => n.type === 'drumPattern' && !n.bypassed && n.params.pattern?.trim())
      .map((n) => n.params.pattern!.trim());
    return drumPatterns.join(', ');
  }

  const noteNode = track.nodes.find((n) => n.type === 'notePattern' && !n.bypassed);
  if (noteNode?.params.pattern?.trim()) {
    return noteNode.params.pattern.trim();
  }

  const rawNode = track.nodes.find((n) => n.type === 'rawCode' && !n.bypassed);
  if (rawNode?.params.code) {
    const match = rawNode.params.code.match(/(?:note|s)\(\s*["'`]([^"'`]+)["'`]\s*\)/);
    return match?.[1]?.trim() ?? '';
  }

  return '';
}

/**
 * Seed a structured ClipGrid from a Strudel mini-notation string by quantizing
 * 1 bar of `@strudel/mini` `queryArc(0, 1)` output (zero custom parser).
 */
export function seedGridFromPattern(
  pattern: string,
  kind: GridKind,
  stepsPerBar: number = 16,
): ClipGrid {
  const grid = createDefaultGrid(kind);
  grid.stepsPerBar = kind === 'melodic' ? 16 : stepsPerBar;

  const trimmed = pattern.trim();
  if (!trimmed) return grid;

  let haps: MiniHapLike[] = [];
  try {
    const pat = m(trimmed) as { queryArc?: (b: number, e: number) => MiniHapLike[] };
    if (typeof pat?.queryArc === 'function') {
      haps = pat.queryArc(0, 1);
    }
  } catch {
    // Gracefully fall back to an empty grid if pattern cannot be parsed
    return grid;
  }

  if (kind === 'drums') {
    // The coarsest grid that holds every hit exactly (triplets, 32nds, …); otherwise round to the asked one
    const begins = haps.map((h) => h.whole?.begin?.valueOf() ?? 0);
    const fits = (n: number) => begins.every((b) => Math.abs(b * n - Math.round(b * n)) < 1e-6);
    const effectiveSteps = [stepsPerBar, 12, 24, 32, 48, 64, 96].find(fits) ?? stepsPerBar;
    grid.stepsPerBar = effectiveSteps;
    const laneBySound = new Map(grid.drumLanes.map((l) => [l.sound.toLowerCase(), l]));
    for (const hap of haps) {
      if (!hap.whole || typeof hap.value !== 'string') continue;
      const rawToken = hap.value.trim();
      if (!rawToken || rawToken === '~') continue;
      const sound = rawToken.split(':')[0].trim();
      if (!sound) continue;

      const begin = hap.whole.begin?.valueOf() ?? 0;
      if (begin < 0 || begin >= 1) continue;
      const step = Math.max(0, Math.min(effectiveSteps - 1, Math.round(begin * effectiveSteps)));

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
    if (begin < 0 || begin >= 1) continue;

    const step = Math.max(0, Math.min(16 - shortest, snap(begin * 16)));
    const key = `${pitch}@${step}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const rawLen = snap((end - begin) * 16);
    const length = Math.max(shortest, Math.min(16 - step, rawLen));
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

function onsets(src: string, kind: GridKind, bars: number): string[] {
  const haps = (m(src) as { queryArc: (b: number, e: number) => any[] }).queryArc(0, bars);
  return haps
    .filter((h) => h.whole && Number(h.whole.begin) === Number(h.part.begin))
    .map((h) =>
      JSON.stringify([
        Number(h.whole.begin),
        kind === 'melodic' ? Number(h.whole.end) : 0,
        h.value,
      ]),
    )
    .sort();
}

/** True if the grid plays exactly the same onsets (and note ends if melodic) as `source` over `bars`. */
export function isLosslessGrid(source: string, kind: GridKind, grid: ClipGrid, bars: number): boolean {
  try {
    const a = onsets(source, kind, bars);
    const b = onsets(compileGridToMini(grid), kind, bars);
    return a.length > 0 && a.length === b.length && a.every((x, i) => x === b[i]);
  } catch {
    return false;
  }
}
