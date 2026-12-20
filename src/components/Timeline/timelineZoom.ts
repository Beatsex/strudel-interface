/**
 * Pure zoom math for the arrangement timeline (and the piano roll's row
 * height, which reuses the step/load/save helpers with its own step list).
 * Zoom is view-only state: it lives in localStorage, never in the project.
 */

export const ZOOM_STEPS: readonly number[] = [0.5, 0.75, 1, 1.5, 2, 3, 4];
export const DEFAULT_ZOOM = 1;
/** Pixels per bar at zoom 1. */
export const BASE_BAR_WIDTH = 72;

/**
 * Next step in `direction`, clamped at both ends. A value between two steps
 * jumps to the nearest step in that direction.
 */
export function stepZoom(zoom: number, direction: 1 | -1, steps: readonly number[] = ZOOM_STEPS): number {
  if (direction > 0) {
    const next = steps.find((s) => s > zoom);
    return next ?? steps[steps.length - 1];
  }
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i] < zoom) return steps[i];
  }
  return steps[0];
}

/**
 * Zoom so that the bar under `anchorPx` (pointer position relative to the
 * visible area) stays at the same screen position. The resulting scrollLeft is
 * clamped to the scrollable range of the zoomed content.
 */
export function zoomAround(args: {
  zoom: number;
  nextZoom: number;
  anchorPx: number;
  scrollLeft: number;
  totalBars: number;
  viewportWidth: number;
}): { zoom: number; scrollLeft: number } {
  const { zoom, nextZoom, anchorPx, scrollLeft, totalBars, viewportWidth } = args;
  const barAtAnchor = (scrollLeft + anchorPx) / (BASE_BAR_WIDTH * zoom);
  const raw = barAtAnchor * BASE_BAR_WIDTH * nextZoom - anchorPx;
  const max = Math.max(0, totalBars * BASE_BAR_WIDTH * nextZoom - viewportWidth);
  return { zoom: nextZoom, scrollLeft: Math.min(max, Math.max(0, raw)) };
}

/** Largest step at which all bars fit into the width; at least the smallest step. */
export function fitZoom(totalBars: number, viewportWidth: number): number {
  let best = ZOOM_STEPS[0];
  for (const s of ZOOM_STEPS) {
    if (totalBars * BASE_BAR_WIDTH * s <= viewportWidth) best = s;
  }
  return best;
}

/** Print a bar number every N bars so labels never overlap when zoomed out. */
export function rulerLabelEvery(zoom: number): 1 | 2 | 4 {
  if (zoom < 0.75) return 4;
  if (zoom < 1) return 2;
  return 1;
}

function defaultStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

/** Read a stored step; anything invalid (bad JSON, unknown step, throwing storage) yields `fallback`. */
export function loadZoom(
  key: string,
  fallback: number,
  steps: readonly number[],
  storage: Pick<Storage, 'getItem'> | undefined = defaultStorage(),
): number {
  try {
    const raw = storage?.getItem(key);
    if (raw == null) return fallback;
    const value: unknown = JSON.parse(raw);
    return typeof value === 'number' && steps.includes(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/** Store a step as a number string; storage errors are swallowed. */
export function saveZoom(
  key: string,
  zoom: number,
  storage: Pick<Storage, 'setItem'> | undefined = defaultStorage(),
): void {
  try {
    storage?.setItem(key, String(zoom));
  } catch {
    // view preference only; ignore quota / privacy-mode errors
  }
}

/** Window event the command palette dispatches to zoom the timeline; `detail` is a TimelineZoomAction. */
export const TIMELINE_ZOOM_EVENT = 'patchcycle:timeline-zoom';
export type TimelineZoomAction = 'in' | 'out' | 'fit' | 'reset';
