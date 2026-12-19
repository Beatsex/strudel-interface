/** Smallest zoom at which module labels (9-11px) stay readable. */
export const MIN_READABLE_ZOOM = 0.85;
const PAD = 32;

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where to put the patch view. If the whole patch fits at a readable zoom, fit it (capped at 1).
 * Otherwise stay readable and start at the patch's left edge, where the signal flow begins,
 * instead of centering and cutting off both the sources and the output.
 */
export function patchViewport(bounds: Bounds, paneW: number, paneH: number) {
  const fitZoom = Math.min(1, (paneW - 2 * PAD) / bounds.width, (paneH - 2 * PAD) / bounds.height);
  const zoom = Math.max(fitZoom, MIN_READABLE_ZOOM);
  const center = (pane: number, start: number, size: number) => (pane - size * zoom) / 2 - start * zoom;
  const x = fitZoom >= MIN_READABLE_ZOOM ? center(paneW, bounds.x, bounds.width) : PAD - bounds.x * zoom;
  // Vertically: center when it fits, else show the top.
  const y = bounds.height * zoom <= paneH - 2 * PAD ? center(paneH, bounds.y, bounds.height) : PAD - bounds.y * zoom;
  return { x, y, zoom };
}
