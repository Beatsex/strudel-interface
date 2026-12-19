import { create } from 'zustand';
import { liveParams } from '../engine/liveParams';
import type { ProjectDocument } from '../types/project';
import { useProjectStore } from './useProjectStore';

const LIMIT = 100;
/** Edits closer together than this merge into one undo step, so a fader or node drag undoes in one go. */
const COALESCE_MS = 400;

let past: ProjectDocument[] = [];
let future: ProjectDocument[] = [];
let lastPushAt = 0;
let restoring = false;

export const useHistoryStore = create(() => ({ canUndo: false, canRedo: false }));

const publish = () =>
  useHistoryStore.setState({ canUndo: past.length > 0, canRedo: future.length > 0 });

// Every action in useProjectStore replaces `project` immutably, so one subscription records patcher, timeline and mixer edits alike.
useProjectStore.subscribe((state, prev) => {
  if (restoring || state.project === prev.project) return;
  const now = Date.now();
  if (now - lastPushAt > COALESCE_MS) {
    past.push(prev.project);
    if (past.length > LIMIT) past.shift();
  }
  lastPushAt = now;
  future = [];
  publish();
});

function restore(target: ProjectDocument) {
  const { project: current, selectedTrackId, selectedClipId, structureVersion } =
    useProjectStore.getState();
  // Custom samples stay out of history: a removed file sample's blob URL is already revoked.
  const project = { ...target, customSamples: current.customSamples };
  const track = project.tracks.find((t) => t.id === selectedTrackId) ?? project.tracks[0];
  const clipExists = track?.clips.some((c) => c.id === selectedClipId);
  restoring = true;
  liveParams.syncFromProject(project);
  useProjectStore.setState({
    project,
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
  future.push(useProjectStore.getState().project);
  restore(target);
}

export function redo() {
  const target = future.pop();
  if (!target) return;
  past.push(useProjectStore.getState().project);
  restore(target);
}

/** Test helper. */
export function clearHistory() {
  past = [];
  future = [];
  lastPushAt = 0;
  publish();
}
