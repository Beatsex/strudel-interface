import { m } from '@strudel/mini';
import { detectTrackGridKind, type TimelineClip, type Track } from '../types/project';
import { compileGridToMini } from './compileGrid';
import { extractClipSourcePattern } from './seedGrid';

/** One note or hit to draw inside a clip: times in bars from the clip start, row 0 (bottom) .. 1 (top). */
export interface PreviewEvent {
  begin: number;
  end: number;
  row: number;
}

interface HapLike {
  value?: unknown;
  whole?: { begin: { valueOf(): number }; end: { valueOf(): number } };
}

const PITCH_CLASS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** MIDI number for a note name like "eb3" or a plain number; null for sounds such as "bd". */
export function noteMidi(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return null;
  const match = value.trim().toLowerCase().match(/^([a-g])(#|s|b|f)?(-?\d)?$/);
  if (!match) return null;
  const accidental = match[2] === '#' || match[2] === 's' ? 1 : match[2] ? -1 : 0;
  return 12 * (Number(match[3] ?? 3) + 1) + PITCH_CLASS[match[1]] + accidental;
}

/**
 * The notes a clip plays, read from its grid or source mini-notation, for drawing in the arrangement.
 * shortcut: patch transforms (euclid, speed, …) are not applied; the preview shows the source notes.
 */
export function clipPreview(
  track: Pick<Track, 'nodes' | 'edges'>,
  clip: Pick<TimelineClip, 'mode' | 'patternOverride' | 'rawCode' | 'grid' | 'lengthBars' | 'offsetBars' | 'cut'>,
): PreviewEvent[] {
  if (clip.mode === 'audio') return [];
  const source = clip.mode === 'grid' && clip.grid ? compileGridToMini(clip.grid) : extractClipSourcePattern(track, clip, detectTrackGridKind(track));
  if (!source.trim()) return [];
  const offset = (clip.offsetBars ?? 0) + (clip.cut?.from ?? 0);
  let haps: HapLike[];
  try {
    const pat = m(source) as { queryArc: (b: number, e: number) => HapLike[] };
    haps = pat.queryArc(offset, offset + Math.min(clip.lengthBars, 32));
  } catch {
    return [];
  }

  const hits: { begin: number; end: number; key: string | number }[] = [];
  for (const hap of haps) {
    if (!hap.whole || hap.value === '~' || hap.value === undefined) continue;
    const begin = hap.whole.begin.valueOf() - offset;
    if (begin < 0 || begin >= clip.lengthBars) continue;
    const midi = noteMidi(hap.value);
    const key = midi ?? String(hap.value).split(':')[0];
    hits.push({ begin, end: Math.min(hap.whole.end.valueOf() - offset, clip.lengthBars), key });
    if (hits.length >= 512) break;
  }

  hits.sort((a, b) => a.begin - b.begin);
  const numeric = hits.filter((h) => typeof h.key === 'number').map((h) => h.key as number);
  if (numeric.length === hits.length && numeric.length > 0) {
    const lo = Math.min(...numeric);
    const span = Math.max(...numeric) - lo;
    return hits.map((h) => ({ begin: h.begin, end: h.end, row: span ? ((h.key as number) - lo) / span : 0.5 }));
  }
  // Drums and other sounds: one row per sound, in order of first appearance from the top
  const sounds = [...new Set(hits.map((h) => String(h.key)))];
  return hits.map((h) => ({
    begin: h.begin,
    end: h.end,
    row: sounds.length > 1 ? 1 - sounds.indexOf(String(h.key)) / (sounds.length - 1) : 0.5,
  }));
}
