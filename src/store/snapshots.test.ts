import { beforeEach, describe, expect, it } from 'vitest';
import { clearHistory, redo, switchVersion, undo } from './history';
import { isVersion } from './snapshots';
import { useProjectStore } from './useProjectStore';

const s = useProjectStore.getState;
const store = (slot: 'A' | 'B') => s().storeSnapshot(slot, s().project);

beforeEach(() => {
  s().loadPreset('midnight-electro');
  clearHistory();
});

describe('A/B snapshots', () => {
  it('tells which version the Project is, whatever it is called and through a reload', () => {
    store('A');
    expect(isVersion(s().project, s().snapshots.A)).toBe(true);
    expect(isVersion(s().project, s().snapshots.B)).toBe(false);
    s().updateTrackMixer(s().project.tracks[0].id, { gain: 0.123 });
    expect(isVersion(s().project, s().snapshots.A)).toBe(false);
    store('B');
    s().addCustomSample({ kind: 'url', url: 'github:x/y' });

    s().importProject(JSON.parse(JSON.stringify({ ...s().project, id: 'other', name: 'Renamed', snapshots: s().snapshots })));
    expect(isVersion(s().project, s().snapshots.B)).toBe(true);
    expect(isVersion(s().project, s().snapshots.A)).toBe(false);
    // Snapshots stay beside the Project, so files and links do not carry them
    expect(s().project).not.toHaveProperty('snapshots');
  });

  it('switches as one undo step of its own, even right after an edit, and keeps name and samples', () => {
    store('A');
    const { bpm, name } = s().project;
    s().setBpm(bpm + 10);
    s().addCustomSample({ kind: 'url', url: 'github:x/y' });
    const edited = s().project;
    const version = s().structureVersion;
    switchVersion(s().snapshots.A!);
    expect(s().project).toMatchObject({ bpm, name, customSamples: edited.customSamples });
    expect(s().structureVersion).toBe(version + 1);
    // An edit right after the switch does not merge with it either
    s().setBpm(bpm + 20);
    undo();
    expect(s().project.bpm).toBe(bpm);
    undo();
    expect(s().project).toEqual(edited);
    redo();
    expect(isVersion(s().project, s().snapshots.A)).toBe(true);
  });

  it('keeps the loop when switching, unless the version is too short for it', () => {
    store('A');
    s().toggleLoop();
    s().setLoopRange(2, 4);
    const { loopEnabled } = s().project;
    expect(isVersion(s().project, s().snapshots.A)).toBe(true);
    switchVersion(s().snapshots.A!);
    expect(s().project).toMatchObject({ loopEnabled, loopStart: 2, loopEnd: 4 });
    switchVersion({ ...s().project, totalBars: 3, loopStart: 0, loopEnd: 3 });
    expect(s().project).toMatchObject({ loopStart: 0, loopEnd: 3 });
  });

  it('belong to their Project: another one starts without, and going back brings them along', () => {
    store('A');
    const a = s().snapshots.A;
    s().loadPreset('synthwave');
    expect(s().snapshots).toEqual({});
    store('B');
    undo();
    expect(s().snapshots).toEqual({ A: a });
    redo();
    expect(Object.keys(s().snapshots)).toEqual(['B']);
  });

  it('undoing an edit does not touch them', () => {
    s().setBpm(99);
    store('A');
    undo();
    expect(s().snapshots.A?.bpm).toBe(99);
  });

  it('ignores damaged ones', () => {
    s().importProject({ ...s().project, snapshots: { A: { nope: 1 }, B: s().project } as never });
    expect(Object.keys(s().snapshots)).toEqual(['B']);
  });
});
