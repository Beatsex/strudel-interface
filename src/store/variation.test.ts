import { beforeEach, expect, it } from 'vitest';
import { compileProject } from '../compiler/compileProject';
import { varyGrid } from '../compiler/variations';
import { createDefaultGrid } from '../types/project';
import { clearHistory, undo, useHistoryStore } from './history';
import { makeId, useProjectStore } from './useProjectStore';
import { withVariation, type VariationPreview } from './useVariationStore';

const store = useProjectStore.getState;

beforeEach(() => {
  store().newEmptyProject();
  store().addTrack('drums');
  clearHistory();
});

function setup(): VariationPreview {
  const track = store().project.tracks[0];
  store().addClip(track.id, 0, 4);
  const clip = store().project.tracks[0].clips[0];
  const grid = createDefaultGrid('drums');
  const base = { ...grid, drumLanes: grid.drumLanes.map((l) => ({ ...l, steps: [0, 4] })) };
  store().updateClip(track.id, clip.id, { mode: 'grid', grid: base });
  clearHistory();
  return { trackId: track.id, clipId: clip.id, kind: 'reversed', base, grid: varyGrid(base, 'reversed', makeId) };
}

it('a variation is heard without touching the Project, and keeping it is one undo step', () => {
  const preview = setup();
  const before = store().project;
  const heard = compileProject(withVariation(before, preview)).cleanCode;
  expect(heard).not.toBe(compileProject(before).cleanCode);
  expect(store().project).toBe(before);
  expect(useHistoryStore.getState().canUndo).toBe(false);

  store().updateClipGrid(preview.trackId, preview.clipId, () => preview.grid);
  expect(compileProject(store().project).cleanCode).toBe(heard);
  expect(store().project.tracks[0].clips[0]).toMatchObject({ mode: 'grid', lengthBars: 4 });
  // The Grid it was made from has gone, so it no longer applies
  expect(withVariation(store().project, preview)).toBe(store().project);
  undo();
  expect(store().project.tracks).toEqual(before.tracks);
  expect(useHistoryStore.getState().canUndo).toBe(false);
});
