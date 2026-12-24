import { create } from 'zustand';
import { placeTake, recordSlots, type LiveTake, type PlacedTake } from '../compiler/recordLive';
import { strudelEngine } from '../engine/strudelEngine';
import type { ProjectDocument } from '../types/project';
import { commitProject, undo } from './history';
import { useLiveStore } from './useLiveStore';
import { makeId, useProjectStore } from './useProjectStore';

/** A press this close to a bar line, in bars, means the line. */
const TOLERANCE = 0.1;

interface Finished {
  /** Null when there was nothing to hear. */
  bars: [number, number] | null;
  /** Set when Clips were in the way and the recording went behind them: how to put it where it was heard. */
  instead: { bars: [number, number]; recorded: ProjectDocument; project: ProjectDocument } | null;
}

interface RecordState {
  /** `armed` waits for Play. */
  status: 'off' | 'armed' | 'recording';
  finished: Finished | null;
}

export const useRecordStore = create<RecordState>(() => ({ status: 'off', finished: null }));

let take: LiveTake | null = null;
/** The bar of the Arrangement where the take began. */
let at = 0;
let openId = 0;

function begin() {
  const { project, openId: open } = useProjectStore.getState();
  const windowStart = project.loopEnabled ? project.loopStart : 0;
  const windowLength = (project.loopEnabled ? project.loopEnd : project.totalBars) - windowStart;
  at = windowStart + (Math.floor(strudelEngine.position() + TOLERANCE) % windowLength);
  openId = open;
  take = recordSlots({ start: Math.floor(strudelEngine.nowCycle() + TOLERANCE), tracks: {} }, useLiveStore.getState().slots);
  useRecordStore.setState({ status: 'recording', finished: null });
}

function commit({ project, bars }: PlacedTake) {
  commitProject(project);
  return { bars, recorded: useProjectStore.getState().project };
}

function finish(cycle: number) {
  const done = take;
  take = null;
  useRecordStore.setState({ status: 'off' });
  const state = useProjectStore.getState();
  // Another project was opened meanwhile: the launched Clips are not in this one
  if (!done || state.openId !== openId) return;
  const options = { end: Math.max(done.start + 1, Math.ceil(cycle - TOLERANCE)), at, makeId };
  const placed = placeTake(state.project, done, { ...options, replace: false });
  if (!placed) return useRecordStore.setState({ finished: { bars: null, instead: null } });
  const inPlace = placed.bars[0] === at ? null : placeTake(state.project, done, { ...options, replace: true });
  const { bars, recorded } = commit(placed);
  useRecordStore.setState({ finished: { bars, instead: inPlace && { ...inPlace, recorded } } });
}

/** The Record button: starts at once while playing and with Play otherwise; pressed again, it ends the recording. */
export function toggleRecording(isPlaying: boolean) {
  const { status } = useRecordStore.getState();
  if (status === 'recording') return finish(strudelEngine.nowCycle());
  if (status === 'armed') return useRecordStore.setState({ status: 'off' });
  useLiveStore.getState().setEnabled(true);
  if (isPlaying) begin();
  else useRecordStore.setState({ status: 'armed', finished: null });
}

/** Puts the last recording where it was heard, in place of the Clips there. Still one undo step. */
export function replaceWithRecording() {
  const instead = useRecordStore.getState().finished?.instead;
  if (!instead || useProjectStore.getState().project !== instead.recorded) return;
  undo();
  const { bars } = commit(instead);
  useRecordStore.setState({ finished: { bars, instead: null } });
}

strudelEngine.subscribeStatus(({ isPlaying }) => {
  if (isPlaying && useRecordStore.getState().status === 'armed') begin();
});
// Stop, or a jump, after which bars no longer follow each other
strudelEngine.subscribeBreak((cycle) => {
  if (take) finish(cycle);
});
useLiveStore.subscribe(({ enabled, slots }) => {
  if (take && !enabled) finish(strudelEngine.nowCycle());
  else if (take) take = recordSlots(take, slots);
  else if (!enabled && useRecordStore.getState().status === 'armed') useRecordStore.setState({ status: 'off' });
});
