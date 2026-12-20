import { describe, expect, it } from 'vitest';
import { CHORD_PREFS_KEY, loadChordPrefs, saveChordPrefs, type ChordPrefs } from './chordPrefs';

const DEFAULTS: ChordPrefs = { chordType: 'maj', inversion: 0, progressionText: 'I V vi IV', progressionTonic: null };

function fakeStorage(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(CHORD_PREFS_KEY, initial);
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

const throwing = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('quota');
  },
};

describe('chordPrefs', () => {
  it('returns defaults when nothing is stored', () => {
    expect(loadChordPrefs(fakeStorage())).toEqual(DEFAULTS);
  });

  it('round-trips saved settings', () => {
    const s = fakeStorage();
    const prefs: ChordPrefs = { chordType: 'scale4', inversion: 2, progressionText: 'ii7 V7 I', progressionTonic: 48 };
    saveChordPrefs(prefs, s);
    expect(s.data.has(CHORD_PREFS_KEY)).toBe(true);
    expect(loadChordPrefs(s)).toEqual(prefs);
  });

  it('accepts every chord type id plus the scale chords', () => {
    for (const chordType of ['maj', 'm7b5', '5', 'scale3', 'scale4'] as const) {
      expect(loadChordPrefs(fakeStorage(JSON.stringify({ chordType }))).chordType).toBe(chordType);
    }
  });

  it.each(['not json', '{', '', 'null', '42', '"str"', '[]'])('falls back to defaults on garbage %j', (raw) => {
    expect(loadChordPrefs(fakeStorage(raw))).toEqual(DEFAULTS);
  });

  it('falls back per field, keeping the valid ones', () => {
    const raw = JSON.stringify({ chordType: 'bogus', inversion: 2, progressionText: 'vi IV', progressionTonic: 60 });
    expect(loadChordPrefs(fakeStorage(raw))).toEqual({ ...DEFAULTS, inversion: 2, progressionText: 'vi IV', progressionTonic: 60 });
    const raw2 = JSON.stringify({ chordType: 'min', inversion: 4, progressionText: 7, progressionTonic: 60.5 });
    expect(loadChordPrefs(fakeStorage(raw2))).toEqual({ ...DEFAULTS, chordType: 'min' });
  });

  it('rejects out-of-range or non-integer inversion and non-integer tonic', () => {
    for (const inversion of [-1, 4, 1.5, '1', null]) {
      expect(loadChordPrefs(fakeStorage(JSON.stringify({ inversion }))).inversion).toBe(0);
    }
    for (const progressionTonic of ['60', 60.5, true]) {
      expect(loadChordPrefs(fakeStorage(JSON.stringify({ progressionTonic }))).progressionTonic).toBeNull();
    }
    expect(loadChordPrefs(fakeStorage(JSON.stringify({ progressionTonic: null }))).progressionTonic).toBeNull();
  });

  it('caps progressionText at 120 characters', () => {
    const long = 'I '.repeat(200);
    expect(loadChordPrefs(fakeStorage(JSON.stringify({ progressionText: long }))).progressionText).toHaveLength(120);
  });

  it('survives storage that throws', () => {
    expect(loadChordPrefs(throwing)).toEqual(DEFAULTS);
    expect(() => saveChordPrefs(DEFAULTS, throwing)).not.toThrow();
  });
});
