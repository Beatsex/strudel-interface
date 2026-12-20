import type { MelodicNote, Track, TimelineClip } from '../../types/project';

const STEPS = 16;

export interface GhostNote {
  id: string;
  pitch: string;
  /** Step inside the visible bar, 0..15. */
  step: number;
  length: number;
  color: string;
}

/**
 * Notes of the other tracks' melodic grid clips that sound while the bar the roll is showing plays,
 * so a line can be written against the harmony around it. Grid clips loop over their own bar count:
 * a 1-bar riff in a 4-bar clip plays on all four timeline bars, so it collects from each of them.
 */
export function ghostNotesFor(
  tracks: Track[],
  activeTrackId: string,
  activeClip: TimelineClip,
  activeBar: number,
): GhostNote[] {
  const loop = activeClip.grid?.bars ?? 1;
  const out: GhostNote[] = [];
  const seen = new Set<string>();
  for (let k = activeBar; k < activeClip.lengthBars; k += loop) {
    const absBar = activeClip.startBar + k;
    for (const t of tracks) {
      if (t.id === activeTrackId) continue;
      for (const c of t.clips) {
        const g = c.grid;
        if (c.mode !== 'grid' || !g || g.kind !== 'melodic') continue;
        if (absBar < c.startBar || absBar >= c.startBar + c.lengthBars) continue;
        const first = g.bars === 1 ? 0 : ((absBar - c.startBar) % g.bars) * STEPS;
        for (const n of g.notes) {
          if (n.step < first || n.step >= first + STEPS) continue;
          const step = n.step - first;
          const key = `${c.id}:${n.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ id: key, pitch: n.pitch, step, length: Math.max(1, Math.min(STEPS - step, n.length)), color: t.color });
        }
      }
    }
  }
  return out;
}

/**
 * Velocities for every step between two pointer samples, so a fast drag across the velocity
 * strip draws a straight ramp instead of skipping steps. Includes both end steps.
 */
export function rampVelocities(fromStep: number, fromVel: number, toStep: number, toVel: number): Map<number, number> {
  const out = new Map<number, number>();
  const span = Math.abs(toStep - fromStep);
  const dir = toStep >= fromStep ? 1 : -1;
  for (let i = 0; i <= span; i++) {
    const t = span === 0 ? 1 : i / span;
    out.set(fromStep + dir * i, Math.round((fromVel + (toVel - fromVel) * t) * 100) / 100);
  }
  return out;
}

/**
 * Empties one bar: notes starting inside it are dropped, and a note that starts earlier but runs
 * into it is shortened to end where the bar begins, so the stretch before the bar keeps sounding.
 */
export function clearBar(notes: MelodicNote[], barStart: number, steps: number): MelodicNote[] {
  const barEnd = barStart + steps;
  return notes.flatMap((n) => {
    if (n.step >= barStart && n.step < barEnd) return [];
    if (n.step < barStart && n.step + n.length > barStart) return [{ ...n, length: barStart - n.step }];
    return [n];
  });
}

export const CHORD_TYPES = [
  { id: 'maj', label: 'Major', intervals: [0, 4, 7] },
  { id: 'min', label: 'Minor', intervals: [0, 3, 7] },
  { id: '7', label: 'Dominant 7', intervals: [0, 4, 7, 10] },
  { id: 'maj7', label: 'Major 7', intervals: [0, 4, 7, 11] },
  { id: 'min7', label: 'Minor 7', intervals: [0, 3, 7, 10] },
  { id: 'm7b5', label: 'Half-diminished', intervals: [0, 3, 6, 10] },
  { id: 'sus2', label: 'Sus 2', intervals: [0, 2, 7] },
  { id: 'sus4', label: 'Sus 4', intervals: [0, 5, 7] },
  { id: 'dim', label: 'Diminished', intervals: [0, 3, 6] },
  { id: 'aug', label: 'Augmented', intervals: [0, 4, 8] },
  { id: '5', label: 'Power (5)', intervals: [0, 7] },
] as const;

export type ChordTypeId = (typeof CHORD_TYPES)[number]['id'];

/** Drops tones above `topMidi` by octaves so a stamp near the top of the roll stays on screen. */
function wrapBelow(midis: number[], topMidi: number): number[] {
  const out = midis.map((midi) => {
    let m = midi;
    while (m > topMidi && m - 12 >= 0) m -= 12;
    return m;
  });
  return [...new Set(out)];
}

/** MIDI numbers of a chord stamped on `rootMidi`, root first. */
export function chordTones(rootMidi: number, type: ChordTypeId, topMidi = Infinity): number[] {
  const intervals = CHORD_TYPES.find((c) => c.id === type)?.intervals ?? [0];
  return wrapBelow(
    intervals.map((iv) => rootMidi + iv),
    topMidi,
  );
}

/**
 * The diatonic chord on `rootMidi`: every other note of the scale stacked above it (3 = triad, 4 = seventh).
 * Null when the pitch is not in the scale. `scaleRootPc` is the scale's tonic (0..11), `intervals` its steps.
 */
export function scaleChordTones(
  rootMidi: number,
  scaleRootPc: number,
  intervals: readonly number[],
  size: 3 | 4,
  topMidi = Infinity,
): number[] | null {
  const n = intervals.length;
  const rel = (((rootMidi - scaleRootPc) % 12) + 12) % 12;
  const degree = intervals.indexOf(rel);
  if (degree < 0) return null;
  const tones = Array.from({ length: size }, (_, k) => {
    const j = degree + 2 * k;
    return rootMidi + Math.floor(j / n) * 12 + intervals[j % n] - intervals[degree];
  });
  return wrapBelow(tones, topMidi);
}

/** Label of the chord type whose intervals match these tones (lowest first), or null. */
export function chordTypeLabel(midis: number[]): string | null {
  const sorted = [...midis].sort((a, b) => a - b);
  const steps = sorted.map((m) => m - sorted[0]);
  return CHORD_TYPES.find((c) => c.intervals.length === steps.length && c.intervals.every((iv, i) => iv === steps[i]))?.label ?? null;
}

/**
 * Inverts a root-position chord (lowest tone first): the lowest `inversion` tones move up an octave.
 * If that pushes the top tone above `topMidi`, the whole chord drops by octaves so the voicing stays intact.
 * `inversion` wraps around the number of tones.
 */
export function invertChord(tones: number[], inversion: number, topMidi = Infinity): number[] {
  const n = tones.length;
  const k = n === 0 ? 0 : ((inversion % n) + n) % n;
  if (k === 0) return tones;
  const out = [...tones.slice(k), ...tones.slice(0, k).map((m) => m + 12)];
  let shift = 0;
  while (Math.max(...out) - shift > topMidi && Math.min(...out) - shift - 12 >= 0) shift += 12;
  return out.map((m) => m - shift);
}

export const INVERSION_LABELS = ['Root position', '1st inversion', '2nd inversion', '3rd inversion'] as const;

const ROMAN_DEGREES: Record<string, number> = { i: 0, ii: 1, iii: 2, iv: 3, v: 4, vi: 5, vii: 6 };

export interface ProgressionStep {
  /** 0-based scale degree. */
  degree: number;
  /** A trailing "7" asks for a seventh chord whatever the picker says. */
  seventh: boolean;
  /** Relative length from a "*n" suffix (1-8, default 1): "I*2 V" gives I twice the slice of V. */
  weight: number;
}

/**
 * Parses a chord progression written in Roman numerals ("I vi IV V", "ii7 V7 I") or degree
 * digits ("1 6 4 5"), separated by spaces, commas, dashes or bars. Case is ignored: the
 * quality of each chord comes from the scale, not from the numeral. A "*n" suffix ("I*2", "V7*3")
 * sets the chord's relative length.
 */
export function parseProgression(text: string, scaleSize: number): { steps: ProgressionStep[] } | { error: string } {
  const tokens = text.split(/[\s,|\-–]+/).filter(Boolean);
  if (tokens.length === 0) return { error: 'Type a progression such as I vi IV V' };
  if (tokens.length > STEPS) return { error: `A bar holds at most ${STEPS} chords` };
  const steps: ProgressionStep[] = [];
  for (const token of tokens) {
    const m = /^(vii|vi|iv|v|iii|ii|i|[1-7])(7)?(?:\*(.*))?$/i.exec(token);
    if (!m) return { error: `"${token}" is not a chord degree (use I–VII or 1–7)` };
    const raw = m[1].toLowerCase();
    const degree = /\d/.test(raw) ? Number(raw) - 1 : ROMAN_DEGREES[raw];
    if (degree >= scaleSize) return { error: `"${token}" is outside this ${scaleSize}-note scale` };
    const weight = m[3] === undefined ? 1 : /^\d+$/.test(m[3]) ? Number(m[3]) : 0;
    if (weight < 1 || weight > 8) return { error: `"${token}" needs a whole length from 1 to 8 after * (for example I*2)` };
    steps.push({ degree, seventh: m[2] === '7', weight });
  }
  return { steps };
}

/**
 * Splits `totalSteps` between chords in proportion to their weights. Boundaries are rounded from
 * cumulative weights, so equal weights give round(i * totalSteps / n). Returns null when rounding
 * would leave a chord with no step.
 */
export function progressionSlices(steps: { weight: number }[], totalSteps: number): Array<{ from: number; to: number }> | null {
  const totalWeight = steps.reduce((sum, s) => sum + s.weight, 0);
  let before = 0;
  const slices: Array<{ from: number; to: number }> = [];
  for (const { weight } of steps) {
    const from = Math.round((totalSteps * before) / totalWeight);
    before += weight;
    const to = Math.round((totalSteps * before) / totalWeight);
    if (to - from < 1) return null;
    slices.push({ from, to });
  }
  return slices;
}

/**
 * Cuts slices at bar lines: the roll keeps every note inside one bar, so a chord that spans a
 * bar line becomes one note per bar (struck again at the line). `index` is the slice it came from.
 */
export function splitAtBars(
  slices: Array<{ from: number; to: number }>,
  stepsPerBar: number,
): Array<{ from: number; to: number; index: number }> {
  const out: Array<{ from: number; to: number; index: number }> = [];
  slices.forEach(({ from, to }, index) => {
    let start = from;
    while (start < to) {
      const end = Math.min(to, (Math.floor(start / stepsPerBar) + 1) * stepsPerBar);
      out.push({ from: start, to: end, index });
      start = end;
    }
  });
  return out;
}

/** Lowest MIDI note with pitch class `pc` that is at or above `floorMidi`. */
export function lowestAtOrAbove(pc: number, floorMidi: number): number {
  return floorMidi + ((((pc - floorMidi) % 12) + 12) % 12);
}

/**
 * Builds the diatonic chords of a progression on a tonic (MIDI). Each chord is a triad, or a
 * seventh where the step asks for one or `size` is 4; `inversion` is clamped to what the chord has.
 */
export function progressionChords(
  steps: ProgressionStep[],
  tonicMidi: number,
  scaleRootPc: number,
  intervals: readonly number[],
  size: 3 | 4,
  inversion: number,
  topMidi = Infinity,
): number[][] {
  return steps.map(({ degree, seventh }) => {
    const rootMidi = tonicMidi + intervals[degree];
    const n: 3 | 4 = seventh ? 4 : size;
    const named = scaleChordTones(rootMidi, scaleRootPc, intervals, n) ?? [rootMidi];
    const inv = Math.min(inversion, named.length - 1);
    return inv > 0 ? invertChord(named, inv, topMidi) : (scaleChordTones(rootMidi, scaleRootPc, intervals, n, topMidi) ?? named);
  });
}
