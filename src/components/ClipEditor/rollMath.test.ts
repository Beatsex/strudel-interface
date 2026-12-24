import { describe, expect, it } from 'vitest';
import type { MelodicNote, TimelineClip, Track } from '../../types/project';
import {
  CHORD_TYPES,
  clearBar,
  chordTones,
  chordTypeLabel,
  ghostNotesFor,
  invertChord,
  lowestAtOrAbove,
  parseProgression,
  progressionChords,
  progressionSlices,
  rampVelocities,
  scaleChordTones,
  splitAtBars,
} from './rollMath';

const clip = (id: string, startBar: number, lengthBars: number, notes: Array<[string, number, number]>, bars: 1 | 2 | 4 = 1): TimelineClip => ({
  id,
  name: id,
  startBar,
  lengthBars,
  mode: 'grid',
  patternOverride: '',
  rawCode: '',
  grid: { kind: 'melodic', bars, stepsPerBar: 16, drumLanes: [], notes: notes.map(([pitch, step, length], i) => ({ id: `n${i}`, pitch, step, length })) },
});
const track = (id: string, color: string, clips: TimelineClip[]) => ({ id, color, clips }) as unknown as Track;

describe('ghostNotesFor', () => {
  const active = clip('a', 2, 4, [], 4);
  it('skips the active track and shows overlapping clips in local steps', () => {
    const tracks = [
      track('t1', 'red', [active]),
      track('t2', 'blue', [clip('b', 0, 8, [['c3', 0, 4], ['g3', 20, 2]], 2)]),
    ];
    // active bar 0 = timeline bar 2 -> clip b (2 bars loop) bar 0 -> steps 0..15
    expect(ghostNotesFor(tracks, 't1', active, 0).map((g) => [g.pitch, g.step, g.color])).toEqual([['c3', 0, 'blue']]);
    // active bar 1 = timeline bar 3 -> clip b bar 1 -> steps 16..31 -> local 4
    expect(ghostNotesFor(tracks, 't1', active, 1).map((g) => [g.pitch, g.step])).toEqual([['g3', 4]]);
    // Clips that begin on their 2nd bar: timeline bar 2 is bar 1 of both
    const late = tracks.map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, offsetBars: 1 })) }));
    expect(ghostNotesFor(late, 't1', { ...active, offsetBars: 1 }, 1).map((g) => g.pitch)).toEqual(['g3']);
  });
  it('collects over every timeline bar a looping 1-bar clip plays on, without repeats', () => {
    const loopy = clip('loopy', 1, 4, []); // 1-bar grid over bars 1..4
    const tracks = [track('t2', 'blue', [clip('late', 3, 2, [['c3', 0, 1]])])];
    expect(ghostNotesFor(tracks, 't1', loopy, 0).map((g) => g.pitch)).toEqual(['c3']);
    expect(ghostNotesFor(tracks, 't1', clip('early', 0, 2, []), 0)).toEqual([]);
  });
  it('ignores clips that do not cover the bar and clamps length to the bar end', () => {
    const tracks = [track('t2', 'blue', [clip('late', 6, 2, [['c3', 0, 1]]), clip('long', 0, 8, [['e3', 14, 6]])])];
    expect(ghostNotesFor(tracks, 't1', active, 0)).toEqual([expect.objectContaining({ pitch: 'e3', step: 14, length: 2 })]);
  });
});

describe('rampVelocities', () => {
  it('interpolates both directions, ends included', () => {
    expect([...rampVelocities(2, 0.2, 6, 1)]).toEqual([[2, 0.2], [3, 0.4], [4, 0.6], [5, 0.8], [6, 1]]);
    expect([...rampVelocities(6, 1, 4, 0.5)]).toEqual([[6, 1], [5, 0.75], [4, 0.5]]);
    expect([...rampVelocities(3, 0.3, 3, 0.9)]).toEqual([[3, 0.9]]);
  });
});

describe('chordTones', () => {
  it('stamps the intervals on the root, root first', () => {
    expect(chordTones(48, 'maj')).toEqual([48, 52, 55]);
    expect(chordTones(48, 'min7')).toEqual([48, 51, 55, 58]);
    expect(chordTones(48, '5')).toEqual([48, 55]);
    expect(CHORD_TYPES.every((c) => c.intervals[0] === 0)).toBe(true);
  });
  it('drops tones above the top row down an octave and never duplicates a pitch', () => {
    // root B (59) with the roll ending at 59: the third and fifth wrap below
    expect(chordTones(59, 'maj', 59)).toEqual([59, 51, 54]);
    expect(new Set(chordTones(59, 'maj7', 59)).size).toBe(4);
  });
});

describe('scaleChordTones', () => {
  const major = [0, 2, 4, 5, 7, 9, 11];
  const minor = [0, 2, 3, 5, 7, 8, 10];
  it('stacks scale thirds: the diatonic triads of C major', () => {
    // I ii iii IV V vi vii°
    const roots = [60, 62, 64, 65, 67, 69, 71];
    const labels = roots.map((r) => chordTypeLabel(scaleChordTones(r, 0, major, 3)!));
    expect(labels).toEqual(['Major', 'Minor', 'Minor', 'Major', 'Major', 'Minor', 'Diminished']);
    expect(scaleChordTones(62, 0, major, 3)).toEqual([62, 65, 69]);
  });
  it('builds sevenths and wraps past the octave', () => {
    expect(scaleChordTones(67, 0, major, 4)).toEqual([67, 71, 74, 77]);
    expect(chordTypeLabel(scaleChordTones(67, 0, major, 4)!)).toBe('Dominant 7');
    expect(chordTypeLabel(scaleChordTones(71, 0, major, 4)!)).toBe('Half-diminished');
    expect(chordTypeLabel(scaleChordTones(60, 0, major, 4)!)).toBe('Major 7');
  });
  it('follows the mode and the tonic: A minor, and the same notes as C major from A', () => {
    expect(scaleChordTones(69, 9, minor, 3)).toEqual([69, 72, 76]); // Am
    expect(scaleChordTones(67, 9, minor, 3)).toEqual([67, 71, 74]); // VII = G major
    expect(chordTypeLabel(scaleChordTones(67, 9, minor, 3)!)).toBe('Major');
  });
  it('is null for a pitch outside the scale and wraps tones above the top row', () => {
    expect(scaleChordTones(61, 0, major, 3)).toBeNull();
    expect(scaleChordTones(71, 0, major, 3, 71)).toEqual([71, 62, 65]);
  });
  it('chordTypeLabel is null for a stack it does not know', () => {
    expect(chordTypeLabel([60, 61, 62])).toBeNull();
  });
});

describe('invertChord', () => {
  const cMajor = [60, 64, 67];
  it('moves the lowest tones up an octave', () => {
    expect(invertChord(cMajor, 0)).toEqual([60, 64, 67]);
    expect(invertChord(cMajor, 1)).toEqual([64, 67, 72]); // E G C
    expect(invertChord(cMajor, 2)).toEqual([67, 72, 76]); // G C E
    expect(invertChord([60, 64, 67, 70], 3)).toEqual([70, 72, 76, 79]); // C7, 3rd inversion
  });
  it('wraps the inversion number around the number of tones', () => {
    expect(invertChord(cMajor, 3)).toEqual(cMajor);
    expect(invertChord(cMajor, 4)).toEqual(invertChord(cMajor, 1));
  });
  it('drops the whole chord, not single tones, to stay under the top row', () => {
    // B diminished triad 1st inversion would reach 71 + 12 = 83 > top; the shape is kept
    expect(invertChord([59, 62, 65], 1, 65)).toEqual([62, 65, 71].map((m) => m - 12));
    const out = invertChord([60, 64, 67], 2, 70);
    expect(out).toEqual([55, 60, 64]);
    expect(out.map((m, i) => (i ? m - out[i - 1] : 0))).toEqual([0, 5, 4]);
  });
  it('never shifts below MIDI 0', () => {
    expect(Math.min(...invertChord([2, 6, 9], 2, 5))).toBeGreaterThanOrEqual(0);
  });
});

describe('chord progressions', () => {
  const major = [0, 2, 4, 5, 7, 9, 11];
  it('parses roman numerals and digits, ignoring case and separators', () => {
    expect(parseProgression('I vi IV V', 7)).toEqual({
      steps: [0, 5, 3, 4].map((degree) => ({ degree, seventh: false, weight: 1 })),
    });
    expect(parseProgression('ii7, V7 - I', 7)).toEqual({
      steps: [
        { degree: 1, seventh: true, weight: 1 },
        { degree: 4, seventh: true, weight: 1 },
        { degree: 0, seventh: false, weight: 1 },
      ],
    });
    expect(parseProgression('1 6 4 5', 7)).toEqual(parseProgression('i vi iv v', 7));
  });
  it('reads a *n suffix as a relative chord length', () => {
    expect(parseProgression('vi*3 V7*2 I', 7)).toEqual({
      steps: [
        { degree: 5, seventh: false, weight: 3 },
        { degree: 4, seventh: true, weight: 2 },
        { degree: 0, seventh: false, weight: 1 },
      ],
    });
    expect(parseProgression('I*8', 7)).toEqual({ steps: [{ degree: 0, seventh: false, weight: 8 }] });
  });
  it('rejects lengths outside 1-8 and names the token', () => {
    for (const bad of ['I*0', 'V*9', 'vi*1.5', 'I*']) {
      const result = parseProgression(`IV ${bad}`, 7);
      expect(result).toHaveProperty('error');
      expect((result as { error: string }).error).toContain(`"${bad}"`);
    }
  });
  it('rejects unknown tokens, empty input, too many chords and degrees outside the scale', () => {
    expect(parseProgression('I bVII', 7)).toHaveProperty('error');
    expect(parseProgression('   ', 7)).toHaveProperty('error');
    expect(parseProgression(Array(17).fill('I').join(' '), 7)).toHaveProperty('error');
    expect(parseProgression('I VI', 5)).toHaveProperty('error');
  });
  it('slices a bar by cumulative weight, matching equal slices when weights are equal', () => {
    const w = (...weights: number[]) => weights.map((weight) => ({ weight }));
    expect(progressionSlices(w(1, 1, 1), 16)).toEqual([
      { from: 0, to: 5 },
      { from: 5, to: 11 },
      { from: 11, to: 16 },
    ]);
    expect(progressionSlices(w(1, 1, 1, 1), 16)).toEqual([
      { from: 0, to: 4 },
      { from: 4, to: 8 },
      { from: 8, to: 12 },
      { from: 12, to: 16 },
    ]);
    expect(progressionSlices(w(2, 1, 1), 16)).toEqual([
      { from: 0, to: 8 },
      { from: 8, to: 12 },
      { from: 12, to: 16 },
    ]);
  });
  it('returns null when a weighted slice would get no step', () => {
    expect(progressionSlices(Array(17).fill({ weight: 1 }), 16)).toBeNull();
    expect(progressionSlices([{ weight: 1 }, ...Array(15).fill({ weight: 8 })], 16)).toBeNull();
  });
  it('stacks diatonic chords on the tonic', () => {
    const parsed = parseProgression('I V vi IV', 7);
    if ('error' in parsed) throw new Error(parsed.error);
    expect(progressionChords(parsed.steps, 48, 0, major, 3, 0)).toEqual([
      [48, 52, 55],
      [55, 59, 62],
      [57, 60, 64],
      [53, 57, 60],
    ]);
  });
  it('makes sevenths on request and applies the inversion, clamped per chord', () => {
    const parsed = parseProgression('ii7 V', 7);
    if ('error' in parsed) throw new Error(parsed.error);
    const [ii, v] = progressionChords(parsed.steps, 48, 0, major, 3, 1);
    expect(ii).toEqual([53, 57, 60, 62]); // D3 F3 A3 C4 with the D moved up an octave
    expect(v).toEqual([59, 62, 67]);
  });
  it('keeps every tone under the top row', () => {
    const parsed = parseProgression('I IV V', 7);
    if ('error' in parsed) throw new Error(parsed.error);
    const chords = progressionChords(parsed.steps, 48, 0, major, 4, 0, 59);
    expect(Math.max(...chords.flat())).toBeLessThanOrEqual(59);
  });
  it('finds the lowest tonic at or above a floor', () => {
    expect(lowestAtOrAbove(0, 36)).toBe(36);
    expect(lowestAtOrAbove(0, 37)).toBe(48);
    expect(lowestAtOrAbove(9, 40)).toBe(45);
  });
});

describe('clearBar', () => {
  const note = (id: string, step: number, length: number): MelodicNote => ({ id, pitch: 'c3', step, length });
  // Bar 2 of a 16-step grid: steps 16..31
  const clear = (notes: MelodicNote[]) => clearBar(notes, 16, 16);

  it('keeps notes that end before the bar and notes that start after it', () => {
    const before = note('a', 4, 4);
    const touching = note('b', 12, 4);
    const after = note('c', 32, 2);
    expect(clear([before, touching, after])).toEqual([before, touching, after]);
  });

  it('removes notes that start inside the bar, including the first and last step', () => {
    expect(clear([note('a', 16, 2), note('b', 20, 1), note('c', 31, 1)])).toEqual([]);
  });

  it('shortens a note that starts before the bar and runs into it', () => {
    const [out] = clear([note('a', 14, 6)]);
    expect(out).toMatchObject({ id: 'a', step: 14, length: 2 });
  });

  it('shortens a straddling note that also runs past the bar end', () => {
    const [out] = clear([note('a', 10, 30)]);
    expect(out).toMatchObject({ step: 10, length: 6 });
  });

  it('does not mutate its input and keeps the order of what remains', () => {
    const straddle = note('a', 14, 6);
    const input = [note('x', 0, 1), straddle, note('y', 18, 1), note('z', 40, 1)];
    const out = clear(input);
    expect(straddle.length).toBe(6);
    expect(out.map((n) => n.id)).toEqual(['x', 'a', 'z']);
  });
});

describe('splitAtBars', () => {
  it('leaves slices inside one bar alone', () => {
    expect(splitAtBars([{ from: 0, to: 8 }, { from: 8, to: 16 }], 16)).toEqual([
      { from: 0, to: 8, index: 0 },
      { from: 8, to: 16, index: 1 },
    ]);
  });
  it('cuts a slice at every bar line it crosses and remembers its chord', () => {
    expect(splitAtBars([{ from: 0, to: 24 }, { from: 24, to: 48 }], 16)).toEqual([
      { from: 0, to: 16, index: 0 },
      { from: 16, to: 24, index: 0 },
      { from: 24, to: 32, index: 1 },
      { from: 32, to: 48, index: 1 },
    ]);
  });
});
