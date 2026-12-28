import { nextEditJoins } from './history';
import { useProjectStore } from './useProjectStore';

/** A longer gap starts a new run; the slowest tempo, 30 BPM, taps every 2 s. */
const PAUSE_MS = 2500;
/** The tempo follows the last few taps. */
const KEEP = 8;

let taps: number[] = [];
/** The project as the running tap left it, so that the whole run is one undo step until something else edits it. */
let tapped: object | null = null;

export function tapTempo(now = performance.now()) {
  if (taps.length && now - taps[taps.length - 1] > PAUSE_MS) {
    taps = [];
    tapped = null;
  }
  taps = [...taps.slice(1 - KEEP), now];
  if (taps.length < 2) return;
  const bpm = Math.round((60_000 * (taps.length - 1)) / (now - taps[0]));
  const { project, setBpm } = useProjectStore.getState();
  if (bpm === project.bpm) return;
  nextEditJoins(project === tapped);
  setBpm(bpm);
  tapped = useProjectStore.getState().project;
  nextEditJoins(false);
}
