import { create } from 'zustand';
import { liveParams } from '../engine/liveParams';
import { useProjectStore } from './useProjectStore';

const LIMIT = 100;
/** Edits closer together than this merge into one undo step, so a fader or node drag undoes in one go. */
const COALESCE_MS = 400;

type Step = Pick<ReturnType<typeof useProjectStore.getState>, 'project' | 'openId'>;

let past: Step[] = [];
let future: Step[] = [];
let lastPushAt = 0;
let restoring = false;

export const useHistoryStore = create(() => ({ canUndo: false, canRedo: false }));

const publish = () =>
  useHistoryStore.setState({ canUndo: past.length > 0, canRedo: future.length > 0 });

// Every action in useProjectStore replaces `project` immutably, so one subscription records patcher, timeline and mixer edits alike.
useProjectStore.subscribe((state, prev) => {
  if (restoring || state.project === prev.project) return;
  const now = Date.now();
  if (now - lastPushAt > COALESCE_MS || state.openId !== prev.openId) {
    past.push(prev);
    if (past.length > LIMIT) past.shift();
  }
  lastPushAt = now;
  future = [];
  publish();
});

function restore({ project: target, openId }: Step) {
  const { project: current, openId: currentOpenId, selectedTrackId, selectedClipId, structureVersion } =
    useProjectStore.getState();
  // Custom samples stay out of history: a removed file is already deleted. Going back to another project brings its own.
  const project = openId === currentOpenId ? { ...target, customSamples: current.customSamples } : target;
  const track = project.tracks.find((t) => t.id === selectedTrackId) ?? project.tracks[0];
  const clipExists = track?.clips.some((c) => c.id === selectedClipId);
  restoring = true;
  liveParams.syncFromProject(project);
  useProjectStore.setState({
    project,
    openId,
    selectedTrackId: track?.id ?? '',
    selectedClipId: clipExists ? selectedClipId : null,
    structureVersion: structureVersion + 1,
  });
  restoring = false;
  lastPushAt = 0;
  publish();
}

export function undo() {
  const target = past.pop();
  if (!target) return;
  future.push(useProjectStore.getState());
  restore(target);
}

export function redo() {
  const target = future.pop();
  if (!target) return;
  past.push(useProjectStore.getState());
  restore(target);
}

/** Every project that undo or redo can bring back with its own samples, which steps within the open one do not. */
export const historyProjects = () => {
  const { openId } = useProjectStore.getState();
  return [...past, ...future].filter((step) => step.openId !== openId).map((step) => step.project);
};

/** Test helper. */
export function clearHistory() {
  past = [];
  future = [];
  lastPushAt = 0;
  publish();
}
