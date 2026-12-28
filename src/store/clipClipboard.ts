import { create } from 'zustand';
import { placeClip, type ClipOrigin, type PlaceRefusal, type Placement } from '../compiler/placeClip';
import { carryAutomation, liftAutomation } from '../compiler/automation';
import type { TimelineClip, Track } from '../types/project';
import { commitProject } from './history';
import { makeId, useProjectStore } from './useProjectStore';

export type ClipNotice = PlaceRefusal | 'converted';

interface ClipboardState {
  /** The copied Clip and the Patch it played, as they were at the time. Gone once another project opens. */
  copied: { clip: TimelineClip; from: ClipOrigin & Pick<Track, 'automation'> } | null;
  /** The empty bar last clicked: where the keyboard pastes. */
  mark: { trackId: string; bar: number } | null;
  /** A new object each time, so that saying the same thing again starts its time over. */
  notice: { kind: ClipNotice } | null;
}

export const useClipboardStore = create<ClipboardState>(() => ({ copied: null, mark: null, notice: null }));

useProjectStore.subscribe((state, prev) => {
  if (state.openId !== prev.openId) useClipboardStore.setState({ copied: null, mark: null, notice: null });
  // A Clip picked, added or dropped in takes over from the marked bar
  else if (state.selectedClipId && state.selectedClipId !== prev.selectedClipId) useClipboardStore.setState({ mark: null });
});

const find = (trackId: string, clipId: string) => {
  const track = useProjectStore.getState().project.tracks.find((t) => t.id === trackId);
  const clip = track?.clips.find((c) => c.id === clipId);
  return track && clip ? { track, clip } : null;
};

export const copiedClip = () => useClipboardStore.getState().copied;

export function copyClip(trackId: string, clipId: string) {
  const found = find(trackId, clipId);
  if (!found) return;
  const { id, nodes, edges, automation } = found.track;
  useClipboardStore.setState({
    copied: structuredClone({ clip: found.clip, from: { id, nodes, edges, automation } }),
    notice: null,
  });
}

/** Writes a placement as one undo step, or says why not. `leaving` is the Clip a move takes away. */
function apply(result: Placement, to: Track, source: { automation: Track['automation']; clip: TimelineClip }, leaving?: { trackId: string; clipId: string }) {
  if (!result.ok) {
    useClipboardStore.setState({ notice: { kind: result.reason } });
    return;
  }
  const { project, selectClip } = useProjectStore.getState();
  // A Clip converted for another Track has content of its own from here on
  const clip = result.converted ? { ...result.clip, linkId: undefined } : result.clip;
  commitProject({
    ...project,
    tracks: project.tracks.map((t) => {
      let clips = t.clips;
      // A move along its own Track keeps the Clip's place in the list, which decides who wins an overlap
      if (t.id === to.id && leaving?.trackId === to.id) clips = clips.map((c) => (c.id === leaving.clipId ? clip : c));
      else {
        if (t.id === leaving?.trackId) clips = clips.filter((c) => c.id !== leaving.clipId);
        if (t.id === to.id) clips = [...clips, clip];
      }
      let next = clips === t.clips ? t : { ...t, clips };
      // The lines over the Clip go where it goes
      const { startBar, lengthBars } = source.clip;
      if (t.id === leaving?.trackId && (t.id !== to.id || clip.startBar !== startBar)) next = liftAutomation(next, startBar, lengthBars);
      if (t.id === to.id && !(leaving?.trackId === to.id && clip.startBar === startBar)) next = carryAutomation(next, source, startBar, lengthBars, clip.startBar);
      return next;
    }),
  });
  selectClip(to.id, clip.id);
  useClipboardStore.setState({ mark: null, notice: result.converted ? { kind: 'converted' } : null });
}

/** Where a move would put the Clip, without doing it. */
export function previewMove(trackId: string, clipId: string, toTrackId: string, startBar: number): Placement | null {
  const found = find(trackId, clipId);
  const { project } = useProjectStore.getState();
  const to = project.tracks.find((t) => t.id === toTrackId);
  return found && to ? placeClip(found.clip, found.track, to, startBar, project.totalBars, clipId) : null;
}

export function moveClip(trackId: string, clipId: string, toTrackId: string, startBar: number) {
  const result = previewMove(trackId, clipId, toTrackId, startBar);
  const to = useProjectStore.getState().project.tracks.find((t) => t.id === toTrackId);
  const found = find(trackId, clipId);
  if (result && to && found) apply(result, to, { automation: found.track.automation, clip: found.clip }, { trackId, clipId });
}

export function pasteClip(trackId: string, startBar: number) {
  const copied = copiedClip();
  const { project } = useProjectStore.getState();
  const to = project.tracks.find((t) => t.id === trackId);
  if (!copied || !to) return;
  // A pasted Clip is a copy of its own
  const clip = { ...structuredClone(copied.clip), id: makeId('clip'), linkId: undefined };
  apply(placeClip(clip, copied.from, to, startBar, project.totalBars), to, { automation: copied.from.automation, clip: copied.clip });
}

/** Paste from the keyboard: at the marked bar, else behind the selected Clip, else behind the Track's last one. */
export function pasteAtCursor() {
  const { project, selectedTrackId, selectedClipId } = useProjectStore.getState();
  const track = project.tracks.find((t) => t.id === selectedTrackId);
  if (!track) return;
  const { mark } = useClipboardStore.getState();
  const selected = track.clips.find((c) => c.id === selectedClipId);
  const after = (selected ? [selected] : track.clips).map((c) => c.startBar + c.lengthBars);
  pasteClip(track.id, mark?.trackId === track.id ? mark.bar : Math.max(0, ...after));
}
