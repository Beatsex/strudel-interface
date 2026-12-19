import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useProjectStore } from './useProjectStore';
import { clearHistory, redo, undo, useHistoryStore } from './history';

const s = () => useProjectStore.getState();

describe('undo/redo history', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    s().loadPreset('midnight-electro');
    clearHistory();
    vi.advanceTimersByTime(1000);
  });

  it('undoes and redoes a mixer edit, a clip add and a node add', () => {
    const track = s().project.tracks[0];
    const before = s().project;
    s().updateTrackMixer(track.id, { gain: 0.123 });
    vi.advanceTimersByTime(1000);
    s().addClip(track.id, 40);
    vi.advanceTimersByTime(1000);
    s().addNode(track.id, track.nodes[0].type);
    const after = s().project;

    undo(); undo(); undo();
    expect(s().project.tracks).toEqual(before.tracks);
    expect(useHistoryStore.getState()).toEqual({ canUndo: false, canRedo: true });

    redo(); redo(); redo();
    expect(s().project.tracks).toEqual(after.tracks);
    expect(useHistoryStore.getState().canRedo).toBe(false);
  });

  it('merges a rapid drag into one step and bumps structureVersion on undo', () => {
    const track = s().project.tracks[0];
    const before = s().project.tracks;
    for (let i = 0; i < 20; i++) {
      s().updateTrackMixer(track.id, { gain: i / 20 });
      vi.advanceTimersByTime(16);
    }
    const v = s().structureVersion;
    undo();
    expect(s().project.tracks).toEqual(before);
    expect(s().structureVersion).toBe(v + 1);
  });

  it('drops redo after a new edit and fixes selection of a restored-away track', () => {
    s().addTrack('synth');
    const newId = s().project.tracks.at(-1)!.id;
    s().selectTrack(newId);
    undo();
    expect(s().project.tracks.some((t) => t.id === newId)).toBe(false);
    expect(s().selectedTrackId).toBe(s().project.tracks[0].id);
    vi.advanceTimersByTime(1000);
    s().setBpm(99);
    expect(useHistoryStore.getState().canRedo).toBe(false);
  });
});
