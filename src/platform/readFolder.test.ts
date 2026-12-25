import { describe, expect, it } from 'vitest';
import { foldersFromDrop } from './readFolder';

const file = (name: string, fullPath: string, size: number) => ({
  isFile: true, isDirectory: false, name, fullPath,
  file: (ok: (f: unknown) => void) => ok({ size }),
});
const dir = (name: string, fullPath: string, ...batches: unknown[][]) => ({
  isFile: false, isDirectory: true, name, fullPath,
  createReader: () => {
    const left = [...batches];
    return { readEntries: (ok: (e: unknown[]) => void) => ok(left.shift() ?? []) };
  },
});
const drop = (...entries: unknown[]) =>
  ({ items: entries.map((e) => ({ webkitGetAsEntry: () => e })) }) as unknown as DataTransfer;

describe('foldersFromDrop', () => {
  it('walks a dropped folder into relative paths, including more than one readEntries batch', async () => {
    const root = dir('Song Project', '/Song Project',
      [file('Song.als', '/Song Project/Song.als', 5)],
      [dir('Samples', '/Song Project/Samples', [file('kick.wav', '/Song Project/Samples/kick.wav', 3)])]);
    const [walk] = foldersFromDrop(drop(root))!;
    expect((await walk).map((f) => [f.path, f.size])).toEqual([['Song Project/Samples/kick.wav', 3], ['Song Project/Song.als', 5]]);
  });
  it('normalises paths to NFC', async () => {
    const root = dir('P', '/P', [file('e\u0301.wav', '/P/e\u0301.wav', 1)]);
    const [walk] = foldersFromDrop(drop(root))!;
    expect((await walk)[0].path).toBe('P/\u00e9.wav');
  });
  it('returns null when only files were dropped', () => {
    expect(foldersFromDrop(drop(file('a.wav', '/a.wav', 1)))).toBeNull();
  });
});
