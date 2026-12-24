import { describe, expect, it } from 'vitest';
import { liveSetsIn, matchSample, namesList, sampleMatcher } from './liveFiles';

describe('liveSetsIn', () => {
  it('finds Sets at any depth and ignores Live’s Backup folder', () => {
    expect(liveSetsIn(['Song Project/Song.als', 'Song Project/Backup/Song [2026-12-01 101010].als', 'Song Project/Samples/x.wav', 'Other/B.ALS']))
      .toEqual(['Other/B.ALS', 'Song Project/Song.als']);
  });
  it('finds nothing when the only Set is a backup (RF4)', () => {
    expect(liveSetsIn(['P/Backup/Song.als'])).toEqual([]);
  });
});

describe('matchSample', () => {
  const folder = (files: Array<[string, number]>, setPath = 'Parent/Song Project/Song.als') =>
    ({ setPath, files: files.map(([path, size]) => ({ path, size })) });
  it('resolves the relative path from the Set’s own folder, also when dropped one level up (RF1)', () => {
    const f = folder([['Parent/Song Project/Samples/Imported/kick.wav', 10], ['Parent/kick.wav', 10]]);
    expect(matchSample({ relativePath: 'Samples/Imported/kick.wav', name: 'kick.wav', size: 10 }, f)?.path).toBe('Parent/Song Project/Samples/Imported/kick.wav');
  });
  it('falls back to name and size when the file moved, never to a same-named file of another size', () => {
    const f = folder([['Parent/Song Project/Samples/kick.wav', 99], ['Parent/Song Project/moved/kick.wav', 10]]);
    expect(matchSample({ relativePath: 'Samples/Imported/kick.wav', name: 'kick.wav', size: 10 }, f)?.path).toBe('Parent/Song Project/moved/kick.wav');
    expect(matchSample({ relativePath: 'Samples/Imported/kick.wav', name: 'kick.wav', size: 5 }, f)).toBeUndefined();
  });
  it('lets the relative path decide between two files of the same name and size (RF3)', () => {
    const f = folder([['Parent/Song Project/a/kick.wav', 10], ['Parent/Song Project/b/kick.wav', 10]]);
    expect(matchSample({ relativePath: 'b/kick.wav', name: 'kick.wav', size: 10 }, f)?.path).toBe('Parent/Song Project/b/kick.wav');
  });
  it('matches accented names written decomposed on disk (RF2)', () => {
    const f = folder([['Parent/Song Project/Samples/cafe\u0301.wav', 10]]);
    expect(matchSample({ relativePath: 'Samples/caf\u00e9.wav', name: 'caf\u00e9.wav', size: 10 }, f)).toBeDefined();
  });
  it('folds .. in the relative path, and without a size accepts only a unique name', () => {
    const f = folder([['Parent/Shared/kick.wav', 10]]);
    expect(matchSample({ relativePath: '../Shared/kick.wav', name: 'kick.wav' }, f)?.path).toBe('Parent/Shared/kick.wav');
    const two = folder([['a/kick.wav', 1], ['b/kick.wav', 2]]);
    expect(matchSample({ name: 'kick.wav' }, two)).toBeUndefined();
  });
});

describe('namesList', () => {
  it('shows ten names and counts the rest', () => {
    const names = Array.from({ length: 12 }, (_, i) => `s${i}.wav`);
    expect(namesList(names)).toEqual({ names: names.slice(0, 10).join(', '), more: 2 });
  });
});

describe('sampleMatcher', () => {
  it('matches 2,000 references against 20,000 files in well under a second', () => {
    const files = Array.from({ length: 20000 }, (_, i) => ({ path: `P/Samples/d${i % 50}/s${i}.wav`, size: i }));
    const match = sampleMatcher({ setPath: 'P/Song.als', files });
    const start = performance.now();
    for (let i = 0; i < 2000; i++) expect(match({ relativePath: `Samples/gone/s${i}.wav`, name: `S${i}.WAV`, size: i })?.size).toBe(i);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
