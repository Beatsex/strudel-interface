import { create } from 'zustand';
import { cleanPoints, lanesOf } from '../compiler/automation';
import type { AutomationPoint, LaneTarget, Track } from '../types/project';
import { commitProject } from './history';
import { useProjectStore } from './useProjectStore';

/** Which Tracks show an automation lane, and of what. View state: not part of the Project or its history. */
export const useAutomationView = create<{ open: Record<string, LaneTarget> }>(() => ({ open: {} }));

export const showLane = (trackId: string, target: LaneTarget | null) =>
  useAutomationView.setState(({ open }) => {
    const next = { ...open };
    if (target) next[trackId] = target;
    else delete next[trackId];
    return { open: next };
  });

/** Opens the Track's lane on its first automation, or the volume; closes an open one. */
export const toggleLane = (track: Track) =>
  showLane(track.id, useAutomationView.getState().open[track.id] ? null : (lanesOf(track)[0]?.[0] ?? 'volume'));

/** Replaces one lane's points, as an undo step of its own; no points removes the lane. */
export function setAutomation(trackId: string, target: LaneTarget, points: AutomationPoint[]) {
  const { project } = useProjectStore.getState();
  commitProject({
    ...project,
    tracks: project.tracks.map((t) => {
      if (t.id !== trackId) return t;
      const automation: NonNullable<Track['automation']> = { ...t.automation, [target]: cleanPoints(points) };
      if (!automation[target]?.length) delete automation[target];
      return { ...t, automation: Object.keys(automation).length ? automation : undefined };
    }),
  });
}
