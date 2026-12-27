import { create } from 'zustand';
import { editBars, type BarEdit, type BarRange } from '../compiler/barEdit';
import { strudelEngine } from '../engine/strudelEngine';
import { commitProject } from './history';
import { makeId, useProjectStore } from './useProjectStore';

/** The bars selected on the ruler. View state: not part of the Project or its history. */
export const useBarRangeStore = create<{ range: BarRange | null }>(() => ({ range: null }));

export const selectBars = (range: BarRange | null) => useBarRangeStore.setState({ range });

/** The selection as far as the Project still has those bars: it may have become shorter since. */
export function barsWithin(range: BarRange | null, totalBars: number): BarRange | null {
  return range && range.from < totalBars ? { from: range.from, to: Math.min(range.to, totalBars) } : null;
}

useProjectStore.subscribe((state, prev) => {
  if (state.openId !== prev.openId) selectBars(null);
});

/** Does one edit on all Tracks, as one undo step. Without a selection it takes the bar at the playhead. */
export function editSelectedBars(edit: BarEdit) {
  const { project, selectedTrackId, selectedClipId, selectClip } = useProjectStore.getState();
  const selected = barsWithin(useBarRangeStore.getState().range, project.totalBars);
  const playhead = Math.floor((project.loopEnabled ? project.loopStart : 0) + strudelEngine.position());
  const bar = Math.max(0, Math.min(project.totalBars - 1, playhead));
  const range = selected ?? { from: bar, to: bar + 1 };
  const next = editBars(project, edit, range, makeId);
  if (!next) return;
  commitProject(next);
  const length = range.to - range.from;
  // The new copy stays selected, so that once more repeats it once more; deleted bars leave nothing to select
  if (edit === 'delete') selectBars(null);
  else if (edit === 'duplicate') selectBars({ from: range.to, to: range.to + length });
  else selectBars(range);
  // A Clip that went with the deleted bars is no longer selected
  const track = next.tracks.find((t) => t.id === selectedTrackId);
  if (selectedClipId && !track?.clips.some((c) => c.id === selectedClipId)) selectClip(selectedTrackId, null);
}
