import { CHORD_TYPES, type ChordTypeId } from './rollMath';

export type ChordPrefsType = ChordTypeId | 'scale3' | 'scale4';

export interface ChordPrefs {
  chordType: ChordPrefsType;
  inversion: number;
  progressionText: string;
  /** MIDI number of the progression's tonic, or null for "lowest octave". */
  progressionTonic: number | null;
}

export const CHORD_PREFS_KEY = 'patchcycle.chordTool.v1';
const MAX_PROGRESSION_CHARS = 120;

export const DEFAULT_CHORD_PREFS: ChordPrefs = {
  chordType: 'maj',
  inversion: 0,
  progressionText: 'I V vi IV',
  progressionTonic: null,
};

const VALID_CHORD_TYPES: readonly string[] = [...CHORD_TYPES.map((c) => c.id), 'scale3', 'scale4'];

function readRaw(storage?: Pick<Storage, 'getItem'>): unknown {
  try {
    const raw = (storage ?? localStorage).getItem(CHORD_PREFS_KEY);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/** Reads the saved Chord-tool settings; every missing or invalid field falls back to its default. */
export function loadChordPrefs(storage?: Pick<Storage, 'getItem'>): ChordPrefs {
  const data = readRaw(storage);
  const d = DEFAULT_CHORD_PREFS;
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ...d };
  const o = data as Record<string, unknown>;
  return {
    chordType: typeof o.chordType === 'string' && VALID_CHORD_TYPES.includes(o.chordType) ? (o.chordType as ChordPrefsType) : d.chordType,
    inversion: Number.isInteger(o.inversion) && (o.inversion as number) >= 0 && (o.inversion as number) <= 3 ? (o.inversion as number) : d.inversion,
    progressionText: typeof o.progressionText === 'string' ? o.progressionText.slice(0, MAX_PROGRESSION_CHARS) : d.progressionText,
    progressionTonic: Number.isInteger(o.progressionTonic) ? (o.progressionTonic as number) : d.progressionTonic,
  };
}

/** Persists the Chord-tool settings; storage failures (quota, private mode) are ignored. */
export function saveChordPrefs(prefs: ChordPrefs, storage?: Pick<Storage, 'setItem'>): void {
  try {
    (storage ?? localStorage).setItem(CHORD_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Settings simply won't persist
  }
}
