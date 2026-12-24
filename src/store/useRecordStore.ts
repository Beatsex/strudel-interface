import { create } from 'zustand';
import { placeTake, recordSlots, type LiveTake, type PlacedTake } from '../compiler/recordLive';
import { strudelEngine } from '../engine/strudelEngine';
import type { ProjectDocument } from '../types/project';
import { commitProject, commitToLeft, undo } from './history';
import { useLiveStore } from './useLiveStore';
import { makeId, useProjectStore } from './useProjectStore';

/** A press this close to a bar line, in bars, means the line. */
const TOLERANCE = 0.1;

interface Finished {
  /** Null when there was nothing to hear. */
  bars: [number, number] | null;
  /** Set when Clips were in the way and the recording went behind them: the version with it where it was heard. */
  inPlace?: PlacedTake & { recorded: ProjectDocument };
  /** Another project was opened meanwhile; the recording is in the one before. */
  leftProject?: boolean;
}

interface RecordState {
  /** `armed` waits for Play. */
  status: 'off' | 'armed' | 'recording';
  finished: Finished | null;
}

export const useRecordStore = create<RecordState>(() => ({ status: 'off', finished: null }));

/** What is being recorded, and the bar of the Arrangement where it began. */
let running: { take: LiveTake; startBar: number } | null = null;
/** The loop has moved, so the next Play starts at its beginning. */
let rewind = false;

function begin() {
  const { project } = useProjectStore.getState();
  const windowStart = project.loopEnabled ? project.loopStart : 0;
  const windowLength = (project.loopEnabled ? project.loopEnd : project.totalBars) - windowStart;
  const start = Math.floor(strudelEngine.nowCycle() + TOLERANCE);
  running = {
    take: recordSlots({ start, tracks: {} }, useLiveStore.getState().slots, project),
    startBar: windowStart + (Math.floor(strudelEngine.position() + TOLERANCE) % windowLength),
  };
  useRecordStore.setState({ status: 'recording', finished: null });
}

/** Ends the recording at `cycle` and returns it placed in `project`, both ways; null when nothing was heard. */
function endTake(project: ProjectDocument, cycle: number) {
  const { take, startBar } = running!;
  running = null;
  useRecordStore.setState({ status: 'off' });
  const options = { end: Math.max(take.start + 1, Math.ceil(cycle - TOLERANCE)), at: startBar, makeId };
  const placed = placeTake(project, take, { ...options, replace: false });
  return placed && { placed, inPlace: placed.bars[0] === startBar ? null : placeTake(project, take, { ...options, replace: true }) };
}

function finish(cycle: number) {
  const result = endTake(useProjectStore.getState().project, cycle);
  if (!result) return useRecordStore.setState({ finished: { bars: null } });
  commitProject(result.placed.project);
  rewind = true;
  const recorded = useProjectStore.getState().project;
  useRecordStore.setState({ finished: { bars: result.placed.bars, inPlace: result.inPlace ? { ...result.inPlace, recorded } : undefined } });
}

/** The Record button: starts at once while playing and with Play otherwise; pressed again, it ends the recording. */
export function toggleRecording(isPlaying: boolean) {
  const { status } = useRecordStore.getState();
  if (status === 'recording') finish(strudelEngine.nowCycle());
  else if (status === 'armed') useRecordStore.setState({ status: 'off' });
  else if (isPlaying) begin();
  else useRecordStore.setState({ status: 'armed', finished: null });
}

/** Puts the last recording where it was heard, in place of the Clips there. Still one undo step. */
export function replaceWithRecording() {
  const inPlace = useRecordStore.getState().finished?.inPlace;
  if (!inPlace || useProjectStore.getState().project !== inPlace.recorded) return;
  undo();
  commitProject(inPlace.project);
  strudelEngine.seek(0);
  useRecordStore.setState({ finished: { bars: inPlace.bars } });
}

strudelEngine.subscribeStatus(({ isPlaying }) => {
  if (isPlaying && useRecordStore.getState().status === 'armed') begin();
  if (!isPlaying && rewind) {
    rewind = false;
    strudelEngine.seek(0);
  }
});
// Stop, or a jump, after which bars no longer follow each other
strudelEngine.subscribeBreak((cycle) => {
  if (running) finish(cycle);
});
useLiveStore.subscribe(({ enabled, slots }) => {
  if (running && !enabled) finish(strudelEngine.nowCycle());
  else if (running) running.take = recordSlots(running.take, slots, useProjectStore.getState().project);
  else if (!enabled && useRecordStore.getState().status === 'armed') useRecordStore.setState({ status: 'off' });
});
useProjectStore.subscribe((state, prev) => {
  if (!running || state.openId === prev.openId) return;
  const result = endTake(prev.project, strudelEngine.nowCycle());
  if (!result) return;
  commitToLeft(prev.project, result.placed.project);
  useRecordStore.setState({ finished: { bars: null, leftProject: true } });
});
