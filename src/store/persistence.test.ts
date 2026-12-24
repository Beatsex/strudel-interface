import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clonePreset } from './presets';
import {
  decodeShareCode,
  deleteSavedProject,
  encodeShareCode,
  listSavedProjects,
  readAutosave,
  saveProject,
  writeAutosave,
} from './persistence';

const store = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage;

describe('persistence', () => {
  beforeEach(() => store.clear());

  it('round-trips a song through a share code and drops local file samples', async () => {
    const doc = clonePreset('midnight-electro');
    doc.customSamples = [
      { id: 'a', kind: 'url', url: 'github:x/y' },
      { id: 'b', kind: 'file', name: 'kick', fileName: 'kick.wav' },
    ];
    const code = await encodeShareCode(doc);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    const back = await decodeShareCode(code);
    expect(back).toEqual({ ...doc, customSamples: [doc.customSamples[0]] });
  });

  it('keeps local file samples in saves and autosave, where their audio can be found again', () => {
    const doc = clonePreset('midnight-electro');
    doc.customSamples = [{ id: 'b', kind: 'file', name: 'kick', fileName: 'kick.wav' }];
    expect(saveProject('A', doc)[0].doc.customSamples).toEqual(doc.customSamples);
    writeAutosave(doc);
    expect(readAutosave()?.customSamples).toEqual(doc.customSamples);
  });

  it('rejects garbage share codes', async () => {
    expect(await decodeShareCode('not-a-song')).toBeNull();
    expect(await decodeShareCode(await encodeShareCode({ hello: 1 } as never))).toBeNull();
  });

  it('saves, replaces by name, lists newest first and deletes', () => {
    const doc = clonePreset('midnight-electro');
    saveProject('A', doc);
    saveProject('B', doc);
    saveProject('A', doc);
    expect(listSavedProjects().map((e) => e.name)).toEqual(['A', 'B']);
    expect(listSavedProjects()[0].doc.name).toBe('A');
    expect(deleteSavedProject('A').map((e) => e.name)).toEqual(['B']);
  });

  it('autosave survives a reload and ignores corrupt data', () => {
    expect(readAutosave()).toBeNull();
    const doc = clonePreset('midnight-electro');
    writeAutosave(doc);
    expect(readAutosave()?.id).toBe(doc.id);
    store.set('patchcycle.autosave', '{broken');
    expect(readAutosave()).toBeNull();
  });

  it('autosave reports whether the browser stored the project', () => {
    const doc = clonePreset('midnight-electro');
    expect(writeAutosave(doc)).toBe(true);
    const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(writeAutosave(doc)).toBe(false);
    full.mockRestore();
    expect(writeAutosave(doc)).toBe(true);
  });
});
