import { create } from 'zustand';
import { liveParams } from '../engine/liveParams';
import type { ProjectDocument } from '../types/project';
import { useProjectStore } from './useProjectStore';

const LIMIT = 100;
/** Edits closer together than this merge into one undo step, so a fader or node drag undoes in one go. */
const COALESCE_MS = 400;

type Step = Pick<ReturnType<typeof useProjectStore.getState>, 'project' | 'openId' | 'snapshots'>;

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

function applyStep({ project: target, openId, snapshots }: Step) {
  const { project: current, openId: currentOpenId, snapshots: currentSnapshots, selectedTrackId, selectedClipId, structureVersion } =
    useProjectStore.getState();
  // Custom samples stay out of history: a removed file is already deleted. So do snapshots. Going back to another project brings its own.
  const project = openId === currentOpenId ? { ...target, customSamples: current.customSamples } : target;
  const track = project.tracks.find((t) => t.id === selectedTrackId) ?? project.tracks[0];
  const clipExists = track?.clips.some((c) => c.id === selectedClipId);
  liveParams.syncFromProject(project);
  useProjectStore.setState({
    project,
    openId,
    snapshots: openId === currentOpenId ? currentSnapshots : snapshots,
    selectedTrackId: track?.id ?? '',
    selectedClipId: clipExists ? selectedClipId : null,
    structureVersion: structureVersion + 1,
  });
}

function restore(step: Step) {
  restoring = true;
  applyStep(step);
  restoring = false;
  lastPushAt = 0;
  publish();
}

/** Says whether the next edit goes into the last undo step or gets its own, however long ago that was. */
export function nextEditJoins(join: boolean) {
  lastPushAt = join ? Date.now() : 0;
}

/** Runs a change that is no edit of its own: no undo step, and Redo keeps what it had. */
export function unrecorded(change: () => void) {
  restoring = true;
  change();
  restoring = false;
}

/** Replaces the content of the open project, as an undo step of its own. */
export function commitProject(project: ProjectDocument) {
  const { openId, snapshots } = useProjectStore.getState();
  lastPushAt = 0;
  applyStep({ project, openId, snapshots });
  lastPushAt = 0;
}

/** Adds a later state of a project that was just left, for Undo or Redo to come back to. */
export function commitToLeft(left: ProjectDocument, project: ProjectDocument) {
  past = past.flatMap((s) => (s.project === left ? [s, { ...s, project }] : [s]));
  // Redo takes the last one first
  future = future.flatMap((s) => (s.project === left ? [{ ...s, project }, s] : [s]));
}

/** Puts another version of the open project in its place. */
export function switchVersion(version: ProjectDocument) {
  const { project } = useProjectStore.getState();
  const { id, name, loopEnabled, loopStart, loopEnd } = project;
  // The loop stays, which keeps the position, unless the version is too short for it
  const loop = loopEnd <= version.totalBars ? { loopEnabled, loopStart, loopEnd } : {};
  commitProject({ ...version, id, name, ...loop });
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
